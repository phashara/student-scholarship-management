const {test,before,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const functionsRequire=createRequire(require.resolve('../../functions/package.json'));
const {initializeApp,deleteApp}=functionsRequire('firebase-admin/app');
const {getFirestore}=functionsRequire('firebase-admin/firestore');
const {createApplicationUpdateService}=require('../../functions/lib/applicationUpdates.js');
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint||'',/^(127\.0\.0\.1|localhost):\d+$/,'Tests require loopback emulator');
const projectId='demo-scholarship-phase0-updates',databaseId='ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
const actor={uid:'synthetic-admin',email:'operator@nu.ac.th'},id='FSS-2569-11111111-1111-4111-8111-111111111111';
const original=()=>({id,studentId:'12345678',academicYear:'2569',status:'awarded',fullName:'Synthetic Applicant',department:'Historical department',awardedAmount:10000,reviewerNotes:'original',finalRank:1});
let app,db;
before(()=>{app=initializeApp({projectId},'phase0-updates');db=getFirestore(app,databaseId)});
beforeEach(async()=>{const r=await fetch(`http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,{method:'DELETE'});assert.equal(r.ok,true,await r.text())});
after(async()=>{await db?.terminate();if(app)await deleteApp(app)});
const service=database=>createApplicationUpdateService({db:database??db,now:()=> '2026-12-09T05:00:00.000Z'});
test('real named-DB update deletes three reviewer fields and atomically audits only field names',async()=>{
 await db.doc('scholarship_applications/'+id).create(original());
 const result=await service().update(actor,{applicationId:id,changes:{fullName:'Corrected'},clearFields:['awardedAmount','reviewerNotes','finalRank']});
 const saved=(await db.doc('scholarship_applications/'+id).get()).data();
 for(const key of ['awardedAmount','reviewerNotes','finalRank'])assert.equal(Object.hasOwn(saved,key),false);
 assert.equal(saved.fullName,'Corrected');assert.deepEqual(result,saved);
 const audits=await db.collection('audit_logs').get();assert.equal(audits.size,1);assert.equal(typeof audits.docs[0].get('timestamp').toDate,'function');assert.equal(JSON.stringify(audits.docs[0].data()).includes('Corrected'),false);
});
test('real fallback changes only stored APP document and preserves historical field values',async()=>{
 const actual=id.replace('FSS-','APP-');await db.doc('scholarship_applications/'+actual).create({...original(),id:actual});
 await service().update(actor,{applicationId:id,expectedStudentId:'12345678',changes:{reviewerNotes:'reviewed'},clearFields:[]});
 assert.equal((await db.doc('scholarship_applications/'+id).get()).exists,false);
 const stored=(await db.doc('scholarship_applications/'+actual).get()).data();assert.equal(stored.reviewerNotes,'reviewed');assert.equal(stored.department,'Historical department');
});
test('audit create collision rolls back a real application mutation',async()=>{
 await db.doc('scholarship_applications/'+id).create(original());await db.doc('audit_logs/collision').create({existing:true});
 const database={collection:name=>name==='audit_logs'?{doc:()=>db.doc('audit_logs/collision')}:db.collection(name),runTransaction:db.runTransaction.bind(db)};
 await assert.rejects(service(database).update(actor,{applicationId:id,changes:{reviewerNotes:'tampered'},clearFields:['awardedAmount']}));
 assert.deepEqual((await db.doc('scholarship_applications/'+id).get()).data(),original());
});
test('concurrent real transactions preserve disjoint changes and never create a missing record',async()=>{
 await db.doc('scholarship_applications/'+id).create(original());
 await Promise.all([service().update(actor,{applicationId:id,changes:{fullName:'Corrected'},clearFields:[]}),service().update(actor,{applicationId:id,changes:{reviewerNotes:'reviewed'},clearFields:[]})]);
 const saved=(await db.doc('scholarship_applications/'+id).get()).data();assert.equal(saved.fullName,'Corrected');assert.equal(saved.reviewerNotes,'reviewed');
 await assert.rejects(service().update(actor,{applicationId:'FSS-missing',changes:{reviewerNotes:'new'},clearFields:[]}),{code:'not-found'});assert.equal((await db.doc('scholarship_applications/FSS-missing').get()).exists,false);
});
