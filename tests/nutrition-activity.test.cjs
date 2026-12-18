const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, name => mocks[name] ?? require(name));
  return exports;
}

const dates = load("lib/my-day-model.ts");
const utils = load("lib/utils.ts");
const common = {
  "@/lib/utils": utils, "next/link": { default: "a" },
  "next/navigation": { usePathname: () => "/app/o-meu-dia" },
  "@/components/record-submission-modal": { RecordSubmissionModal: () => null },
};
const { Activity } = load("app/app/o-meu-dia/activity.tsx", common);
const { BottomNav } = load("components/bottom-nav.tsx", common);
const { ClientTopNav } = load("components/client-top-nav.tsx", common);
const profile = { id: "client-A", role: "client", approval_status: "approved", access_blocked: false };
function week({ viewer = profile, bookings = [], activities = [], errorOn = "", queries = [] } = {}) {
  const server = {
    getCurrentProfile: async () => viewer,
    createClient: async () => ({
      from(table) {
        const query = { table, filters: [] };
        queries.push(query);
        const records = table === "bookings" ? bookings : activities;
        const client = {
          select(cols) { query.columns = cols; return client; },
          or(expr) {
            query.filters.push(expr);
            return client;
          },
          order() { return client; },
          returns() { return client; },
          then(resolve) {
            const data = records.filter(record => query.filters.every(predicate => {
              if (typeof predicate === "string") {
                return predicate.split(",").some(filter => {
                  const [field, id] = filter.split(".eq.");
                  return record[field] === id;
                });
              }
              const [op, col, value] = predicate;
              if (op === "in") return value.includes(record[col]);
              if (op === "eq") return record[col] === value;
              if (op === "gte") return record[col] >= value;
              if (op === "lt") return record[col] < value;
              throw Error("Unexpected filter");
            }));
            return resolve(errorOn === table ? { data: null, error: "offline" } : { data, error: null });
          },
        };
        for (const op of ["eq", "in", "gte", "lt"]) {
          client[op] = (key, value) => { query.filters.push([op, key, value]); return client; };
        }
        return client;
      },
    }),
  };
  return load("lib/nutrition/activity.ts", {
    ...common, "server-only": {}, "@/lib/my-day-model": dates, "@/lib/activities": load("lib/activities.ts"),
    "@/lib/supabase/server": server,
  }).loadClientWeekActivity;
}

const render = (activity, day) => renderToStaticMarkup(React.createElement(Activity, { activity, day, onDay() {} }));
test("Only approved, unblocked clients can request their activity", async () => {
  for (const viewer of [null, { ...profile, role: "owner" }, { ...profile, role: "trainer" },
    { ...profile, approval_status: "pending" }, { ...profile, access_blocked: true }]) {
    const queries = [];
    const activity = await week({ viewer, queries })("2026-12-18");
    assert.equal(activity.unavailable, true);
    assert.equal(queries.length, 0);
    assert.deepEqual(activity.byDay.flat(), []);
  }
});

test("Only own sessions, partners and approved or pending extras appear, without PT end times or other details", async () => {
  const queries = [];
  const pt = { client_id: "other", starts_at: "2026-12-18T18:30:00.000Z", status: "confirmed",
    ends_at: "2026-12-18T19:00:00Z", duration_minutes: 30, cancellation_reason: "private" };
  const cardio = { id: "run", client_id: profile.id, activity_date: "2026-12-18", type: "cardio", status: "validated", duration_minutes: 22 };
  const activity = await week({ queries, bookings: [
    { ...pt, id: "self", client_id: profile.id }, { ...pt, id: "not-mine" },
    { ...pt, id: "duo", partner_client_id: profile.id, status: "booked" },
    { ...pt, id: "trio", partner2_client_id: profile.id },
    { ...pt, id: "gone", client_id: profile.id, status: "cancelled" },
    { ...pt, id: "missed", client_id: profile.id, status: "no_show" },
  ], activities: [cardio, { ...cardio, client_id: "other" }, { ...cardio, status: "rejected" },
    { ...cardio, id: "solo", type: "autonomous", status: "pending" }] })("2026-12-18");
  assert.equal(queries[0].columns, "id,starts_at");
  assert.deepEqual(activity.byDay[4].map(entry => entry.id), ["self", "duo", "trio", "run", "solo"]);
  assert.deepEqual(activity.byDay[4].map(entry => entry.detail), ["18:30", "18:30", "18:30", "22 min", ""]);
  assert.equal(activity.byDay[4][4].pending, true);
  assert.doesNotMatch(JSON.stringify(activity), /19:00|30 min|private|not-mine|duration_minutes/);
  assert.match(render(activity, 4), /Sessão com o PT · 18:30 · \+4/);
});

test("Lisbon DST, month and year boundaries keep Monday to Sunday inclusive", async () => {
  const entries = ["2026-03-22T23:59:59.000Z", "2026-03-23T00:00:00.000Z", "2026-03-29T22:59:00.000Z", "2026-03-29T23:00:00.000Z"];
  const activity = await week({ bookings: entries.map((starts_at, i) => ({ id: String(i), client_id: profile.id, starts_at, status: "confirmed" })) })("2026-03-29");
  assert.deepEqual(activity.byDay.flat().map(x => x.detail), ["00:00", "23:59"]);
  assert.equal(activity.byDay[6][0].id, "2");
  const year = await week()("2027-01-01");
  assert.equal(year.days[0], "2026-12-28");
  assert.equal(year.days[6], "2027-01-03");
  assert.match(render(year, 4), /Sexta-feira, 1 de janeiro/);
});

test("Suggestion only for days without activity, never on a failed lookup or a past day", async () => {
  const activity = await week()("2026-12-18");
  assert.match(render(activity, 5), /Passeio de 15 min/);
  assert.match(render(activity, 6), /Dia de descanso/);
  assert.doesNotMatch(render(activity, 0), /Sugestão do teu PT/);
  for (const errorOn of ["bookings", "activities"]) {
    const error = render(await week({ errorOn })("2026-12-18"), 4);
    assert.match(error, /Não foi possível/);
    assert.doesNotMatch(error, /Sem sessão|Sugestão do teu PT/);
  }
});

test("Client nav opens O meu dia from either device, without changing admin links", () => {
  for (const nav of [ClientTopNav, BottomNav]) {
    const html = renderToStaticMarkup(React.createElement(nav, { variant: "client" }));
    assert.match(html, /href="\/app\/o-meu-dia" aria-current="page"/);
    assert.equal((html.match(/<a /g) ?? []).length, 5);
    assert.doesNotMatch(html, /\/admin\/|\/app\/historico/);
  }
  const owner = renderToStaticMarkup(React.createElement(BottomNav, { variant: "admin", personal: true }));
  assert.match(owner, /href="\/admin\/o-meu-dia"/);
  assert.doesNotMatch(owner, /href="\/app\//);
});
