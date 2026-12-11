const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

const raw = stripTypeScriptTypes(fs.readFileSync('src/services/firebaseService.ts', 'utf8'));
const source = raw.replace(/import[\s\S]*?from ['"]([^'"]+)['"];?/g, (_match, id) => {
  if (id === 'firebase/firestore') return `const {collection,doc,onSnapshot,setDoc,getDocsFromServer}=require('${id}');`;
  if (id === 'firebase/functions') return `const {getFunctions,httpsCallable}=require('${id}');`;
  if (id === '../firebase') return `const {db,handleFirestoreError,OperationType}=require('${id}');`;
  if (id === '../data/scholarshipData') return `const {loadApplications:loadLocalApplications,loadApplicationsWithFallback,saveApplication:saveLocalApplication,loadTimelineConfig:loadLocalTimelineConfig,saveTimelineConfig:saveLocalTimelineConfig,normalizeTimelineConfig}=require('${id}');`;
  if (id === '../utils/applicationSubmission') return `const {validateSubmissionSize}=require('${id}');`;
  if (id === '../utils/offlineStorage') return `const {safeSetApplicationsLocalStorage,replaceAppsIndexedDB,saveAppsIndexedDB,deleteAppIndexedDB,clearAppsIndexedDB,privateCacheGeneration,isPrivateCacheAuthorized}=require('${id}');`;
  return '';
}).replace(/export /g, '') + '\nmodule.exports={deleteApplicationOnline,clearAllApplicationsOnline,previewClearApplicationsOnline};';

function setup({ rejectDelete = false, rejectClear = false } = {}) {
  const documents = new Map([
    ['APP-2569-010', { id: 'APP-2569-010', studentId: 's1',academicYear:'2569' }],
    ['FSS-2568-011', { id: 'FSS-2568-011', studentId: 's2',academicYear:'2568' }],
  ]);
  let cache = Array.from(documents.values());
  let idb = [...cache], generation=1;
  const firestore = {
    collection: () => ({}),
    getDocsFromServer: async()=>({forEach:fn=>Array.from(documents.values()).forEach(row=>fn({id:row.id,data:()=>row}))}),
    doc: () => ({}),
    onSnapshot: () => () => {}, setDoc: async () => {},
  };
  const functionsModule = {
    getFunctions: () => ({}),
    httpsCallable: (_fns, name) => async (data) => {
      if (name === 'deleteApplication') {
        if (rejectDelete) throw Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
        const id = data.applicationId;
        const candidates = [id, id.replace(/^FSS-/, 'APP-')];
        for (const c of candidates) { if (documents.has(c)) { documents.delete(c); return { data: { deleted: true } }; } }
        throw new Error('not-found');
      }
      if (name === 'clearApplications') {
        const preview={operationId:'11111111-1111-4111-8111-111111111111',academicYear:'2569',count:1,confirmation:'ลบปี 2569 จำนวน 1 รายการ',expiresAt:Date.now()+100000};
        if(data.mode==='preview'){assert.equal(data.academicYear,'2569');return {data:preview}}
        assert.equal(data.mode,'confirm');assert.equal(data.operationId,preview.operationId);assert.equal(data.confirmation,preview.confirmation);
        if (rejectClear) throw Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
        documents.delete('APP-2569-010');
        return { data: {operationId:preview.operationId,academicYear:'2569',count:1,deleted:1,skipped:0,status:'complete'} };
      }
      return { data: {} };
    },
  };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module, exports: module.exports, console,
    localStorage: { setItem: (_key, value) => { cache = JSON.parse(value); }, removeItem: () => {} },
    require: id => id === 'firebase/firestore' ? firestore
      : id === 'firebase/functions' ? functionsModule
        : id === '../firebase' ? { db: {}, handleFirestoreError: () => {}, OperationType: { GET: 'get', WRITE: 'write' } }
          : id === '../data/scholarshipData' ? { loadApplications: () => cache, loadApplicationsWithFallback:async()=>cache, saveApplication: () => {}, loadTimelineConfig: () => ({}), saveTimelineConfig: () => {}, normalizeTimelineConfig: x => x }
            : id === '../utils/offlineStorage' ? { privateCacheGeneration:()=>generation,isPrivateCacheAuthorized:()=>true,replaceAppsIndexedDB:async apps=>{idb=apps},safeSetApplicationsLocalStorage: apps => { cache = apps; }, saveAppsIndexedDB: async () => {}, deleteAppIndexedDB: async () => {}, clearAppsIndexedDB: async () => {} }
              : id === '../utils/applicationSubmission' ? { validateSubmissionSize: () => {} }
                : {},
  });
  return { api: module.exports, cache: () => cache, idb:()=>idb, documents, changeUser:()=>generation++ };
}

test('admin delete via callable removes the target and preserves unrelated applications', async () => {
  const x = setup();
  await x.api.deleteApplicationOnline('FSS-2569-010', 's1');
  assert.equal(x.documents.has('APP-2569-010'), false);
  assert.deepEqual(x.cache().map(app => app.id), ['FSS-2568-011']);
});

test('denied deletion leaves local records intact', async () => {
  const x = setup({ rejectDelete: true });
  await assert.rejects(x.api.deleteApplicationOnline('FSS-2569-010', 's1'), /permission-denied/);
  assert.equal(x.cache().length, 2);
});

test('year clear previews without mutating, then removes only confirmed-year local records after acknowledgement', async () => {
  const x = setup();
  const preview=await x.api.previewClearApplicationsOnline('2569');
  assert.equal(x.documents.size,2);assert.equal(x.cache().length,2);
  await x.api.clearAllApplicationsOnline(preview,preview.confirmation);
  assert.equal(x.documents.size,1);
  assert.deepEqual(Array.from(x.cache(),app=>app.academicYear),['2568']);
});
test('clear without preview never invokes the destructive callable', async () => {
  const x=setup();await assert.rejects(x.api.clearAllApplicationsOnline());assert.equal(x.documents.size,2);assert.equal(x.cache().length,2);
});
test('denied confirmed-year clear preserves local records', async () => {
  const x = setup({ rejectClear: true });
  const preview=await x.api.previewClearApplicationsOnline('2569');
  await assert.rejects(x.api.clearAllApplicationsOnline(preview,preview.confirmation), /permission-denied/);
  assert.equal(x.cache().length, 2);
});

test('confirmed clear refreshes both caches from authoritative survivors, including new and recreated same-year identities',async()=>{
 const x=setup();const preview=await x.api.previewClearApplicationsOnline('2569');
 x.documents.set('FSS-2569-later',{id:'FSS-2569-later',academicYear:'2569',fullName:'Later submission'});
 x.documents.set('FSS-2569-recreated',{id:'FSS-2569-recreated',academicYear:'2569',fullName:'New generation'});
 await x.api.clearAllApplicationsOnline(preview,preview.confirmation);
 const want=['FSS-2568-011','FSS-2569-later','FSS-2569-recreated'];
 assert.deepEqual(Array.from(x.cache(),x=>x.id).sort(),want);assert.deepEqual(Array.from(x.idb(),x=>x.id).sort(),want);
});

test('clear acknowledgement from a previous admin session cannot replace the current session cache',async()=>{
 const x=setup();const preview=await x.api.previewClearApplicationsOnline('2569');
 const pending=x.api.clearAllApplicationsOnline(preview,preview.confirmation);x.changeUser();await pending;
 assert.equal(x.cache().length,2);assert.equal(x.idb().length,2);
});
