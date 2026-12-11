const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm'),ts=require('../functions/node_modules/typescript');const {IDBFactory}=require('fake-indexeddb');
function setup({brokenLocal=false,factory=new IDBFactory()}={}){
 const storage=new Map(),databases=[];let closed=0;
 const open=factory.open.bind(factory);factory.open=(...args)=>{const req=open(...args);req.addEventListener('success',()=>{const db=req.result,close=db.close.bind(db);databases.push(db);let done=false;db.close=()=>{if(!done){closed++;done=true}close()}});return req};
 const localStorage={getItem:key=>{if(brokenLocal)throw Error('storage unavailable');return storage.get(key)??null},setItem:(key,val)=>{if(brokenLocal)throw Error('quota');storage.set(key,val)},removeItem:key=>storage.delete(key)};
 const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/utils/offlineStorage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,window:{indexedDB:factory},localStorage,console,structuredClone,setTimeout,clearTimeout});
 return {api:module.exports,storage,localStorage,connections:()=>databases.length,closed:()=>closed};
}
const row=id=>({id,studentId:'12345678',fullName:'Synthetic Applicant',updatedAt:'2026-12-09T00:00:00Z',academicTranscriptDoc:{dataUrl:'private-document'}});
test('private IDB writes await commit, replacement removes orphan rows, and all connections close',async()=>{
 const x=setup();await x.api.setPrivateCacheUser('admin-a');await x.api.saveAppIndexedDB(row('first'));assert.equal((await x.api.loadAppsIndexedDB())[0].id,'first');await x.api.saveAppsIndexedDB([row('first'),row('second')]);await x.api.replaceAppsIndexedDB([row('second')]);assert.deepEqual(Array.from(await x.api.loadAppsIndexedDB(),x=>x.id),['second']);assert.equal(x.closed(),x.connections());
});
test('logout blocks delayed private writes and clears both stores while retaining an unsubmitted draft',async()=>{
 const x=setup();await x.api.setPrivateCacheUser('admin-a');x.storage.set(x.api.DRAFT_STORAGE_KEY,'draft-in-progress');x.api.safeSetApplicationsLocalStorage([row('first')]);const pending=x.api.saveAppIndexedDB(row('late'));x.api.revokePrivateCacheAccess();await x.api.setPrivateCacheUser(null);await pending;assert.equal(x.api.safeSetApplicationsLocalStorage([row('forbidden')]),false);assert.equal(x.storage.get(x.api.DRAFT_STORAGE_KEY),'draft-in-progress');await x.api.setPrivateCacheUser('admin-a');assert.equal((await x.api.loadAppsIndexedDB()).length,0);assert.equal(x.closed(),x.connections());
});
test('switching verified admin accounts cannot restore the previous account cache',async()=>{
 const x=setup();await x.api.setPrivateCacheUser('admin-a');await x.api.saveAppsIndexedDB([row('private-a')]);x.api.revokePrivateCacheAccess();await x.api.setPrivateCacheUser('admin-b');assert.equal((await x.api.loadAppsIndexedDB()).length,0);assert.equal(x.closed(),x.connections());
});
test('failed IDB replacement aborts atomically and closes its connection',async()=>{
 const x=setup();await x.api.setPrivateCacheUser('admin-a');await x.api.saveAppsIndexedDB([row('first')]);await x.api.replaceAppsIndexedDB([row('second'),{...row('invalid'),notCloneable(){}}]);assert.deepEqual(Array.from(await x.api.loadAppsIndexedDB(),x=>x.id),['first']);assert.equal(x.closed(),x.connections());
});
test('authorized IndexedDB fallback remains usable when localStorage is unavailable',async()=>{
 const x=setup({brokenLocal:true});await x.api.setPrivateCacheUser('admin-a');assert.equal(x.api.safeSetApplicationsLocalStorage([row('full')]),false);await x.api.saveAppsIndexedDB([row('full')]);const restored=await x.api.loadAppsIndexedDB();assert.equal(restored[0].academicTranscriptDoc.dataUrl,'private-document');assert.equal(x.closed(),x.connections());
});
module.exports={setup};
test('application cache consumer restores full IDB data when localStorage is unavailable',async()=>{
 const x=setup({brokenLocal:true});await x.api.setPrivateCacheUser('admin-a');await x.api.saveAppsIndexedDB([row('full')]);const data=require('./support/storageModule.cjs')(x.api,x.localStorage);assert.equal((await data.loadApplicationsWithFallback())[0].academicTranscriptDoc.dataUrl,'private-document');
});
test('an asynchronous fallback read cannot return the old account local rows after another admin signs in',async()=>{
 const x=setup();await x.api.setPrivateCacheUser('admin-a');x.api.safeSetApplicationsLocalStorage([row('private-a')]);let resolve;const pending=new Promise(r=>resolve=r);const data=require('./support/storageModule.cjs')({...x.api,loadAppsIndexedDB:()=>pending},x.localStorage);const read=data.loadApplicationsWithFallback();x.api.revokePrivateCacheAccess();await x.api.setPrivateCacheUser('admin-b');resolve([]);assert.equal((await read).length,0);
});
test('missing local roster key cannot mask a valid authorized IDB register or create a misleading empty register during read',async()=>{
 const x=setup();await x.api.setPrivateCacheUser('admin-a');await x.api.replaceAppsIndexedDB([row('idb-only')]);
 const data=require('./support/storageModule.cjs')(x.api,x.localStorage);data.loadApplications();
 assert.equal(x.storage.has(x.api.STORAGE_KEY),false);
 assert.deepEqual(Array.from(await data.loadApplicationsWithFallback(),x=>x.id),['idb-only']);
});
