const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const exportsObject = {};
new Function('exports', ts.transpileModule(fs.readFileSync('lib/agenda-navigation.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exportsObject);
const { agendaHref, agendaHrefWithHours, validAgendaDay, shiftAgendaPeriod, axisMinuteForY, axisYForMinute } = exportsObject;

test('calendar view changes preserve the selected date and expanded-hours filter', () => {
  for (const view of ['week', 'day', 'month']) {
    assert.equal(agendaHref(view, '2026-12-15', true), `/admin/agenda?view=${view}&d=2026-12-15&hours=all`);
    assert.equal(agendaHref(view, '2026-12-15'), `/admin/agenda?view=${view}&d=2026-12-15`);
  }
  assert.equal(agendaHrefWithHours('/admin/agenda?view=week&d=2026-12-22', true), '/admin/agenda?view=week&d=2026-12-22&hours=all');
});

test('period navigation preserves day through months and clamps only impossible dates', () => {
  assert.equal(shiftAgendaPeriod('2026-12-15', 'month', 1), '2027-01-15');
  assert.equal(shiftAgendaPeriod('2026-12-15', 'month', -1), '2026-11-15');
  assert.equal(shiftAgendaPeriod('2027-01-31', 'month', 1), '2027-02-28');
  assert.equal(shiftAgendaPeriod('2028-01-31', 'month', 1), '2028-02-29');
  assert.equal(shiftAgendaPeriod('2026-12-29', 'week', 1), '2027-01-05');
  assert.equal(shiftAgendaPeriod('2026-03-28', 'day', 1), '2026-03-29');
  assert.equal(validAgendaDay('2026-02-31'), false);
  assert.equal(validAgendaDay('2028-02-29'), true);
});

test('scroll position transfers between differently compacted time axes by real minutes', () => {
  const week = { stopsMin: [0, 360, 720, 1440], stopsY: [0, 132, 612, 1572] };
  const day = { stopsMin: [0, 360, 720, 1440], stopsY: [0, 132, 450, 1400] };
  for (const minute of [0, 390, 645, 900, 1435]) {
    assert(Math.abs(axisMinuteForY(week, axisYForMinute(week, minute)) - minute) < 0.001);
    const translated = axisYForMinute(day, axisMinuteForY(week, axisYForMinute(week, minute)));
    assert(Math.abs(axisMinuteForY(day, translated) - minute) < 0.001);
  }
});
