// Loader tests use the exact existing RPC in isolated PGlite. No LEAP access.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { setup, owner, other } = require('./helpers/private-workspace-fixture.cjs');
function load(file, mocks = {}) {
  const exports = {};
  new Function('exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, name => name in mocks ? mocks[name] : require(name));
  return exports;
}
const days = load('lib/my-day-model.ts');
const navigation = load('lib/agenda-navigation.ts');
const versions = load('lib/task-version.ts');
const details = load('lib/task-details-model.ts', { './my-day-model': days });
function loader({ rpc, today = days.lisbonToday(), guard = async () => {}, onClient = () => {}, onError = () => {} }) {
  return load('lib/agenda-tasks.ts', {
    'server-only': {},
    '@/lib/authz': { requireOwner: guard },
    '@/lib/supabase/server': { createClient: async () => { onClient(); return { rpc }; } },
    '@/lib/errors': { logError: onError },
    './task-details-model': details,
    './task-version': versions,
    './my-day-model': { ...days, lisbonToday: () => today },
    './agenda-navigation': navigation,
  }).loadAgendaTasks;
}

test('calendar task loader clips only RPC windows at both existing database bounds', { timeout: 60000 }, async () => {
  const fixture = await setup();
  const calls = [];
  try {
    const maximum = days.shiftDay(fixture.today, 366);
    const lowerIds = [await fixture.call('my_day_mutate', 'create', { title: 'Histórico sintético no primeiro dia permitido', planned_on: '2000-01-01' }), await fixture.call('my_day_mutate', 'create', { title: 'Histórico sintético no último dia visível', planned_on: '2000-01-30' })];
    const futureFrom = days.shiftDay(maximum, -35), futureTo = days.shiftDay(maximum, 6);
    const futureDates = [futureFrom, days.shiftDay(futureFrom, 30), days.shiftDay(futureFrom, 31), maximum];
    const futureIds = [];
    for (const date of futureDates) futureIds.push(await fixture.call('my_day_mutate', 'create', { title: 'Tarefa sintética válida em ' + date, planned_on: date }));
    await fixture.actor(other);
    const foreignId = await fixture.call('my_day_mutate', 'create', { title: 'Tarefa privada de outro titular', planned_on: maximum });
    await fixture.actor(owner);
    const read = loader({ today: fixture.today, rpc: async (name, args) => {
      assert.equal(name, 'my_day_read');
      calls.push({ ...args });
      try { return { data: (await fixture.db.query('select public.my_day_read($1,$2)as data', [args.p_from, args.p_to])).rows[0].data, error: null }; }
      catch (error) { return { data: null, error }; }
    } });
    const lowerFrom = '1999-12-20', lowerTo = '2000-01-30';
    assert.equal((Date.parse(lowerTo) - Date.parse(lowerFrom)) / 86400000 + 1, 42);
    const lower = await read(lowerFrom, lowerTo);
    assert.equal(lower.error, false);
    assert.deepEqual(new Set(lower.tasks.map(task => task.id)), new Set(lowerIds));
    assert.deepEqual(calls, [{ p_from: '2000-01-01', p_to: lowerTo }]);
    assert.equal(lowerFrom, '1999-12-20', 'the original 42-cell grid request is not shifted');
    calls.length = 0;
    assert.equal((Date.parse(futureTo) - Date.parse(futureFrom)) / 86400000 + 1, 42);
    const future = await read(futureFrom, futureTo);
    assert.equal(future.error, false);
    assert.deepEqual(new Set(future.tasks.map(task => task.id)), new Set(futureIds));
    assert(!future.tasks.some(task => task.id === foreignId), 'existing RPC ownership remains enforced');
    assert.deepEqual(calls, [{ p_from: futureFrom, p_to: days.shiftDay(futureFrom, 30) }, { p_from: days.shiftDay(futureFrom, 31), p_to: maximum }]);
    for (const range of calls) {
      assert((Date.parse(range.p_to) - Date.parse(range.p_from)) / 86400000 <= 30, 'each existing RPC retains its inclusive 31-day limit');
      assert(range.p_from >= '2000-01-01' && range.p_to <= maximum);
    }
    assert.equal(futureTo, days.shiftDay(maximum, 6), 'the visible grid still ends on its original date');
    await assert.rejects(fixture.db.query('select public.my_day_read($1,$2)', [futureFrom, futureTo]), /Intervalo inválido/);
    await assert.rejects(fixture.db.query('select public.my_day_read($1,$2)', ['1999-12-31', '2000-01-01']), /Intervalo inválido/);
  } finally { await fixture.db.close(); }
});

test('wholly out-of-bounds grids are empty after owner validation without opening a database client', async () => {
  let guards = 0, clients = 0, rpcs = 0;
  const today = '2026-12-14', maximum = days.shiftDay(today, 366);
  const read = loader({ today, guard: async () => { guards++; }, onClient: () => { clients++; }, rpc: async () => { rpcs++; throw Error('Must not call RPC'); } });
  assert.deepEqual(await read('1999-11-01', '1999-12-12'), { tasks: [], error: false });
  assert.deepEqual(await read(days.shiftDay(maximum, 1), days.shiftDay(maximum, 42)), { tasks: [], error: false });
  assert.equal(guards, 2);
  assert.equal(clients, 0);
  assert.equal(rpcs, 0);
});

test('denied or invalid calendar reads never reach the database or weaken the range guard', async () => {
  const events = [];
  const denied = loader({ guard: async () => { events.push('owner'); throw Error('denied'); }, onClient: () => events.push('client'), rpc: async () => { throw Error('RPC must not run'); }, onError: () => events.push('generic-error') });
  assert.deepEqual(await denied('1999-11-01', '1999-12-12'), { tasks: [], error: true });
  assert.deepEqual(events, ['owner', 'generic-error'], 'even a known empty range requires owner authentication first');
  let clients = 0;
  const invalid = loader({ onClient: () => { clients++; }, rpc: async () => { throw Error('RPC must not run'); } });
  for (const range of [['2026-02-31', '2026-03-01'], ['2026-12-15', '2026-12-14'], ['2026-12-01', '2027-01-12']]) assert.deepEqual(await invalid(...range), { tasks: [], error: true });
  assert.equal(clients, 0);
});

test('two normal month windows retain microsecond-newest identity and only lean task metadata', async () => {
  let count = 0;
  const task = { id: '30000000-0000-4000-8000-000000000001', title: 'Tarefa sintética reagendada', planned_on: '2026-12-31', updated_at: '2026-12-14T21:45:00.123456Z', details: { planned_start: '14:00', duration_min: 30, instructions: 'Instruções privadas completas ficam no detalhe', resources: [{ id: 'private', label: 'Material privado', kind: 'reference' }] } };
  const read = loader({ today: '2026-12-14', rpc: async () => ({ data: { tasks: [{ ...task, updated_at: count++ ? '2026-12-14T21:45:00.123999Z' : task.updated_at }] }, error: null }) });
  const result = await read('2026-11-30', '2027-01-10');
  assert.equal(result.error, false);
  assert.equal(count, 2);
  assert.equal(result.tasks.length, 1);
  assert.equal(result.tasks[0].updated_at, '2026-12-14T21:45:00.123999Z');
  assert.equal(result.tasks[0].details.planned_start, '14:00');
  assert.equal('instructions' in result.tasks[0].details, false);
  assert.equal('resources' in result.tasks[0].details, false);
});

test('a failed month window is reported instead of pretending partial task data is complete', async () => {
  let count = 0;
  const read = loader({ today: '2026-12-14', rpc: async () => count++ ? { data: null, error: Error('isolated test failure') } : { data: { tasks: [] }, error: null } });
  assert.deepEqual(await read('2026-11-30', '2027-01-10'), { tasks: [], error: true });
  assert.equal(count, 2);
});
