const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

function setup(initial = [{ id: 'FSS-2569-existing', studentId: '12345678' }], fallback) {
  let cache = structuredClone(initial), writes = 0, update, fail;
  const states = [], updates = [];
  const raw = stripTypeScriptTypes(fs.readFileSync('src/services/firebaseService.ts', 'utf8'));
  const source = raw.replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '').replace(/export /g, '');
  const api = vm.runInNewContext(source + '\n({subscribeApplications,firestoreReadErrorStatus})', {
    parseDateTimestamp:require('../functions/lib/dateParsing.js').parseScholarshipDate,db: {}, collection: () => ({}),
    getFunctions: () => ({}), httpsCallable: () => async () => ({ data: {} }),
    onSnapshot: (_ref, _opts, onUpdate, onError) => { update = onUpdate; fail = onError; return () => {}; },
    loadLocalApplications: () => structuredClone(cache),
    loadApplicationsWithFallback: fallback ?? (async()=>structuredClone(cache)),
    safeSetApplicationsLocalStorage: apps => { writes++; cache = JSON.parse(JSON.stringify(apps)); return true; },
    replaceAppsIndexedDB: async () => {},
    handleFirestoreError: () => {}, OperationType: { GET: 'get' },
    localStorage: { setItem: (_key, value) => { writes++; cache = JSON.parse(value); } },
  });
  const stop=api.subscribeApplications(apps => updates.push(Array.from(apps)), undefined, status => states.push(status), true);
  return {
    api, states, updates, stop, cache: () => cache, writes: () => writes,
    fail: error => fail(error),
    emit: (apps, metadata = {}) => update({
      metadata: { fromCache: false, hasPendingWrites: false, ...metadata },
      forEach: fn => apps.forEach(app => fn({ id: app.id, data: () => ({ ...app }) })),
    }),
  };
}

test('empty in-memory snapshot then quota failure preserves the previous register', () => {
  const x = setup();
  x.emit([], { fromCache: true });
  x.fail({ code: 'resource-exhausted', message: 'Quota exceeded' });
  assert.equal(x.cache().length, 1);
  assert.equal(x.writes(), 0);
  assert.equal(x.updates.at(-1)[0].id, 'FSS-2569-existing');
  assert.equal(x.states.at(-1), 'quota-exceeded');
  assert.ok(!x.states.includes('server'));
});

test('partial Firestore cache keeps showing the last server-confirmed register', () => {
  const x = setup([{ id: 'FSS-a' }, { id: 'FSS-b' }]);
  x.emit([{ id: 'FSS-a' }], { fromCache: true });
  assert.equal(x.cache().length, 2);
  assert.equal(x.writes(), 0);
  assert.equal(x.updates.length, 1);
  assert.equal(x.updates.at(-1).length, 2);
});

test('a fresh device with quota failure remains unavailable, never server-confirmed empty', () => {
  const x = setup([]);
  x.emit([], { fromCache: true });
  x.fail(new Error('Quota exceeded for free daily read units'));
  assert.equal(x.updates.at(-1).length, 0);
  assert.equal(x.states.at(-1), 'quota-exceeded');
  assert.equal(x.writes(), 0);
});

test('only a confirmed server snapshot may clear the register after real deletions', () => {
  const x = setup();
  x.emit([]);
  assert.equal(x.cache().length, 0);
  assert.equal(x.writes(), 1);
  assert.equal(x.states.at(-1), 'server');
});

test('successful reconnection replaces old cache with confirmed applicants', () => {
  const x = setup();
  x.emit([{ id: 'FSS-new', studentId: '22222222' }]);
  assert.equal(x.cache()[0].id, 'FSS-new');
  assert.equal(x.updates.at(-1)[0].id, 'FSS-new');
  assert.equal(x.states.at(-1), 'server');
});

test('permission errors retain cached records and are not reported as quota errors', () => {
  const x = setup();
  x.fail({ code: 'permission-denied', message: 'Insufficient permissions' });
  assert.equal(x.states.at(-1), 'permission-denied');
  assert.equal(x.cache().length, 1);
  assert.equal(x.writes(), 0);
});

test('a stopped staff listener ignores late server snapshots and errors instead of restoring private data',()=>{
 const x=setup();x.stop();x.emit([{id:'late-private'}]);x.fail({code:'permission-denied'});assert.equal(x.writes(),0);assert.equal(x.updates.length,0);assert.equal(x.states.length,0);
});

test('cache and error snapshots restore full authorized IDB fallback instead of a missing local register',async()=>{
 const full={id:'FSS-idb-only',academicTranscriptDoc:{dataUrl:'synthetic-private-document'}};
 const x=setup([],async()=>[full]);x.emit([],{fromCache:true});await new Promise(setImmediate);
 assert.equal(x.updates.at(-1)[0]?.academicTranscriptDoc.dataUrl,'synthetic-private-document');
 x.fail({code:'unavailable'});await new Promise(setImmediate);assert.equal(x.updates.at(-1)[0]?.id,'FSS-idb-only');
});
test('delayed IDB fallback cannot overwrite a newer server roster or revive a stopped listener',async()=>{
 let finish;const pending=new Promise(r=>finish=r);const x=setup([],()=>pending);
 x.emit([],{fromCache:true});x.emit([{id:'FSS-server-current'}]);finish([{id:'FSS-stale'}]);await new Promise(setImmediate);
 assert.equal(x.updates.at(-1)[0].id,'FSS-server-current');
 let finishStopped;const stoppedPending=new Promise(r=>finishStopped=r);const y=setup([],()=>stoppedPending);y.fail({code:'unavailable'});y.stop();const before=y.updates.length;finishStopped([{id:'FSS-private-late'}]);await new Promise(setImmediate);assert.equal(y.updates.length,before);
});
