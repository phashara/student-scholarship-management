const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {initializeTestEnvironment,assertFails,assertSucceeds} = require('@firebase/rules-unit-testing');
const {initializeApp,deleteApp} = require('firebase/app');
const {getFirestore,connectFirestoreEmulator,doc,setDoc,getDoc,deleteDoc,terminate} = require('firebase/firestore');
const projectId='demo-scholarship-phase0-rules';
const databaseId='ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint||'',/^(127\.0\.0\.1|localhost):\d+$/,'Tests require a loopback Firestore emulator');
const [host,port]=endpoint.split(':');
const apps=[];let env,helpers;
function client(claims,project=projectId){
 const app=initializeApp({projectId:project},`role-${project}-${apps.length}`);
 const db=getFirestore(app,project===projectId ? databaseId : '(default)');
 connectFirestoreEmulator(db,host,Number(port),claims?{mockUserToken:{sub:'synthetic-user',...claims}}:{});
 apps.push({app,db});return db;
}
function helperFunctions(rules){
 return ['isAdmin','isDonationAdmin','isScholarshipAdmin'].map(name=>{
  const start=rules.indexOf(`function ${name}(`);if(start<0) throw new Error(`Missing role helper ${name}`);
  let i=rules.indexOf('{',start),depth=1;for(i++;depth&&i<rules.length;i++){if(rules[i]==='{')depth++;if(rules[i]==='}')depth--;}
  return rules.slice(start,i);
 }).join('\n');
}
before(async()=>{
 const rules=fs.readFileSync('firestore.rules','utf8');
 env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules}});
 // Seed fixtures via emulator's owner token, while exercising client rules below.
 const response=await fetch(`http://${endpoint}/v1/projects/${projectId}/databases/${databaseId}/documents/system_metadata/admin_bootstrapped`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:{state:{stringValue:'complete'}}})});
 assert.equal(response.ok,true,await response.text());
});
after(async()=>{for(const {app,db} of apps){await terminate(db);await deleteApp(app)}await env?.cleanup();await helpers?.cleanup()});
test('real production rules allow admin metadata read but deny all metadata client mutations',async()=>{
 const db=client({admin:true,email_verified:true});const ref=doc(db,'system_metadata/admin_bootstrapped');
 await assertSucceeds(getDoc(ref));
 await assertFails(setDoc(ref,{state:'pending'}));await assertFails(deleteDoc(ref));
 await assertFails(setDoc(doc(db,'system_metadata/new-marker'),{state:'pending'}));
});
test('anonymous, unverified and isolated non-super roles cannot read metadata',async()=>{
 for(const claims of [null,{admin:true,email_verified:false},{donation_admin:true,email_verified:true},{scholarship_admin:true,email_verified:true}]) await assertFails(getDoc(doc(client(claims),'system_metadata/admin_bootstrapped')));
});
test('even verified admins cannot access internal role-operation collections',async()=>{
 for(const claims of [null,{admin:true,email_verified:true},{donation_admin:true,scholarship_admin:true,email_verified:true}]) for(const collection of ['role_claim_operations','role_claim_targets']) {
  const ref=doc(client(claims),collection,'synthetic');await assertFails(getDoc(ref));await assertFails(setDoc(ref,{operationId:'forged'}));await assertFails(deleteDoc(ref));
 }
});
test('real rules engine evaluates isolated and inherited role helper truth tables',async()=>{
 const project='demo-scholarship-phase0-helpers';const rules=fs.readFileSync('firestore.rules','utf8');
 const harness=`rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { ${helperFunctions(rules)} match /checks/admin {allow read:if isAdmin();} match /checks/donation {allow read:if isDonationAdmin();} match /checks/scholarship {allow read:if isScholarshipAdmin();} } }`;
 helpers=await initializeTestEnvironment({projectId:project,firestore:{host,port:Number(port),rules:harness}});
 for(const [claims,want] of [[null,[false,false,false]],[{email_verified:true},[false,false,false]],[{admin:true,email_verified:false},[false,false,false]],[{admin:true,email_verified:true},[true,true,true]],[{donation_admin:true,email_verified:true},[false,true,false]],[{scholarship_admin:true,email_verified:true},[false,false,true]],[{donation_admin:true,scholarship_admin:true,email_verified:true},[false,true,true]]]) {
  const db=client(claims,project);for(const [index,name] of ['admin','donation','scholarship'].entries()) await (want[index]?assertSucceeds:assertFails)(getDoc(doc(db,'checks',name)));
 }
});
