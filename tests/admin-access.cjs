const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

const {requireCurrentAdmin,createRoleService,requireBootstrapActor} = require('../functions/lib/roleClaims.js');
const {createApplicationLifecycleService}=require('../functions/lib/applicationLifecycle.js');
const {createTimelineService}=require('../functions/lib/timeline.js');
const {createApplicationUpdateService} = require('../functions/lib/applicationUpdates.js');
const {authFixture} = require('./support/roleHarness.cjs');
function setup(accountPatch = {}, roleStore) {
  const fixture = authFixture();
  Object.assign(fixture.users.get('actor'), accountPatch);
  let accesses = 0; const visibilityCalls = [];
  const db = roleStore?.db ?? { collection: name => ({
    doc: () => ({ get: async () => { accesses++; return { get: field => field === 'complete' }; } }),
    limit: () => ({ get: async () => { accesses++; return { empty: true }; } }),
    add: async () => {},
  }) };
  const source = stripTypeScriptTypes(fs.readFileSync('functions/src/index.ts', 'utf8'))
    // Drop cross-module re-exports (`export * from './donations/index.js'`)
    // before the blanket `export ` strip below, which would otherwise leave a
    // bare `* from '...'` and fail to parse. These tests exercise the
    // application callables; the donation callable is covered by the emulator
    // suite in tests/rules/donation-submit.cjs.
    .replace(/export\s+(?:\*|\{[^}]*\})\s+from\s+['"][^'"]+['"];?/g, '')
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '').replace(/export /g, '');
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const api = vm.runInNewContext(source + '\n({saveTimelineConfig,deleteApplication,clearApplications,updateApplication,backfillPublicApplications,bootstrapFirstAdmin,setAdminClaim,setRoleClaims,getApplicationStatus,publicDirectory:typeof publicDirectory==="undefined"?null:publicDirectory})', {
    createHash: require('node:crypto').createHash, createApplicationVisibilityService:()=>({lookup:async input=>{visibilityCalls.push(['lookup',input]);return {academicYear:'2569',status:'pending_announcement'}},directory:async input=>{visibilityCalls.push(['directory',input]);return {applications:[],nextCursor:null}},backfill:async(actor,input)=>{visibilityCalls.push(['backfill',input]);return {academicYear:'2569',count:0,requiresConfirmation:true}}}), initializeApp: () => {}, getFirestore: () => db, getAuth: () => fixture.auth, HttpsError, createApplicationLifecycleService, createTimelineService, createApplicationUpdateService, requireCurrentAdmin, createRoleService, requireBootstrapActor, defineString: () => ({value:()=> 'operator@nu.ac.th'}), randomUUID:()=> '11111111-1111-4111-8111-111111111111',
    onCall: (options, run) => ({ options, run }), onDocumentWritten: () => ({}),
    validateApplication: () => {}, console,
  });
  return { api, visibilityCalls, accesses: () => accesses, ...fixture };
}
const adminAuth = { uid: 'actor', token: { admin: true, email_verified: true, email:'operator@nu.ac.th', auth_time:1700000000 } };

for (const name of ['saveTimelineConfig','deleteApplication', 'clearApplications', 'updateApplication', 'backfillPublicApplications']) {
  test(name + ' uses App Check on the Firebase callable transport', () => {
    const { api } = setup();
    assert.equal(api[name].options.enforceAppCheck, true);
    assert.equal(api[name].options.invoker, 'public');
  });
  for (const auth of [undefined, { token: { email_verified: true } }, { token: { admin: true, email_verified: false } }]) {
    test(name + ' rejects ' + JSON.stringify(auth) + ' before database access', async () => {
      const x = setup();
      await assert.rejects(x.api[name].run({ auth, data: {} }), { code: 'permission-denied' });
      assert.equal(x.accesses(), 0);
    });
  }
}
test('admin backfill defaults to validated read-only preview rather than an automatic migration', async () => {
  const x = setup();
  const result = await x.api.backfillPublicApplications.run({ auth: adminAuth });
  assert.equal(result.requiresConfirmation, true);
  assert.equal(result.count, 0);
  assert.equal(x.visibilityCalls[0][0], 'backfill');
  assert.equal(x.accesses(), 0);
});
test('admin delete rejects malformed IDs before accessing a document', async () => {
  const x = setup();
  await assert.rejects(x.api.deleteApplication.run({ auth: adminAuth, data: { applicationId: '!' } }), { code: 'invalid-argument' });
  assert.equal(x.accesses(), 0);
});

for (const name of ['bootstrapFirstAdmin','setAdminClaim','setRoleClaims']) test(name+' requires App Check',()=>{
  const {api}=setup(); assert.equal(api[name].options.enforceAppCheck,true); assert.equal(api[name].options.invoker,'public');
});
for (const name of ['saveTimelineConfig','deleteApplication','clearApplications','updateApplication','backfillPublicApplications','setAdminClaim','setRoleClaims']) {
  for (const patch of [{disabled:true},{emailVerified:false},{customClaims:{}},{tokensValidAfterTime:'2030-01-01T00:00:00Z'}]) {
    test(name+' rejects stale admin authority '+JSON.stringify(patch)+' before applicant access',async()=>{
      const x=setup(patch);await assert.rejects(x.api[name].run({auth:adminAuth,data:{}}),{code:'permission-denied'});assert.equal(x.accesses(),0);
    });
  }
}

test('legacy callable preserves response keys, defaults to grant, and revokes without clobbering other roles',async()=>{
  const {memoryStore}=require('./support/roleHarness.cjs');
  const x=setup({},memoryStore());x.users.get('target').customClaims={donation_admin:true};
  const grant=await x.api.setAdminClaim.run({auth:adminAuth,data:{email:'target@nu.ac.th',operationId:'33333333-3333-4333-8333-333333333333'}});
  assert.equal(grant.admin,true);assert.equal(grant.email,'target@nu.ac.th');assert.equal(grant.state,'complete');
  assert.deepEqual(x.users.get('target').customClaims,{admin:true,donation_admin:true});
  const revoke=await x.api.setAdminClaim.run({auth:adminAuth,data:{email:'target@nu.ac.th',admin:false,operationId:'44444444-4444-4444-8444-444444444444'}});
  assert.equal(revoke.admin,false);assert.deepEqual(x.users.get('target').customClaims,{donation_admin:true});
  assert.equal(x.events.filter(e=>e[0]==='revoke').length,1);
});
test('generic callable merges a limited role while retaining existing super-admin claims',async()=>{
  const {memoryStore}=require('./support/roleHarness.cjs');const x=setup({},memoryStore());
  const result=await x.api.setRoleClaims.run({auth:adminAuth,data:{email:'target@nu.ac.th',changes:{scholarship_admin:true},operationId:'55555555-5555-4555-8555-555555555555'}});
  assert.equal(result.state,'complete');assert.deepEqual(x.users.get('target').customClaims,{admin:true,tenant:'faculty',scholarship_admin:true});
});

test('bootstrap rejects a revoked authenticated session before any role reservation',async()=>{
 const {memoryStore}=require('./support/roleHarness.cjs');const store=memoryStore();const x=setup({tokensValidAfterTime:'2030-01-01T00:00:00Z'},store);
 await assert.rejects(x.api.bootstrapFirstAdmin.run({auth:adminAuth,data:{}}),{code:'permission-denied'});assert.equal(store.records.size,0);
});

for(const name of ['getApplicationStatus','publicDirectory'])test(name+' enforces AppCheck and routes through the release-aware privacy service',async()=>{
 const {memoryStore}=require('./support/roleHarness.cjs');const x=setup({},memoryStore());assert.ok(x.api[name]);assert.equal(x.api[name].options.enforceAppCheck,true);assert.equal(x.api[name].options.region,'asia-southeast1');
 const data=name==='getApplicationStatus'?{query:'12345678'}:{stage:'interview'};const result=await x.api[name].run({data,rawRequest:{ip:'127.0.0.1'}});assert.equal(x.visibilityCalls.length,1);assert.deepEqual(x.visibilityCalls[0][1],data);assert.equal(Object.hasOwn(result.application??{},'id'),false);
});
