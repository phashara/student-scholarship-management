const {test}=require('node:test');const assert=require('node:assert/strict');
const {readPublicationConfig,isDirectoryReleased,publicApplicationId,statusProjection,directoryProjection}=require('../functions/lib/applicationVisibility.js');
const cfg=phase=>({academicYear:'2569',systemPhase:phase});
const app=status=>({id:'FSS-2569-11111111-1111-4111-8111-111111111111',studentId:'12345678',submissionToken:'11111111-1111-4111-8111-111111111111',fullName:'Synthetic Applicant',department:'จิตวิทยา',studyYear:'ชั้นปีที่ 1',academicYear:'2569',status,awardedAmount:0,finalRank:3,phone:'0800000000',familyIllnessStatus:'private health',incomeCertificateDoc:{dataUrl:'private attachment'}});
test('publication config fails closed for missing, malformed year and unknown phase',()=>{
 for(const config of [null,{},cfg('unexpected'),{...cfg('awarded'),academicYear:'2569/other'},[]])assert.equal(readPublicationConfig(config),null);
 assert.deepEqual(readPublicationConfig(cfg('open')),cfg('open'));
 for(const phase of ['open','closed_screening'])for(const stage of ['interview','awards'])assert.equal(isDirectoryReleased(cfg(phase),'2569',stage),false);
 assert.equal(isDirectoryReleased(cfg('interview_announced'),'2569','interview'),true);assert.equal(isDirectoryReleased(cfg('interview_announced'),'2569','awards'),false);
 assert.equal(isDirectoryReleased(cfg('awarded'),'2569','awards'),true);assert.equal(isDirectoryReleased(cfg('awarded'),'2568','interview'),false);
});
test('directory IDs are stable opaque hashes containing neither private ID nor submission token',()=>{
 const id=app('awarded').id,key=publicApplicationId(id);assert.match(key,/^[0-9a-f]{64}$/);assert.equal(key,publicApplicationId(id));assert.notEqual(key,publicApplicationId(id+'different'));assert.equal(key.includes(app('awarded').submissionToken),false);
});
test('status projection exposes no identity, contact, health, token or private document fields',()=>{
 for(const phase of ['open','closed_screening','interview_announced','awarded'])for(const status of ['submitted','eligible_for_interview','interviewed','awarded','not_selected']){
  const result=statusProjection(app(status),cfg(phase));assert.ok(result);for(const field of ['id','publicId','fullName','studentId','submissionToken','phone','familyIllnessStatus','incomeCertificateDoc','finalRank'])assert.equal(Object.hasOwn(result,field),false,field);
  assert.equal(Object.hasOwn(result,'awardedAmount'),phase==='awarded'&&status==='awarded');
 }
 assert.equal(statusProjection(app('awarded'),{...cfg('awarded'),academicYear:'2570'}),null);
});
test('status masks unpublished interview and award decisions until the correct official stage',()=>{
 for(const phase of ['open','closed_screening'])for(const status of ['eligible_for_interview','interviewed','awarded','not_selected'])assert.equal(statusProjection(app(status),cfg(phase)).status,'pending_announcement');
 for(const status of ['awarded','not_selected'])assert.equal(statusProjection(app(status),cfg('interview_announced')).status,'pending_announcement');
 assert.equal(statusProjection(app('interviewed'),cfg('interview_announced')).status,'interviewed');
 assert.equal(statusProjection(app('not_selected'),cfg('awarded')).status,'not_selected');assert.equal(statusProjection(app('awarded'),cfg('awarded')).awardedAmount,0);
});
test('interview projections cannot expose a draft award or its rank/amount',()=>{
 const result=directoryProjection(app('awarded').id,app('awarded'),'interview');assert.equal(result.status,'eligible_for_interview');assert.equal(result.fullName,'Synthetic Applicant');
 assert.equal(Object.hasOwn(result,'awardedAmount'),false);assert.equal(Object.hasOwn(result,'finalRank'),false);assert.equal(Object.hasOwn(result,'studentId'),false);assert.equal(Object.hasOwn(result,'submissionToken'),false);
 const award=directoryProjection(app('awarded').id,app('awarded'),'awards');assert.equal(award.awardedAmount,0);assert.equal(award.finalRank,3);assert.equal(award.id,result.id);
});
