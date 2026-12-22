const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");

function load(name, deps = {}) {
  const file = path.join(root, "lib", "nutrition", name + ".ts");
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const result = {};
  new Function("exports", "require", outputText)(result, id => {
    if(id==="./foco/compatible.cjs")return require("../lib/nutrition/foco/compatible.cjs");
    if(id==="./foco/recipes.json")return {default:require("../lib/nutrition/foco/recipes.json")};
    if (id === "server-only") return {};
    assert.ok(Object.hasOwn(deps, id), "Unexpected planner dependency " + id);
    return deps[id];
  });
  return result;
}

const { getNutritionCatalog } = load("catalog", { "./recipes": load("recipes") });
const {
  slots, avoid, WEEK, activeSlots, buildPlan, getMeals, canPlan, fits, alternatives,
  shopping, swap, totals, applySecondPortion, undoExtra, spare, normalize, contains,
} = load("planner");
const paid = getNutritionCatalog(true);
const trial = getNutritionCatalog(false);
const monday = "2026-12-14";
const prefs = { count: 4, omit: [] };
const meal = id => paid.find(entry => entry.id === id);
const trialPlan = () => buildPlan(trial, monday, undefined, { demo: true });
const product = (list, name) => list.find(item => item.name === name);
const example = ["panquecas", "v2-p27", "v2-p14", "v2-p62"];
const nextDay = ["v2-p12", "v2-p37", "v2-p16", "v2-p25"];

function checkWeek(plan) {
  assert.equal(plan.days.length, 7);
  for (let d = 0; d < plan.days.length; d++) {
    const row = getMeals(paid, plan, d);
    assert.deepEqual(row.map(x => x.slot), activeSlots(plan.prefs.count));
    assert.equal(new Set(row.map(x => x.recipe.id)).size, plan.prefs.count);
    for (const { slot, recipe } of row) {
      assert.ok(recipe.autoPlan && recipe.slots.includes(slots[slot]), recipe.id);
      for (const item of plan.prefs.omit) assert.ok(!recipe.exclusions.includes(item), item);
    }
    for (const value of Object.values(totals(row))) assert.ok(Number.isFinite(value));
  }
}

test("only the six approved demo recipes reach a client without a valid entitlement", () => {
  for (const file of ["recipes", "catalog"]) {
    assert.match(fs.readFileSync(path.join(root, "lib/nutrition", file + ".ts"), "utf8"), /^import "server-only";/);
  }
  for (const access of [false, null, undefined, "true", 1, {}]) {
    const data = getNutritionCatalog(access);
    assert.deepEqual(data.map(x => x.id), [...example, "v2-p16", "v2-p25"]);
    assert.ok(!JSON.stringify(data).includes("v2-p37"));
  }
  assert.ok(paid.length > trial.length);
  assert.deepEqual(paid.slice(0, 6), trial);
});

test("the published books have complete, distinct, usable cards and local photographs", () => {
  assert.equal(paid.length, 58);
  assert.equal(new Set(paid.map(r => r.id)).size, paid.length);
  assert.equal(new Set(paid.map(r => r.volume + "/" + r.page)).size, paid.length);
  assert.ok(!meal("v2-p78"), "Don't plan incomplete toast variants");
  assert.equal(paid.filter(r => r.autoPlan).length, 53);
  assert.equal(paid.filter(r => r.illustrative).length, 4);
  assert.equal(paid.filter(r => r.video).length, 13);
  assert.equal(paid.filter(r => r.minutes).length, 9);
  for (const r of paid) {
    const id = r.id;
    assert.ok(Number.isInteger(r.servings) && r.servings >= 1 && r.portion, id);
    for (const key of ["protein", "fat", "carbs", "kcal"]) assert.ok(Number.isFinite(r[key]) && r[key] > 0, id);
    assert.ok(r.name.trim() && r.title.trim() && r.alert.includes("rótulos"), id);
    assert.ok(r.steps.length >= 2 && r.items.length > 0 && r.shop.length >= r.items.length, id);
    assert.ok(r.slots.length && r.slots.every(s => slots.includes(s)), id);
    assert.ok(r.exclusions.every(tag => avoid.includes(tag)), id);
    if (r.minutes != null) assert.ok(Number.isInteger(r.minutes) && r.minutes > 0);
    if (r.video) assert.match(r.video, /^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]+\/$/);
    assert.doesNotMatch(JSON.stringify(r), /null g|undefined|\bNaN\b|Quantidade conforme o original|código MENDES/i);
    assert.match(r.photo, /^\/images\/nutricao\/[a-z0-9-]+\.(jpg|webp)$/);
    const image = fs.readFileSync(path.join(root, "public", r.photo));
    assert.ok(image.length > 1000, id);
    if (r.photo.endsWith(".jpg")) assert.equal(image.readUInt16BE(0), 0xffd8, id);
    else assert.equal(image.toString("ascii", 8, 12), "WEBP", id);
    for (const item of r.shop) {
      assert.ok(item.name.trim(), id);
      assert.equal(typeof item.optional, "boolean");
      if (item.qty === null) assert.equal(item.maximum, null);
      else assert.ok(item.qty > 0 && item.maximum >= item.qty && item.unit, id + " " + item.name);
    }
    if (!r.autoPlan) assert.ok(slots.every((_, k) => !canPlan(r, k, prefs)));
  }
});

test("ingredient filters account for accents, optional allergens and recipe ingredients", () => {
  assert.ok(contains(meal("v2-p62"), " SALMAO "));
  assert.ok(contains(meal("v2-p12"), "pao"));
  assert.equal(normalize("  PEQUENO-ALMOÇO  "), "pequeno-almoco");
  for (const [ingredient, restriction] of [
    [/banana/i, "Banana"], [/abacate/i, "Abacate"], [/frango/i, "Frango"],
    [/salmão/i, "Peixe"], [/carne de vaca/i, "Carne de vaca"],
    [/manteiga de amendoim/i, "Amendoim"], [/leite|iogurte|queijo|whey/i, "Leite"],
    [/\bovos?\b/i, "Ovos"], [/trigo|flocos de aveia/i, "Glúten"],
  ]) {
    const matches = paid.filter(r => r.items.some(t => ingredient.test(t)));
    assert.ok(matches.length);
    for (const r of matches) assert.equal(fits(r, {count:4, omit:[restriction]}), false, r.id + " " + restriction);
  }
});

test("free day starts with four complete meals, allows each swap, and cannot use a paid recipe", () => {
  const plan = trialPlan();
  const original = JSON.stringify(plan);
  assert.deepEqual(plan.days[0], example);
  assert.deepEqual(totals(getMeals(trial, plan, 0)), { kcal:1989, protein:140, carbs:191, fat:76 });
  for (const k of activeSlots(4)) {
    const choices = alternatives(trial, plan, 0, k);
    assert.ok(choices.length);
    for (const r of choices) {
      const updated = swap(trial, plan, 0, k, r.id);
      assert.equal(updated.days[0][k], r.id);
      assert.ok(r.slots.includes(slots[k]));
      assert.equal(new Set(updated.days[0]).size, 4);
    }
  }
  for (const forbidden of ["v2-p37", "v2-p62", "v2-p16", "fake"]) {
    assert.equal(swap(trial, plan, 0, 1, forbidden), plan);
  }
  assert.equal(JSON.stringify(plan), original);
});

test("shopping counts full batches, preserves stable marks, and updates amounts and daily nutrition on swaps", () => {
  const before = trialPlan();
  const list = shopping(trial, before, 0);
  assert.equal(product(list, "Banana").amount, "1½ un.");
  assert.equal(product(list, "Azeite").amount, "20 ml");
  assert.equal(product(list, "Tortilhas de milho pequenas").amount, "4 un.");
  assert.equal(product(list, "Manteiga de amendoim").group, 5);
  assert.equal(meal("v2-p27").servings, 2);
  assert.equal(meal("v2-p27").kcal, 570);
  before.checks[0] = ["Azeite", "Manga", "Banana"].map(name => product(list, name).key);
  const updated = swap(trial, before, 0, 1, "v2-p25");
  const after = shopping(trial, updated, 0);
  assert.equal(product(after, "Azeite").amount, "10 ml");
  assert.equal(product(after, "Manga"), undefined);
  assert.deepEqual(updated.checks[0], [product(after, "Banana").key]);
  assert.equal(before.checks[0].length, 3);
  assert.deepEqual(totals(getMeals(trial, updated, 0)), { kcal:1939, protein:156, carbs:175, fat:69 });
  const plan = buildPlan(paid, monday);
  plan.days[0] = nextDay;
  assert.match(product(shopping(paid, plan, 0), "Tomate-cereja").amount, /^6–8 un\. \+ q\.b\.$/);
  for (let d = 0; d <= WEEK; d++) {
    const items = shopping(paid, plan, d);
    assert.equal(new Set(items.map(x => x.key)).size, items.length);
    assert.ok(items.every(x => x.amount && !/undefined|null|NaN/.test(x.amount) && x.group >= 0 && x.group <= 5));
  }
});

test("every available combination of 3 or 4 meals and nine exclusions is respected across a full week", () => {
  const original = buildPlan(paid, monday);
  for (const count of [3, 4]) {
    for (let mask = 0; mask < 2 ** avoid.length; mask++) {
      const omit = avoid.filter((_, n) => mask & (1 << n));
      const prefs = {count, omit};
      const eligible = slots.map(s => paid.filter(r => r.slots.includes(s) && r.autoPlan && !r.exclusions.some(tag => omit.includes(tag))));
      const feasible = eligible[0].some(breakfast => count === 3 || eligible[2].some(snack => snack.id !== breakfast.id))
        && eligible[1].some(lunch => eligible[3].some(dinner => dinner.id !== lunch.id));
      for (const old of [undefined, original]) {
        const plan = buildPlan(paid, monday, old, {prefs});
        assert.equal(!!plan, feasible, JSON.stringify(prefs));
        if (plan) checkWeek(plan);
      }
    }
  }
});

function twoDays() {
  const plan = buildPlan(paid, monday);
  plan.days[0] = [...example];
  plan.days[1] = [...nextDay];
  return plan;
}

test("a second helping updates the following lunch without purchasing the batch twice or losing checks", () => {
  const plan = twoDays();
  const firstProduct = product(shopping(paid, plan, WEEK), "Manga");
  plan.checks[WEEK] = [firstProduct.key];
  assert.equal(spare(paid, plan, 0).recipe.id, "v2-p27");
  const next = applySecondPortion(paid, plan, 0);
  assert.equal(next.days[1][1], "v2-p27");
  assert.equal(product(shopping(paid, next, 1), "Manga"), undefined);
  assert.equal(product(shopping(paid, next, WEEK), "Manga").key, firstProduct.key);
  assert.equal(getMeals(paid, next, 1)[1].reused, true);
  assert.deepEqual(next.checks[WEEK], [firstProduct.key]);
  assert.equal(applySecondPortion(paid, next, 0), next);
  assert.equal(applySecondPortion(paid, next, 6), next);
  const back = undoExtra(paid, next, 0);
  assert.deepEqual(back.days, plan.days);
  assert.deepEqual(back.carry, {});
  assert.deepEqual(back.checks[WEEK], plan.checks[WEEK]);
  assert.deepEqual(shopping(paid, back, WEEK), shopping(paid, plan, WEEK));
});

test("substitution and changed preferences do not orphan the second helping or reintroduce an excluded dish", () => {
  const initial = applySecondPortion(paid, twoDays(), 0);
  const changedSource = swap(paid, initial, 0, 1, "v2-p25");
  assert.deepEqual(changedSource.carry, {});
  assert.ok(product(shopping(paid, changedSource, 1), "Manga"));
  const changedTarget = swap(paid, initial, 1, 1, "v2-p37");
  assert.deepEqual(changedTarget.carry, {});
  const changedDinner = swap(paid, initial, 1, 3, "v2-p37");
  const newPrefs = buildPlan(paid, monday, initial, { prefs: { count: 4, omit:["Abacate"] } });
  for (const modified of [changedDinner, newPrefs]) {
    const back = undoExtra(paid, modified, 0);
    assert.deepEqual(back.carry, {});
    checkWeek(back);
  }
});

test("multi-portion dinners work for lunch and never consume the second helping twice", () => {
  for (const dinner of ["v1-p16", "v2-p90", "v2-p35"]) {
    const plan = twoDays();
    plan.days[0] = ["panquecas", "v2-p62", "v2-p14", dinner];
    assert.equal(spare(paid, plan, 0).slot, 3);
    const next = applySecondPortion(paid, plan, 0);
    assert.equal(next.days[1][1], dinner);
    assert.equal(spare(paid, next, 1), undefined);
    assert.equal(undoExtra(paid, next, 0).days[1][1], nextDay[1]);
  }
});

test("week generation is deterministic, rolls the seed over, and preserves preferences and favorites", () => {
  const prior = buildPlan(paid, monday);
  prior.seed = 99998;
  const original = buildPlan(paid, monday, prior, {regenerate:true});
  assert.equal(original.seed, 99999);
  original.favorites = ["panquecas", "unknown"];
  original.reference = {goal:"manter", kcal:2230, protein:145, carbs:256, fat:69};
  original.checks[0] = [shopping(paid, original, 0)[0].key];
  const before = JSON.stringify(original);
  const next = buildPlan(paid, monday, original, {regenerate:true});
  assert.equal(next.seed, 0);
  assert.notDeepEqual(next.days, original.days);
  assert.deepEqual(buildPlan(paid, monday, original, {regenerate:true}), next);
  assert.equal(JSON.stringify(original), before);
  const following = buildPlan(paid, "2026-12-21", original);
  assert.deepEqual(following.favorites, ["panquecas"]);
  assert.deepEqual(following.prefs, original.prefs);
  assert.deepEqual(following.reference, original.reference);
  assert.ok(following.checks.every(list => !list.length));
  assert.deepEqual(following.carry, {});
  assert.deepEqual(buildPlan(paid, "2026-12-21", following), following);
  checkWeek(next);
  checkWeek(following);
});

test("Foco · metadados originais, preferências e exclusões",()=>{
 const catalog=require("../lib/nutrition/foco/recipes.json");
 assert.equal(paid.length,58);
 for(const r of paid){
 for(const k of ["kcal","protein","carbs","fat"])assert.equal(r[k],catalog[r.id][k]);
 for(const tag of r.allergens)assert.equal(fits(r,{...prefs,excludeTags:[tag]}),false);
 }
 assert.equal(buildPlan(paid,monday,undefined,{prefs:{...prefs,vegetarian:true}}),null);
});
test("Porções · compras por receita e proteção de sobras",()=>{
 const {resizeMeal}=load("planner"),p=trialPlan();
 const next=resizeMeal(trial,p,0,0,2);
 assert.notDeepEqual(shopping(trial,next,0),shopping(trial,p,0));
 const shared=applySecondPortion(paid,twoDays(),0);
 assert.ok(shared.carry[0]);
 assert.equal(resizeMeal(paid,shared,0,shared.carry[0].from,2),shared);
 assert.equal(resizeMeal(paid,shared,1,1,2),shared);
});

test("LEAP+ · 63 combinações de refeições, horários, compras e conservação das escolhas",()=>{
 const order=[0,4,1,2,3,5],original=buildPlan(paid,monday);
 for(let mask=1;mask<64;mask++){
 const meals=order.filter(k=>mask&(1<<k));
 const p=buildPlan(paid,monday,original,{prefs:{count:meals.length,meals,omit:[],times:{[meals[0]]:"08:15"}}});
 assert.ok(p, String(mask));
 assert.deepEqual(buildPlan(paid,monday,p),p);
 assert.ok(shopping(paid,p,WEEK).length);
 if(!meals.includes(1))assert.equal(spare(paid,p,0),undefined);
 for(let i=0;i<7;i++){
 const menu=getMeals(paid,p,i);
 assert.deepEqual(menu.map(x=>x.slot),meals);
 assert.equal(new Set(menu.map(x=>x.recipe.id)).size,meals.length);
 for(const k of meals)if(k<4)assert.equal(p.days[i][k],original.days[i][k]);
 assert.ok(totals(menu).kcal>0);
 }
 }
});
test("Portions, consumed meals and comparable swaps",()=>{
 const {suggestPortions,resizeMeal}=load("planner");
 const plan=buildPlan(paid,monday);
 const original=JSON.stringify(plan);
 assert.equal(suggestPortions(paid,plan,0),null);
 plan.reference={...totals(getMeals(paid,plan,0)),goal:"manter"};
 for(const k of ["protein","carbs","fat","kcal"])plan.reference[k]*=1.25;
 plan.eaten={"0-0":plan.days[0][0]};
 const change=suggestPortions(paid,plan,0);
 assert.ok(change);
 assert.equal(change.plan.portions?.["0-0"],undefined);
 assert.ok(change.sum.kcal>totals(getMeals(paid,plan,0)).kcal);
 assert.equal(resizeMeal(paid,plan,0,0,2),plan);
 assert.equal(swap(paid,plan,0,0,alternatives(paid,plan,0,0)[0].id),plan);
 assert.equal(buildPlan(paid,monday,plan,{regenerate:true}).days[0][0],plan.days[0][0]);
 assert.deepEqual(plan.days,JSON.parse(original).days);
});
