const{test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm');const{stripTypeScriptTypes}=require('node:module');
function run({needsApplications=true,isAdminLoggedIn=false,timelineIsCurrent=true}={}){
 const source=fs.readFileSync('src/App.tsx','utf8');const start=source.lastIndexOf('useEffect(() => {',source.indexOf('const unsubscribeApps'));const end=source.indexOf('\n  }, [',start);assert.ok(start>=0&&end>start);const body=source.slice(start+'useEffect(() => {'.length,end);
 const calls=[];let stopped=0;const noop=()=>{};const stop=()=>stopped++;
 const cleanup=vm.runInNewContext(stripTypeScriptTypes('(()=>{'+body+'})()'),{needsApplications,isAdminLoggedIn,timelineIsCurrent,timelineConfig:{academicYear:'2569',systemPhase:'awarded'},setApplications:noop,setPublishedApplications:noop,setApplicationReadStatus:noop,subscribeApplications:(...args)=>{calls.push({kind:'private',admin:args[3]});return stop},subscribePublicApplications:()=>{calls.push({kind:'public'});return stop}});
 return{calls,cleanup,stopped:()=>stopped};
}
test('routes without roster demand open no application listener',()=>{assert.deepEqual(run({needsApplications:false}).calls,[])});
test('public roster waits for server-confirmed timeline and never uses private/legacy subscription',()=>{assert.deepEqual(run({timelineIsCurrent:false}).calls,[]);const x=run();assert.deepEqual(x.calls,[{kind:'public'}]);x.cleanup();assert.equal(x.stopped(),1)});
test('authorized staff use only the private roster listener independent of public timeline availability',()=>{const x=run({isAdminLoggedIn:true,timelineIsCurrent:false});assert.deepEqual(x.calls,[{kind:'private',admin:true}]);x.cleanup();assert.equal(x.stopped(),1)});
