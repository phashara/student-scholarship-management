const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const source = fs.readFileSync('src/App.tsx', 'utf8');

function authHarness({cacheLoad} = {}) {
  const start = source.lastIndexOf('useEffect(() => {', source.indexOf('const unsubscribeAuth'));
  const end = source.indexOf('\n  }, []);', start);
  let listener, admin = false, apps = []; const cacheEvents=[];
  const cleanup = vm.runInNewContext(stripTypeScriptTypes('(() => {' + source.slice(start + 'useEffect(() => {'.length, end) + '})()', {
    mode: 'transform',
  }), {
    auth: {}, authGenerationRef:{current:0}, setSelectedApplication:()=>{}, onAuthStateChanged: (_auth, callback) => { listener = callback; return () => {}; },
    setIsAdminLoggedIn: value => { admin = value; }, setApplications: value => { apps = value; },
    safeSetApplicationsLocalStorage: () => {}, clearAppsIndexedDB: async () => {},
    revokePrivateCacheAccess:()=>cacheEvents.push('revoke'),setPrivateCacheUser:async uid=>cacheEvents.push(uid===null?'clear':'authorize'),
    loadApplicationsWithFallback:cacheLoad??(async()=>[{id:'synthetic-private'}]),
    loadApplications: () => [{ id: 'synthetic-private' }], backfillPublicApplicationsOnce: async () => {},
    loadTimelineConfig: () => ({}), setTimelineConfig: () => {}, console,
  });
  return { cacheEvents, fire: user => listener(user ? {...user,uid:user.uid??'synthetic-admin'}:null), admin: () => admin, apps: () => apps, cleanup };
}

function delayedUser() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { user: { emailVerified: true, getIdTokenResult: () => promise }, resolve, reject };
}

test('late admin claims cannot reauthorize a logged out session', async () => {
  const x = authHarness(), pending = delayedUser();
  const first = x.fire(pending.user);
  await x.fire(null);
  pending.resolve({ claims: { admin: true } }); await first;
  assert.equal(x.admin(), false);
  assert.equal(x.apps().length, 0);
});

test('late claims from a previous account cannot replace the current account', async () => {
  const x = authHarness(), pending = delayedUser();
  const first = x.fire(pending.user);
  await x.fire({ emailVerified: true, getIdTokenResult: async () => ({ claims: {} }) });
  pending.resolve({ claims: { admin: true } }); await first;
  assert.equal(x.admin(), false);
  assert.equal(x.apps().length, 0);
});

test('verified admin claims load the admin cache', async () => {
  const x = authHarness();
  await x.fire({ emailVerified: true, getIdTokenResult: async () => ({ claims: { admin: true } }) });
  assert.equal(x.admin(), true);
  assert.equal(x.apps()[0].id, 'synthetic-private');
});

test('switching accounts clears private state before claims resolve', async () => {
  const x = authHarness();
  await x.fire({ emailVerified: true, getIdTokenResult: async () => ({ claims: { admin: true } }) });
  const pending = delayedUser(), next = x.fire(pending.user);
  assert.equal(x.admin(), false);
  assert.equal(x.apps().length, 0);
  pending.resolve({ claims: {} }); await next;
});

test('public refresh never loads legacy private cache and preserves cooldown', () => {
  const body = source.match(/const refreshApplications = \(\) => \{([\s\S]*?)\n  };/)[1];
  let cacheReads = 0, updates = 0, reconnects = 0;
  const run = vm.runInNewContext('(()=>{' + body + '})', {
    Date, lastRefresh: { current: 0 }, isAdminLoggedIn: false,
    setApplications: () => { updates++; }, loadApplications: () => { cacheReads++; return [{ id: 'private' }]; },
    setTimelineError: () => {}, setRefreshVersion: () => { reconnects++; },
  });
  run(); run();
  assert.equal(cacheReads, 0);
  assert.equal(updates, 0);
  assert.equal(reconnects, 1);
});

test('failed claim lookup clears persistent private caches rather than only hiding the current view',async()=>{
 const x=authHarness();await x.fire({emailVerified:true,getIdTokenResult:async()=>{throw Error('revoked')}});assert.ok(x.cacheEvents.includes('revoke'));assert.ok(x.cacheEvents.includes('clear'));assert.equal(x.admin(),false);
});
test('verified admin awaits authorized IndexedDB fallback before restoring the private view',async()=>{
 let resolve;const cache=new Promise(r=>resolve=r);const x=authHarness({cacheLoad:()=>cache});const pending=x.fire({emailVerified:true,getIdTokenResult:async()=>({claims:{admin:true}})});await new Promise(r=>setImmediate(r));assert.equal(x.admin(),false);await x.fire(null);resolve([{id:'old-private-backup'}]);await pending;assert.equal(x.admin(),false);assert.equal(x.apps().length,0);
});
test('logout revokes access and clears the private view before signOut finishes',async()=>{
 const body=source.match(/const handleAdminLogout = async \(\) => \{([\s\S]*?)\n  };/)[1];const events=[];let finish;const pending=new Promise(r=>finish=r);const run=vm.runInNewContext(stripTypeScriptTypes('(async()=>{'+body+'})'),{auth:{},authGenerationRef:{current:0},signOut:()=>pending,revokePrivateCacheAccess:()=>events.push('revoke'),setPrivateCacheUser:async uid=>events.push(uid),setIsAdminLoggedIn:value=>events.push(value),setApplications:()=>events.push('empty'),setSelectedApplication:()=>{},safeSetApplicationsLocalStorage:()=>{},clearAppsIndexedDB:async()=>{},activeTab:'status',setActiveTab:()=>{}});const call=run();assert.ok(events.includes('revoke'));assert.ok(events.includes('empty'));finish();await call;assert.ok(events.includes(null));
});
