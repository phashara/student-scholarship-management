const {test,before,beforeEach,after}=require('node:test');const assert=require('node:assert/strict');
const {createRequire}=require('node:module');const req=createRequire(require.resolve('../../functions/package.json'));
const {initializeApp,deleteApp}=req('firebase-admin/app');const {getFirestore}=req('firebase-admin/firestore');
const {createApplicationVisibilityService}=require('../../functions/lib/applicationVisibilityService.js');
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;assert.match(endpoint||'',/^(127\.0\.0\.1|localhost):\d+$/);
const projectId='demo-scholarship-visibility',databaseId='ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';let app,db,service;
const config=phase=>({academicYear:'2569',systemPhase:phase});const source=(status='eligible_for_interview',extra={})=>({id:'private-token',studentId:'12345678',fullName:'Synthetic Applicant',department:'จิตวิทยา',studyYear:'ชั้นปีที่ 1',academicYear:'2569',status,awardedAmount:1250,updatedAt:'2026-12-09T00:00:00Z',...extra});
before(()=>{app=initializeApp({projectId},'visibility');db=getFirestore(app,databaseId);service=createApplicationVisibilityService({db})});
beforeEach(async()=>{const r=await fetch(`http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,{method:'DELETE'});assert.equal(r.ok,true)});
after(async()=>{await db?.terminate();if(app)await deleteApp(app)});
const setConfig=phase=>db.doc('timeline_configs/nu_socsci_2569').set(config(phase));
const seed=async(id,status,extra)=>{await db.doc('scholarship_applications/'+id).set(source(status,extra));await service.sync(id,'2569')};
test('staged directories hide prepublication names and amounts; opaque pagination never returns private IDs',async()=>{
 await setConfig('closed_screening');await seed('FSS-private-1','awarded');await seed('FSS-private-2','awarded');
 assert.deepEqual((await service.directory({stage:'interview'})).applications,[]);assert.deepEqual((await service.directory({stage:'awards'})).applications,[]);
 await setConfig('interview_announced');const interviews=await service.directory({stage:'interview',pageSize:1});assert.equal(interviews.applications.length,1);assert.match(interviews.nextCursor,/^[0-9a-f]{64}$/);assert.equal(interviews.applications[0].status,'eligible_for_interview');assert.equal(Object.hasOwn(interviews.applications[0],'awardedAmount'),false);
 assert.deepEqual((await service.directory({stage:'awards'})).applications,[]);
 await setConfig('awarded');const first=await service.directory({stage:'awards',pageSize:1}),second=await service.directory({stage:'awards',pageSize:1,cursor:first.nextCursor});assert.notEqual(first.applications[0].id,second.applications[0].id);assert.equal(second.nextCursor,null);assert.equal(first.applications[0].awardedAmount,1250);
 assert.equal(JSON.stringify(first).includes('FSS-private'),false);assert.equal(JSON.stringify(first).includes('12345678'),false);
});
test('a published interview cohort does not reveal a draft rejection by disappearing',async()=>{
 await setConfig('interview_announced');await seed('FSS-private-1','eligible_for_interview');await seed('FSS-private-1','not_selected');
 const result=await service.directory({stage:'interview'});assert.equal(result.applications.length,1);assert.equal(result.applications[0].status,'eligible_for_interview');assert.equal(JSON.stringify(result).includes('not_selected'),false);
});
test('sync uses current application state so stale trigger events cannot republish deleted or corrected data',async()=>{
 await setConfig('awarded');await seed('FSS-private-1','awarded');await db.doc('scholarship_applications/FSS-private-1').delete();await service.sync('FSS-private-1','2569');assert.deepEqual((await service.directory({stage:'awards'})).applications,[]);assert.deepEqual((await service.directory({stage:'interview'})).applications,[]);
});
test('status uses active year and deterministic newest legacy duplicate without exposing identity',async()=>{
 await setConfig('interview_announced');await seed('FSS-current-old','eligible_for_interview',{updatedAt:'2026-12-01T00:00:00Z'});await seed('APP-current-new','awarded',{updatedAt:'2026-12-09T00:00:00Z'});await seed('FSS-old-year','awarded',{academicYear:'2568',updatedAt:'2027-01-01T00:00:00Z'});
 const result=await service.lookup({query:'12345678'});assert.equal(result.status,'pending_announcement');assert.equal(Object.hasOwn(result,'id'),false);assert.equal(Object.hasOwn(result,'awardedAmount'),false);assert.equal(result.academicYear,'2569');assert.equal(await service.lookup({query:'12345678',academicYear:'2568'}),null);
 await setConfig('awarded');assert.equal((await service.lookup({query:'12345678'})).awardedAmount,1250);
});
test('missing or invalid config fails closed, and phase/year rollback takes effect immediately',async()=>{
 await seed('FSS-private-1','awarded');assert.deepEqual((await service.directory({stage:'awards'})).applications,[]);assert.equal(await service.lookup({query:'12345678'}),null);
 await setConfig('awarded');assert.equal((await service.directory({stage:'awards'})).applications.length,1);await setConfig('closed_screening');assert.deepEqual((await service.directory({stage:'awards'})).applications,[]);
 await db.doc('timeline_configs/nu_socsci_2569').set({...config('awarded'),academicYear:'2570'});assert.deepEqual((await service.directory({stage:'awards',academicYear:'2569'})).applications,[]);
});
test('directory migration previews count without publishing and requires matching explicit confirmation',async()=>{
 await setConfig('awarded');await db.doc('scholarship_applications/FSS-private-1').set(source('awarded'));
 const actor={uid:'synthetic-admin',email:'operator@nu.ac.th'};const preview=await service.backfill(actor,{mode:'preview'});assert.equal(preview.count,1);assert.equal(preview.academicYear,'2569');assert.deepEqual((await service.directory({stage:'awards'})).applications,[]);
 await assert.rejects(service.backfill(actor,{mode:'execute',academicYear:'2569',expectedCount:2}),{code:'failed-precondition'});await assert.rejects(service.backfill(actor,{mode:'execute',academicYear:'2568',expectedCount:1}),{code:'failed-precondition'});
 const result=await service.backfill(actor,{mode:'execute',academicYear:'2569',expectedCount:1});assert.equal(result.migrated,1);assert.equal((await service.directory({stage:'awards'})).applications.length,1);
 const audits=await db.collection('audit_logs').get();assert.equal(audits.size,1);assert.equal(typeof audits.docs[0].get('timestamp').toDate,'function');assert.equal(JSON.stringify(audits.docs[0].data()).includes('Synthetic Applicant'),false);
});

test('legacy Thai updated dates select the actual latest status rather than native month/day interpretation',async()=>{
 await setConfig('awarded');await seed('FSS-june','awarded',{updatedAt:'10/6/2569 11:46:29',awardedAmount:1500});await seed('FSS-october','awarded',{updatedAt:'6/10/2569 11:46:29',awardedAmount:0});assert.equal((await service.lookup({query:'12345678'})).awardedAmount,0);
});

const {createApplicationUpdateService}=require('../../functions/lib/applicationUpdates.js');
const staff={uid:'synthetic-admin',email:'operator@example.com'};
const edit=(id,changes)=>createApplicationUpdateService({db,now:()=> '2026-12-11T05:00:00Z'}).update(staff,{applicationId:id,changes});
test('eligibility removed while closed cannot be published even when trigger delivery is delayed',async()=>{
 await setConfig('closed_screening');await seed('FSS-private-1','eligible_for_interview');
 await edit('FSS-private-1',{status:'not_selected'});await setConfig('interview_announced');
 assert.equal((await service.directory({stage:'interview'})).applications.length,0);
 await service.sync('FSS-private-1');assert.equal((await service.directory({stage:'interview'})).applications.length,0);
});
test('award removal and amount correction reach public projections atomically with staff acknowledgement',async()=>{
 await setConfig('closed_screening');await seed('FSS-private-1','awarded');
 await edit('FSS-private-1',{status:'not_selected'});await setConfig('awarded');
 assert.equal((await service.directory({stage:'awards'})).applications.length,0);
 await edit('FSS-private-1',{status:'awarded',awardedAmount:999});
 assert.equal((await service.directory({stage:'awards'})).applications[0].awardedAmount,999);
 await edit('FSS-private-1',{awardedAmount:0});assert.equal((await service.directory({stage:'awards'})).applications[0].awardedAmount,0);
});
test('atomic staff edits preserve an actually published interview cohort through draft outcome changes',async()=>{
 await setConfig('interview_announced');await seed('FSS-private-1','eligible_for_interview');
 await edit('FSS-private-1',{status:'not_selected'});
 assert.equal((await service.directory({stage:'interview'})).applications.length,1);
 assert.equal((await service.directory({stage:'awards'})).applications.length,0);
});
