const {test,before,after,beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const functionsRequire=createRequire(require.resolve('../../functions/package.json'));
const {initializeApp,deleteApp} = functionsRequire('firebase-admin/app');
const {getFirestore} = functionsRequire('firebase-admin/firestore');
const {createRoleService} = require('../../functions/lib/roleClaims.js');
const {authFixture,deferred} = require('../support/roleHarness.cjs');
const {randomUUID} = require('node:crypto');
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint||'',/^(127\.0\.0\.1|localhost):\d+$/,'Tests require a loopback Firestore emulator');
const projectId='demo-scholarship-phase0-ops',databaseId='ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
const actor={uid:'actor',email:'operator@nu.ac.th'};let app,db;
before(()=>{app=initializeApp({projectId},'phase0-operations');db=getFirestore(app,databaseId)});
beforeEach(async()=>{const r=await fetch(`http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,{method:'DELETE'});assert.equal(r.ok,true,await r.text())});
after(async()=>{await db?.terminate();if(app) await deleteApp(app)});
function setup(database=db){const a=authFixture();return {...a,service:createRoleService({db:database,auth:a.auth,bootstrapEmails:()=> 'operator@nu.ac.th,other@nu.ac.th',makeId:randomUUID})}}
test('named database transactions select exactly one bootstrap owner with server-time audits',async()=>{
 const x=setup();x.users.get('actor').customClaims={donation_admin:true};const results=await Promise.allSettled([x.service.bootstrap(actor),x.service.bootstrap({uid:'other',email:'other@nu.ac.th'})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(x.events.filter(e=>e[0]==='set').length,1);
 const marker=await db.doc('system_metadata/admin_bootstrapped').get();assert.equal(marker.get('state'),'complete');assert.equal(typeof marker.get('bootstrappedAt').toDate,'function');
 const audits=await db.collection('audit_logs').get();assert.equal(audits.size,2);for(const doc of audits.docs) assert.equal(typeof doc.get('timestamp').toDate,'function');
});
test('real contention denies duplicate and competing writers without clobbering later roles',async()=>{
 const x=setup(),entered=deferred(),finish=deferred();x.onSet(async()=>{entered.resolve();await finish.promise});
 const id=randomUUID(),request={email:'target@nu.ac.th',changes:{donation_admin:true},operationId:id};
 const first=x.service.setRoles(actor,request);await entered.promise;
 const retries=await Promise.allSettled([x.service.setRoles(actor,request),x.service.setRoles(actor,{...request,operationId:randomUUID(),changes:{scholarship_admin:true}})]);
 assert.equal(retries.every(r=>r.status==='rejected'&&r.reason.code==='aborted'),true);assert.equal(x.events.length,1);
 finish.resolve();await first;x.onSet(undefined);
 await x.service.setRoles(actor,{...request,operationId:randomUUID(),changes:{donation_admin:false,scholarship_admin:true}});
 await x.service.setRoles(actor,request);assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty',scholarship_admin:true});
});
test('a failed real audit transaction cannot grant Auth rights or create a marker',async()=>{
 // Collide with the deterministic create-only audit ID to make the real transaction fail atomically.
 const id=randomUUID();await db.doc(`audit_logs/${id}_started`).create({existing:true});
 const a=authFixture();const service=createRoleService({db,auth:a.auth,bootstrapEmails:()=> actor.email,makeId:()=>id});
 await assert.rejects(service.bootstrap(actor));assert.equal(a.events.length,0);
 assert.equal((await db.doc('system_metadata/admin_bootstrapped').get()).exists,false);
 assert.equal((await db.doc(`role_claim_operations/${id}`).get()).exists,false);
});
test('unrelated Auth claims containing nested arrays survive real Firestore ledger storage',async()=>{
 const x=setup();x.users.get('target').customClaims={admin:true,nested:[[1,2],[3]],tenant:{scopes:['a','b']}};
 const id=randomUUID();await x.service.setRoles(actor,{email:'target@nu.ac.th',changes:{admin:false,donation_admin:true},operationId:id});
 assert.deepEqual(x.users.get('target').customClaims,{nested:[[1,2],[3]],tenant:{scopes:['a','b']},donation_admin:true});
 const op=await db.doc(`role_claim_operations/${id}`).get();
 assert.deepEqual(JSON.parse(op.get('beforeJson')),{admin:true,nested:[[1,2],[3]],tenant:{scopes:['a','b']}});
 assert.equal(x.events.filter(e=>e[0]==='revoke').length,1);
});
test('generic and legacy admin removals share one real cross-target reservation',async()=>{
 const x=setup();const results=await Promise.allSettled([
  x.service.setRoles(actor,{email:'target@nu.ac.th',changes:{admin:false},operationId:randomUUID()}),
  x.service.setLegacyAdmin({uid:'target',email:'target@nu.ac.th'},{email:actor.email,admin:false,operationId:randomUUID()}),
 ]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal([x.users.get('actor'),x.users.get('target')].filter(u=>u.customClaims.admin===true).length,1);
 assert.equal(x.events.filter(e=>e[0]==='set').length,1);
});
