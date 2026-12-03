const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const mod = {exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync('lib/record-date.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod,mod.exports);
const {validRecordDate,recordDateLabel} = mod.exports;
test('record dates reject missing, invalid and future dates',()=>{
 for(const d of ['', '2026-02-30','2026-12-04','03/12/2026'])assert.equal(validRecordDate(d,'2026-12-03',false),false);
 assert.equal(validRecordDate('2026-11-30','2026-12-03',false),true);
 assert.equal(validRecordDate('2026-12-03','2026-12-03',false),true);
});
test('monthly records accept only elapsed days of the current month',()=>{
 assert.equal(validRecordDate('2026-11-30','2026-12-03',true),false);
 assert.equal(validRecordDate('2026-12-01','2026-12-03',true),true);
 assert.equal(validRecordDate('2026-12-04','2026-12-03',true),false);
});
test('unknown legacy date is not presented as a performance date',()=>{
 assert.equal(recordDateLabel(null),'Data de realização não indicada');
 assert.equal(recordDateLabel('2026-11-30'),'Realizado em 30/11/2026');
});
