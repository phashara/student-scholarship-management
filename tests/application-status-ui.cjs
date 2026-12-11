const {test}=require('node:test');const assert=require('node:assert/strict');const{React,Renderer,components,text}=require('./support/reactHarness.cjs');const{act}=React;
const status=extra=>({academicYear:'2569',department:'จิตวิทยา',studyYear:'ชั้นปีที่ 1',status:'pending_announcement',...extra});
test('initial tracking query performs lookup and shows loading instead of a false no-match',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r),calls=[];const{Status}=components();let tree;await act(async()=>{tree=Renderer.create(React.createElement(Status,{initialQuery:'12345678',onLookup:query=>{calls.push(query);return pending}}))});
 try{assert.deepEqual(calls,['12345678']);assert.equal(text(tree.toJSON()).includes('กำลังตรวจสอบสถานะ'),true);assert.equal(text(tree.toJSON()).includes('ไม่พบใบสมัคร'),false);await act(async()=>resolve(status()));assert.equal(text(tree.toJSON()).includes('รอประกาศผลอย่างเป็นทางการ'),true)}finally{await act(async()=>tree.unmount())}
});
test('tracking query changes discard a stale earlier lookup response',async()=>{
 const pending=new Map();const lookup=query=>new Promise(resolve=>pending.set(query,resolve));const{Status}=components();let tree;await act(async()=>{tree=Renderer.create(React.createElement(Status,{initialQuery:'12345678',onLookup:lookup}))});
 try{await act(async()=>tree.update(React.createElement(Status,{initialQuery:'22345678',onLookup:lookup})));assert.ok(pending.get('22345678'));await act(async()=>pending.get('22345678')(status({department:'ประวัติศาสตร์'})));await act(async()=>pending.get('12345678')(status({department:'STALE DEPARTMENT'})));assert.equal(text(tree.toJSON()).includes('STALE DEPARTMENT'),false);assert.equal(text(tree.toJSON()).includes('ประวัติศาสตร์'),true)}finally{await act(async()=>tree.unmount())}
});
test('status UI never prints a returned private document ID and preserves a recorded zero award',async()=>{
 const{Status}=components();let tree;await act(async()=>{tree=Renderer.create(React.createElement(Status,{onLookup:async()=>status({id:'PRIVATE-TOKEN-MUST-NOT-APPEAR',status:'awarded',awardedAmount:0})}))});
 try{await act(async()=>tree.root.findByType('input').props.onChange({target:{value:'12345678'}}));await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.equal(text(tree.toJSON()).includes('PRIVATE-TOKEN-MUST-NOT-APPEAR'),false);assert.equal(text(tree.toJSON()).includes('0 บาท'),true)}finally{await act(async()=>tree.unmount())}
});
test('privacy notice describes collected health data and the approved staged public-name disclosure',async()=>{
 const{Privacy}=components();let tree;await act(async()=>{tree=Renderer.create(React.createElement(Privacy,{isOpen:true,onClose(){}}))});
 try{const copy=text(tree.toJSON());assert.match(copy,/สุขภาพ/);assert.match(copy,/หลังประกาศรายชื่อผู้มีสิทธิ์สัมภาษณ์/);assert.match(copy,/หลังประกาศผลการจัดสรรทุน/);assert.equal(copy.includes('ข้อมูลส่วนบุคคลจะถูกเปิดเผยเฉพาะคณะกรรมการพิจารณาทุนการศึกษาเท่านั้น'),false)}finally{await act(async()=>tree.unmount())}
});
test('successful server no-match stays authoritative when the status route has no roster subscription',async()=>{
 const{Status}=components();let tree;await act(async()=>{tree=Renderer.create(React.createElement(Status,{applicationsAreCurrent:false,onLookup:async()=>null,initialQuery:'FSS-SYNTHETIC-NONEXISTENT'}))});
 try{const copy=text(tree.toJSON());assert.equal(copy.includes('ไม่พบข้อมูลใบสมัคร'),true);assert.equal(copy.includes('ข้อมูลในเครื่องอาจไม่ครบ'),false);assert.equal(copy.includes('ยังยืนยันผลการค้นหาไม่ได้'),false)}finally{await act(async()=>tree.unmount())}
});
