const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createRoleService} = require('../functions/lib/roleClaims.js');
const {memoryStore,authFixture,deferred} = require('./support/roleHarness.cjs');
const actor={uid:'actor',email:'operator@nu.ac.th'};
const id='11111111-1111-4111-8111-111111111111', id2='22222222-2222-4222-8222-222222222222';
function setup(){const store=memoryStore(),a=authFixture();let seq=0;return {...store,...a,service:createRoleService({db:store.db,auth:a.auth,bootstrapEmails:()=> 'operator@nu.ac.th,other@nu.ac.th',makeId:()=>seq++ ? id2:id})}}
const input=(changes={donation_admin:true},operationId=id)=>({email:'target@nu.ac.th',changes,operationId});

test('only_reserved_invocation_changes_auth',async()=>{
  const x=setup();const results=await Promise.allSettled([x.service.setRoles(actor,input()),x.service.setRoles(actor,input())]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(x.events.filter(e=>e[0]==='set').length,1);
  assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty',donation_admin:true});
});
test('pending_replay_never_writes_auth and different_operation_for_locked_target_is_aborted',async()=>{
  const x=setup(),entered=deferred(),finish=deferred();x.onSet(async()=>{entered.resolve();await finish.promise});
  const first=x.service.setRoles(actor,input());await entered.promise;
  for(const [request,state] of [[input(),'pending'],[input({scholarship_admin:true},id2),'conflict']]) {
    await assert.rejects(x.service.setRoles(actor,request),e=>e.code==='aborted' && e.details.state===state && (state==='conflict'||e.details.operationId===id));
  }
  assert.equal(x.events.length,1);finish.resolve();await first;
  x.onSet(undefined);await x.service.setRoles(actor,input({donation_admin:false},id2));
  await x.service.setRoles(actor,input());
  assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty'});
  assert.equal(x.events.filter(e=>e[0]==='set').length,2);
});
test('completed_replay_returns_recorded_result and changed_payload_or_actor_is_rejected',async()=>{
  const x=setup();const first=await x.service.setRoles(actor,input());
  assert.deepEqual(await x.service.setRoles(actor,input()),first);assert.equal(x.events.length,1);
  await assert.rejects(x.service.setRoles(actor,input({admin:false})),{code:'invalid-argument'});
  await assert.rejects(x.service.setRoles({uid:'other',email:'other@nu.ac.th'},input()),{code:'permission-denied'});
});
test('audit_reservation_failure_leaves_auth_untouched',async()=>{
  const x=setup();x.failAudit('_started');await assert.rejects(x.service.setRoles(actor,input()));
  assert.equal(x.events.length,0);assert.equal(x.records.size,0);
});
for(const mode of ['auth','revoke','completion']) test(`${mode} failure stays pending without success or a replayed writer`,async()=>{
  const x=setup();if(mode==='auth') x.onSet(async()=>{throw new Error('auth timeout')});
  if(mode==='revoke') x.onRevoke(async()=>{throw new Error('revoke timeout')});
  if(mode==='completion') x.failAudit('_complete');
  const request=input({admin:false});
  await assert.rejects(x.service.setRoles(actor,request),e=>e.code==='unavailable' && e.details.operationId===id);
  assert.equal(x.records.get(`role_claim_operations/${id}`).state,'pending');
  assert.equal(x.records.get('role_claim_targets/target').operationId,id);
  assert.ok(x.records.has(`audit_logs/${id}_started`));
  assert.equal(x.records.has(`audit_logs/${id}_complete`),false);
  const count=x.events.length;await assert.rejects(x.service.setRoles(actor,request),{code:'aborted'});assert.equal(x.events.length,count);
});
test('removal deletes the claim, revokes sessions and writes completion audit',async()=>{
  const x=setup();const result=await x.service.setRoles(actor,input({admin:false}));
  assert.equal(result.state,'complete');assert.deepEqual(x.users.get('target').customClaims,{tenant:'faculty'});
  assert.deepEqual(x.events.map(e=>e[0]),['set','revoke']);
  assert.equal(x.records.has('role_claim_targets/target'),false);assert.ok(x.records.get(`audit_logs/${id}_complete`).timestamp);
});
test('legacy_retry_discovers_pending_id without generating a competing writer',async()=>{
  const x=setup(),entered=deferred(),finish=deferred();x.onSet(async()=>{entered.resolve();await finish.promise});
  const first=x.service.setLegacyAdmin(actor,{email:'target@nu.ac.th',admin:false});await entered.promise;
  await assert.rejects(x.service.setLegacyAdmin(actor,{email:'target@nu.ac.th',admin:false}),e=>e.code==='aborted' && e.details.operationId===id);
  finish.resolve();await first;assert.equal(x.events.filter(e=>e[0]==='set').length,1);
});
test('bootstrap concurrent owners cannot both acquire admin and existing claims survive',async()=>{
  const x=setup();x.users.get('actor').customClaims={donation_admin:true};
  const results=await Promise.allSettled([x.service.bootstrap(actor),x.service.bootstrap({uid:'other',email:'other@nu.ac.th'})]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(x.events.length,1);
  assert.deepEqual(x.users.get('actor').customClaims,{donation_admin:true,admin:true});
  assert.equal(x.records.get('system_metadata/admin_bootstrapped').state,'complete');
  await assert.rejects(x.service.bootstrap({uid:'other',email:'other@nu.ac.th'}),{code:'already-exists'});
});
test('legacy_bootstrap_marker_is_already_complete',async()=>{
  const x=setup();x.records.set('system_metadata/admin_bootstrapped',{bootstrappedBy:'old@nu.ac.th'});
  await assert.rejects(x.service.bootstrap(actor),{code:'already-exists'});assert.equal(x.events.length,0);
});
test('bootstrap rechecks verified enabled account and exact allowlist',async()=>{
  for(const change of [{email:'outside@example.com'},{emailVerified:false},{disabled:true}]) {
    const x=setup();Object.assign(x.users.get('actor'),change);await assert.rejects(x.service.bootstrap(actor));assert.equal(x.events.length,0);
  }
});
test('self_admin_removal_is_denied; disabled and missing targets do not acquire reservations',async()=>{
  const x=setup();await assert.rejects(x.service.setRoles(actor,{...input({admin:false}),email:actor.email}),{code:'failed-precondition'});
  x.users.get('target').disabled=true;await assert.rejects(x.service.setRoles(actor,input()),{code:'failed-precondition'});
  await assert.rejects(x.service.setRoles(actor,{...input(),email:'missing@nu.ac.th'}),{code:'not-found'});
  assert.equal(x.records.size,0);assert.equal(x.events.length,0);
});
test('no-op grants and absent role removals do not revoke refresh tokens',async()=>{
  const x=setup();await x.service.setRoles(actor,input({admin:true,donation_admin:false}));
  assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty'});assert.equal(x.events.length,0);
});
test('invalid generic and legacy requests are rejected before mutations',async()=>{
  const x=setup();for(const request of [input({},id),input({admin:true},'bad'),{...input(),email:'bad'},{...input(),email:1}]) await assert.rejects(x.service.setRoles(actor,request),{code:'invalid-argument'});
  await assert.rejects(x.service.setLegacyAdmin(actor,{email:'target@nu.ac.th',admin:'false'}),{code:'invalid-argument'});
  assert.equal(x.records.size,0);
});

const {requireCurrentAdmin} = require('../functions/lib/roleClaims.js');
const adminRequest = {auth:{uid:'actor',token:{admin:true,email_verified:true,email:'operator@nu.ac.th',auth_time:1700000000}}};
test('current admin guard accepts only a live verified admin session',async()=>{
  const x=setup();assert.deepEqual(await requireCurrentAdmin(x.auth,adminRequest),actor);
  for (const token of [{donation_admin:true,email_verified:true},{scholarship_admin:true,email_verified:true},{admin:true,email_verified:true},{...adminRequest.auth.token,auth_time:NaN}]) {
    await assert.rejects(requireCurrentAdmin(x.auth,{auth:{uid:'actor',token}}),{code:'permission-denied'});
  }
  x.users.delete('actor');await assert.rejects(requireCurrentAdmin(x.auth,adminRequest),{code:'permission-denied'});
});
test('revocation timestamps compare seconds and milliseconds consistently',async()=>{
  const x=setup();x.users.get('actor').tokensValidAfterTime='2026-12-09T00:00:00Z';
  await assert.rejects(requireCurrentAdmin(x.auth,adminRequest),{code:'permission-denied'});
  const authTime=Date.parse('2026-12-09T00:00:00Z')/1000;
  assert.deepEqual(await requireCurrentAdmin(x.auth,{auth:{...adminRequest.auth,token:{...adminRequest.auth.token,auth_time:authTime}}}),actor);
});

test('bootstrap same-owner pending replay cannot acquire another Auth writer',async()=>{
  const x=setup(),entered=deferred(),finish=deferred();x.users.get('actor').customClaims={donation_admin:true};
  x.onSet(async()=>{entered.resolve();await finish.promise});const first=x.service.bootstrap(actor);await entered.promise;
  await assert.rejects(x.service.bootstrap(actor),e=>e.code==='aborted'&&e.details.operationId===id);
  finish.resolve();const result=await first;
  assert.deepEqual(await x.service.bootstrap(actor),result);assert.equal(x.events.length,1);
});
test('external claim divergence fails closed while keeping its reservation auditable',async()=>{
  const x=setup();const original=x.auth.getUser;let reads=0;x.auth.getUser=async uid=>{const user=await original(uid);return uid==='target'&&++reads>1?{...user,customClaims:{unexpected:true}}:user};
  await assert.rejects(x.service.setRoles(actor,input()),{code:'unavailable'});assert.equal(x.events.length,0);
  assert.equal(x.records.get(`role_claim_operations/${id}`).state,'pending');
});

test('bootstrap never re-resolves its authenticated UID through a reassigned email',async()=>{
 const x=setup();x.users.get('actor').customClaims={donation_admin:true};
 x.auth.getUserByEmail=async()=>structuredClone(x.users.get('target'));
 await x.service.bootstrap(actor);
 assert.deepEqual(x.users.get('actor').customClaims,{donation_admin:true,admin:true});
 assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty'});
});
for(const patch of [{emailVerified:false},{email:'reassigned@example.com'}]) test('bootstrap revalidates current verified allowlisted email before writing '+JSON.stringify(patch),async()=>{
 const x=setup();x.users.get('actor').customClaims={};const original=x.auth.getUser;let calls=0;
 x.auth.getUser=async uid=>{const record=await original(uid);return uid==='actor'&&++calls>=2?{...record,...patch}:record};
 await assert.rejects(x.service.bootstrap(actor));assert.equal(x.events.length,0);
});
test('cross-admin revocations are serialized and stale actors cannot remove the remaining admin',async()=>{
 const x=setup(),entered=deferred(),finish=deferred();const targetActor={uid:'target',email:'target@nu.ac.th'};
 let writes=0;x.onSet(async()=>{if(++writes===1){entered.resolve();await finish.promise}});
 const first=x.service.setRoles(actor,input({admin:false}));await entered.promise;
 await assert.rejects(x.service.setLegacyAdmin(targetActor,{email:actor.email,admin:false,operationId:id2}));
 finish.resolve();await first;x.onSet(undefined);
 await assert.rejects(x.service.setLegacyAdmin(targetActor,{email:actor.email,admin:false,operationId:id2}));
 assert.equal(x.users.get('actor').customClaims.admin,true);assert.equal(x.users.get('target').customClaims.admin,undefined);
});
for(const mutation of ['disable','delete','rename']) test('explicit-ID replay survives target '+mutation,async()=>{
 const x=setup();const result=await x.service.setRoles(actor,input());
 if(mutation==='delete') x.users.delete('target');else Object.assign(x.users.get('target'),mutation==='disable'?{disabled:true}:{email:'new@nu.ac.th'});
 assert.deepEqual(await x.service.setRoles(actor,input()),result);assert.equal(x.events.length,1);
});
test('pending replay survives a deleted target and cancellation is terminal',async()=>{
 const x=setup();x.onSet(async()=>{throw new Error('uncertain')});await assert.rejects(x.service.setRoles(actor,input()));x.users.delete('target');
 await assert.rejects(x.service.setRoles(actor,input()),e=>e.code==='aborted'&&e.details.state==='pending');
 x.records.get(`role_claim_operations/${id}`).state='cancelled';
 await assert.rejects(x.service.setRoles(actor,input()),e=>e.code==='failed-precondition'&&e.details.state==='cancelled');
});
test('legacy discovery reveals a pending ID only for its matching owner and request',async()=>{
 const x=setup(),entered=deferred(),finish=deferred();x.onSet(async()=>{entered.resolve();await finish.promise});
 const first=x.service.setLegacyAdmin(actor,{email:'target@nu.ac.th',admin:false});await entered.promise;
 for(const [caller,admin] of [[{uid:'other',email:'other@nu.ac.th'},false],[actor,true]]) {
  await assert.rejects(x.service.setLegacyAdmin(caller,{email:'target@nu.ac.th',admin}),e=>e.code==='aborted'&&e.details.state==='conflict'&&!e.details.operationId);
 }
 finish.resolve();await first;
});
test('new owner captures current claims after reservation rather than a stale email lookup',async()=>{
 const x=setup(),captured=deferred(),resume=deferred();const getByEmail=x.auth.getUserByEmail;let first=true;
 x.auth.getUserByEmail=async email=>{const snapshot=await getByEmail(email);if(first){first=false;captured.resolve();await resume.promise}return snapshot};
 const late=x.service.setRoles(actor,input({scholarship_admin:true},id2));await captured.promise;
 await x.service.setRoles(actor,input({donation_admin:true}));resume.resolve();await late;
 assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty',donation_admin:true,scholarship_admin:true});
});

test('cancelled operation replay is terminal even when the target still exists',async()=>{
 const x=setup();await x.service.setRoles(actor,input());x.records.get(`role_claim_operations/${id}`).state='cancelled';
 await assert.rejects(x.service.setRoles(actor,input()),e=>e.code==='failed-precondition'&&e.details.state==='cancelled');
});
