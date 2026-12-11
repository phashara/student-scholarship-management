const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const fields=require('../functions/lib/applicationFields.js');
function load(file,names,globals={}){const source=stripTypeScriptTypes(fs.readFileSync(file,'utf8')).replace(/import[\s\S]*?from ['"][^'"]+['"];?/g,'').replace(/export /g,'');return vm.runInNewContext(source+'\n({'+names.join(',')+'})',{console,parseDateTimestamp:require('../functions/lib/dateParsing.js').parseScholarshipDate,...fields,...require('../functions/lib/departments.js'),...globals})}
function policy(){return load('src/utils/applicationUpdate.ts',['buildApplicationUpdate'])}
const base=()=>({id:'FSS-2569-001',studentId:'12345678',academicYear:'2569',createdAt:'2026-12-01',updatedAt:'2026-12-01',status:'awarded',fullName:'Synthetic Applicant',department:'Historical department',awardedAmount:10000,finalRank:1,reviewerNotes:'original'});
const plain=value=>JSON.parse(JSON.stringify(value));
test('diff sends changed editable fields while omitting identity and unchanged historical values',()=>{
 const original=base();const request=policy().buildApplicationUpdate({...original,fullName:'Corrected',updatedAt:'client clock'},original);
 assert.deepEqual(plain(request),{applicationId:original.id,expectedStudentId:'12345678',changes:{fullName:'Corrected'},clearFields:[]});
});
test('own undefined and empty notes clear reviewer values; omitted optional keys retain',()=>{
 const original=base();const request=policy().buildApplicationUpdate({...original,awardedAmount:undefined,reviewerNotes:'',finalRank:undefined},original);
 assert.deepEqual(plain(request.clearFields),['awardedAmount','reviewerNotes','finalRank']);assert.deepEqual(plain(request.changes),{});
 const partial={id:original.id,studentId:original.studentId,status:'interviewed'};
 assert.deepEqual(plain(policy().buildApplicationUpdate(partial,original).clearFields),[]);
});
function setup({deny=false,badAck=false,cacheFails=false}={}){
 let cache=[],request;
 const build=policy().buildApplicationUpdate;
 const api=load('src/services/firebaseService.ts',['saveApplicationOnline'],{
  db:{},getFunctions:()=>({}),buildApplicationUpdate:build,
  httpsCallable:(_functions,name)=>async input=>{assert.equal(name,'updateApplication');request=plain(input);if(deny)throw new Error('server denied');const saved={...base(),...input.changes,updatedAt:'2026-12-09T05:00:00.000Z',serverOnly:'retained'};for(const field of input.clearFields)delete saved[field];if(badAck)saved.studentId='someone-else';return {data:{application:saved}}},
  saveLocalApplication:(saved,options)=>{assert.equal(options?.serverConfirmed,true);if(cacheFails)throw new Error('disk full');cache.push(saved)},
 });
 return {...api,cache:()=>cache,request:()=>request};
}
test('server rejection preserves the local cache and propagates an error',async()=>{
 const x=setup({deny:true});await assert.rejects(x.saveApplicationOnline({...base(),reviewerNotes:'changed'},base()),/server denied/);assert.equal(x.cache().length,0);
});
test('acknowledged server state replaces local optional values without merging stale caller data',async()=>{
 const x=setup();const result=await x.saveApplicationOnline({...base(),reviewerNotes:undefined},base());
 assert.equal(Object.hasOwn(result,'reviewerNotes'),false);assert.equal(Object.hasOwn(x.cache()[0],'reviewerNotes'),false);assert.equal(result.serverOnly,'retained');assert.equal(result.updatedAt,'2026-12-09T05:00:00.000Z');assert.equal(Object.hasOwn(x.request(),'application'),false);
});
test('contradictory acknowledgement is not cached or reported as saved',async()=>{
 const x=setup({badAck:true});await assert.rejects(x.saveApplicationOnline(base(),base()));assert.equal(x.cache().length,0);
});
test('cache failure after confirmed server write still returns the acknowledged result',async()=>{
 const x=setup({cacheFails:true});const saved=await x.saveApplicationOnline(base(),base());assert.equal(saved.updatedAt,'2026-12-09T05:00:00.000Z');
});

test('real acknowledged cache preserves year identity, server timestamps and newer listener snapshots',()=>{
 let records=[{...base(),id:'FSS-2568-001',academicYear:'2568',reviewerNotes:'old year'},{...base(),reviewerNotes:'current year'}];
 const api=load('src/data/scholarshipData.ts',['saveApplication'],{STORAGE_KEY:'test',DRAFT_STORAGE_KEY:'draft-test',canReadPrivateLocalCache:()=>true,isPrivateCacheAuthorized:()=>true,localStorage:{getItem:()=>JSON.stringify(records)},safeSetApplicationsLocalStorage:apps=>{records=plain(apps)},saveAppIndexedDB:async()=>{}});
 const acknowledged={...base(),reviewerNotes:undefined,updatedAt:'2026-12-09T05:00:00.000Z'};delete acknowledged.reviewerNotes;
 api.saveApplication(acknowledged,{serverConfirmed:true});
 assert.deepEqual(records.map(a=>a.id),['FSS-2568-001','FSS-2569-001']);assert.equal(records[0].reviewerNotes,'old year');assert.equal(records[1].updatedAt,acknowledged.updatedAt);assert.equal(Object.hasOwn(records[1],'reviewerNotes'),false);
 records[1]={...records[1],updatedAt:'2026-12-09T06:00:00.000Z',phone:'0899999999'};
 api.saveApplication(acknowledged,{serverConfirmed:true});assert.equal(records[1].phone,'0899999999');assert.equal(records[1].updatedAt,'2026-12-09T06:00:00.000Z');
});
