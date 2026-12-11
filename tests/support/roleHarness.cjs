const assert = require('node:assert/strict');
function memoryStore() {
  const records = new Map(); let autoId=0; let gate = Promise.resolve(); let failAudit = '';
  const snap = ref => ({exists:records.has(ref.path), id:ref.id, data:()=>records.get(ref.path), get:key=>records.get(ref.path)?.[key]});
  const db = {
    collection:name=>({doc:(id=`auto-${++autoId}`)=>({id, path:`${name}/${id}`, get:async function(){return snap(this);}})}),
    runTransaction:async run=>{
      const previous=gate; let release; gate=new Promise(resolve=>{release=resolve}); await previous;
      const writes=[];
      try {
        const result=await run({get:async ref=>snap(ref), create:(ref,data)=>writes.push(['create',ref,data]),set:(ref,data)=>writes.push(['set',ref,data]),update:(ref,data)=>writes.push(['update',ref,data]),delete:ref=>writes.push(['delete',ref])});
        for (const [kind,ref] of writes) {
          if(kind==='create' && records.has(ref.path)) throw new Error('already exists');
          if(ref.path.startsWith('audit_logs/') && ref.id.endsWith(failAudit) && failAudit) throw new Error('audit unavailable');
        }
        for(const [kind,ref,data] of writes) {
          if(kind==='delete') records.delete(ref.path);
          else if(kind==='update') {
            const next={...records.get(ref.path)};
            const {createRequire}=require('node:module');const functionsRequire=createRequire(require.resolve('../../functions/package.json'));
            const deletion=functionsRequire('firebase-admin/firestore').FieldValue.delete();
            for(const [key,value] of Object.entries(data)) { if(value?.isEqual?.(deletion)) delete next[key]; else next[key]=value; }
            records.set(ref.path,next);
          } else records.set(ref.path,data);
        }
        return result;
      } finally {release();}
    }
  };
  return {db,records,failAudit:suffix=>{failAudit=suffix}};
}
function authFixture() {
  const users=new Map([
    ['actor',{uid:'actor',email:'operator@nu.ac.th',emailVerified:true,disabled:false,customClaims:{admin:true},tokensValidAfterTime:'1970-01-01T00:00:00Z'}],
    ['target',{uid:'target',email:'target@nu.ac.th',emailVerified:true,disabled:false,customClaims:{admin:true,tenant:'faculty'},tokensValidAfterTime:'1970-01-01T00:00:00Z'}],
    ['other',{uid:'other',email:'other@nu.ac.th',emailVerified:true,disabled:false,customClaims:{scholarship_admin:true},tokensValidAfterTime:'1970-01-01T00:00:00Z'}],
  ]);
  const events=[]; let setHook, revokeHook;
  const get=uid=>{const u=users.get(uid); if(!u) throw Object.assign(new Error('missing'),{code:'auth/user-not-found'}); return structuredClone(u)};
  const auth={
    getUser:async uid=>get(uid),
    getUserByEmail:async email=>{const u=[...users.values()].find(x=>x.email===email);return get(u?.uid)},
    setCustomUserClaims:async(uid,claims)=>{events.push(['set',uid,claims]);if(setHook) await setHook();users.get(uid).customClaims=structuredClone(claims)},
    revokeRefreshTokens:async uid=>{events.push(['revoke',uid]);if(revokeHook) await revokeHook();users.get(uid).tokensValidAfterTime=new Date().toISOString()},
  };
  return {auth,users,events,onSet:hook=>{setHook=hook},onRevoke:hook=>{revokeHook=hook}};
}
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
module.exports={memoryStore,authFixture,deferred};
