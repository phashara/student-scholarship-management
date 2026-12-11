const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {initializeApp,deleteApp}=require('firebase/app');const {getFirestore,connectFirestoreEmulator,doc,setDoc,getDoc,deleteDoc,terminate}=require('firebase/firestore');
const projectId='demo-scholarship-publication-rules',databaseId='ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0',endpoint=process.env.FIRESTORE_EMULATOR_HOST;assert.match(endpoint||'',/^(127\.0\.0\.1|localhost):\d+$/);const[host,port]=endpoint.split(':');let env;const clients=[];
function client(claims){const app=initializeApp({projectId},'publication-'+clients.length);const db=getFirestore(app,databaseId);connectFirestoreEmulator(db,host,Number(port),claims?{mockUserToken:{sub:'synthetic-admin',...claims}}:{});clients.push({app,db});return db}
async function owner(path,data){const fields=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,typeof v==='number'?{integerValue:String(v)}:{stringValue:v}]));const result=await fetch(`http://${endpoint}/v1/projects/${projectId}/databases/${databaseId}/documents/${path}`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields})});assert.equal(result.ok,true,await result.text())}
before(async()=>{env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules:fs.readFileSync('firestore.rules','utf8')}});for(const path of ['public_applications/private-token','published_applications_v1/2569/interview/opaque','published_applications_v1/2569/awards/opaque','published_applications_v1/2568/interview/opaque'])await owner(path,{fullName:'Synthetic Applicant',academicYear:path.includes('2568')?'2568':'2569'})});
after(async()=>{for(const x of clients){await terminate(x.db);await deleteApp(x.app)}await env?.cleanup()});
const config=phase=>owner('timeline_configs/nu_socsci_2569',{academicYear:'2569',systemPhase:phase});
test('legacy token-keyed public projections cannot be read anonymously even after publication',async()=>{
 await config('awarded');await assertFails(getDoc(doc(client(),'public_applications/private-token')));
});
test('stage rules disclose interview names and award names only at their own official stage',async()=>{
 const db=client(),interview=doc(db,'published_applications_v1/2569/interview/opaque'),award=doc(db,'published_applications_v1/2569/awards/opaque');
 await config('closed_screening');await assertFails(getDoc(interview));await assertFails(getDoc(award));await config('interview_announced');await assertSucceeds(getDoc(interview));await assertFails(getDoc(award));await config('awarded');await assertSucceeds(getDoc(interview));await assertSucceeds(getDoc(award));await config('closed_screening');await assertFails(getDoc(interview));await assertFails(getDoc(award));
});
test('invalid phase and mismatched active academic year cannot expose cached publication rows',async()=>{
 const db=client();await config('awarded');await assertFails(getDoc(doc(db,'published_applications_v1/2568/interview/opaque')));await config('invalid');await assertFails(getDoc(doc(db,'published_applications_v1/2569/interview/opaque')));
});
test('even verified admins cannot forge publication projections through direct client writes',async()=>{
 const db=client({admin:true,email_verified:true});for(const path of ['public_applications/private-token','published_applications_v1/2569/interview/opaque','published_applications_v1/2569/awards/opaque']){await assertFails(setDoc(doc(db,path),{fullName:'Forged'}));await assertFails(deleteDoc(doc(db,path)))}
});
test('verified admins must use audited callables for private applications, timeline and metadata writes',async()=>{
 const db=client({admin:true,email_verified:true});for(const path of ['scholarship_applications/synthetic','timeline_configs/nu_socsci_2569','system_metadata/synthetic','audit_logs/synthetic']){await assertFails(setDoc(doc(db,path),{academicYear:'2569'}));await assertFails(deleteDoc(doc(db,path)))}
});
