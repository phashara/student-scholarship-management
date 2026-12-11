const {test}=require('node:test');const assert=require('node:assert/strict');const {React,Renderer,components,text,button}=require('./support/reactHarness.cjs');const fixture=require('./support/timelineFixture.cjs');
test('timeline editor waits for acknowledgement, preserves edited input and displays failed save without closing',async()=>{
 const {TimelineEditor}=components({}, {timeline:true});let reject,calls=0,closed=0;const pending=new Promise((_,r)=>reject=r);let tree;await React.act(async()=>{tree=Renderer.create(React.createElement(TimelineEditor,{initialConfig:fixture(),onSave:()=>{calls++;return pending},onClose:()=>closed++}))});
 try{await React.act(async()=>{void button(tree.root,'บันทึกข้อมูลกำหนดการ').props.onClick()});assert.equal(closed,0);assert.equal(text(tree.toJSON()).includes('บันทึกสำเร็จ'),false);assert.equal(button(tree.root,'กำลังบันทึก').props.disabled,true);await React.act(async()=>reject(Error('server refused')));assert.ok(tree.root.findAllByProps({role:'alert'}).some(x=>text(x).includes('server refused')));assert.equal(closed,0);assert.equal(calls,1);assert.ok(tree.root.findAllByType('input').some(x=>x.props.value==='กรอกใบสมัครรอบพิเศษ'));
 }finally{await React.act(async()=>tree.unmount())}
});
test('lifecycle switch never claims publication success before server acknowledgement and reports failure',async()=>{
 const {Lifecycle}=components({}, {timeline:true});let reject;const pending=new Promise((_,r)=>reject=r);let tree;await React.act(async()=>{tree=Renderer.create(React.createElement(Lifecycle,{timelineConfig:{...fixture(),systemPhase:'closed_screening'},onUpdateConfig:()=>pending}))});
 try{await React.act(async()=>{void button(tree.root,'จัดสรรทุนเสร็จสิ้น').props.onClick()});assert.equal(text(tree.toJSON()).includes('เรียบร้อยแล้ว'),false);await React.act(async()=>reject(Error('publication failed')));assert.ok(tree.root.findAllByProps({role:'alert'}).some(x=>text(x).includes('publication failed')));assert.equal(text(tree.toJSON()).includes('ปรับสถานะระบบเป็น'),false);
 }finally{await React.act(async()=>tree.unmount())}
});
test('timeline service uses the callable and stores only the authoritative acknowledgement after success',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');const src=stripTypeScriptTypes(fs.readFileSync('src/services/firebaseService.ts','utf8')).replace(/import[\s\S]*?from ['"][^'"]+['"];?/g,'').replace(/export /g,'');let cache=[],requests=[],refuse=false;const saved={...fixture(),version:'server-version',lastUpdatedAt:'server-clock'};
 const api=vm.runInNewContext(src+'\n({saveTimelineConfigOnline})',{getFunctions:()=>({}),normalizeTimelineConfig:x=>x,httpsCallable:(_,name)=>async payload=>{requests.push({name,payload});if(refuse)throw Error('refused');return {data:{config:saved}}},saveLocalTimelineConfig:x=>cache.push(x),setDoc:()=>assert.fail('client direct write'),doc:()=>({}),db:{}});
 const result=await api.saveTimelineConfigOnline(fixture());assert.equal(result.version,'server-version');assert.equal(requests[0].name,'saveTimelineConfig');assert.equal(requests[0].payload.expectedVersion,'legacy-version');assert.equal(cache[0].version,'server-version');refuse=true;await assert.rejects(api.saveTimelineConfigOnline(fixture()));assert.equal(cache.length,1);
});
test('unchanged cached timeline receives server confirmation so published names can appear after reconnect',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');const src=stripTypeScriptTypes(fs.readFileSync('src/services/firebaseService.ts','utf8')).replace(/import[\s\S]*?from ['"][^'"]+['"];?/g,'').replace(/export /g,'');
 const states=[],values=[];let serverConfirm;
 const api=vm.runInNewContext(src+'\n({subscribeTimelineConfig})',{getFunctions:()=>({}),doc:()=>({}),db:{},normalizeTimelineConfig:x=>x,saveLocalTimelineConfig:()=>{},onSnapshot:(_ref,...args)=>{
  const options=typeof args[0]==='function'?{}:args.shift(),next=args[0];const snap=fromCache=>({metadata:{fromCache,hasPendingWrites:false},exists:()=>true,data:()=>({...fixture(),systemPhase:'awarded'})});
  next(snap(true));serverConfirm=()=>{if(options.includeMetadataChanges)next(snap(false))};return ()=>{};
 }});
 api.subscribeTimelineConfig(x=>values.push(x),undefined,x=>states.push(x));assert.equal(values.length,0);serverConfirm();assert.equal(values[0]?.systemPhase,'awarded');assert.equal(states.at(-1),'server');
});
