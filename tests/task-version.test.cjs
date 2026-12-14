const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const moduleExports = {};
new Function('exports', ts.transpileModule(fs.readFileSync('lib/task-version.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(moduleExports);
const { compareTaskVersions } = moduleExports;

test('task versions retain PostgreSQL microsecond ordering inside one millisecond', () => {
  const first = '2026-12-14T21:45:00.123456+00:00';
  const second = '2026-12-14T21:45:00.123999+00:00';
  assert.equal(Date.parse(first), Date.parse(second), 'the regression really is below Date.parse precision');
  assert(compareTaskVersions(first, second) < 0);
  assert(compareTaskVersions(second, first) > 0);
  assert.equal(compareTaskVersions(first, first), 0);
});

test('task version comparison handles offsets and equivalent fractional precision', () => {
  assert.equal(compareTaskVersions('2026-07-14T22:45:00.123456+01:00', '2026-07-14T21:45:00.123456Z'), 0);
  assert.equal(compareTaskVersions('2026-12-14T21:45:00.1Z', '2026-12-14T21:45:00.100000Z'), 0);
  assert(compareTaskVersions('2026-12-14T21:45:00.100001Z', '2026-12-14T21:45:00.1Z') > 0);
  assert(compareTaskVersions('2026-12-14T21:45:00.999999Z', '2026-12-14T21:45:01.000001Z') < 0);
});
