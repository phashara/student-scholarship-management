const {test}=require('node:test');const assert=require('node:assert/strict');
const fixture=require('./support/timelineFixture.cjs');
test('timeline validation rejects malformed nested step fields, unknown keys and non-string array members',()=>{
 const {validateTimelineConfig}=require('../functions/lib/timeline.js');
 for(const changed of [{steps:[{...fixture().steps[0],subtitle:{unsafe:true}}]},{steps:[{...fixture().steps[0],highlight:'yes'}]},{steps:[{...fixture().steps[0],extra:'hidden'}]},{steps:[fixture().steps[0],fixture().steps[0]]},{qualifications:[{}]},{requiredDocuments:[3]},{criticalNotice:{...fixture().criticalNotice,interviewDate:[]}},{academicYear:'next-year'},{systemPhase:'unknown'},{systemPhase:['awarded']},{heroTitle:''}])assert.throws(()=>validateTimelineConfig({...fixture(),...changed}),{code:'invalid-argument'});
 assert.equal(validateTimelineConfig(fixture()).steps[0].dateStr,'28 กันยายน 2570');
});
test('normalizing a saved timeline preserves customized dates, descriptions and concurrency version',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
 const source=stripTypeScriptTypes(fs.readFileSync('src/data/scholarshipData.ts','utf8')).replace(/import[\s\S]*?from ['"][^'"]+['"];?/g,'').replace(/export\s*\{[^}]*\};?/g,'').replace(/export /g,'');
 const api=vm.runInNewContext(source+'\n({normalizeTimelineConfig})',{...require('../functions/lib/departments.js'),localStorage:{getItem:()=>null,setItem:()=>{}}});const original=fixture();const result=JSON.parse(JSON.stringify(api.normalizeTimelineConfig(original)));assert.deepEqual(result.steps,original.steps);assert.deepEqual(result.criticalNotice,original.criticalNotice);assert.equal(result.version,'legacy-version');
});
