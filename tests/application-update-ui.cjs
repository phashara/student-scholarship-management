const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');
const {React,Renderer,components,text,button}=require('./support/reactHarness.cjs');
const {act}=React;const trees=[];
const app=(overrides={})=>({id:'FSS-2569-001',studentId:'12345678',academicYear:'2569',createdAt:'2026-12-01',updatedAt:'2026-12-01',status:'interviewed',fullName:'Synthetic Applicant',department:'จิตวิทยา',studyYear:'ชั้นปีที่ 1',gpaxRange:'3.00 - 3.49',phone:'0800000000',homeAddress:'Synthetic address',agreedToTerms:true,pdpaConsent:true,reviewerNotes:'original',finalRank:1,...overrides});
async function render(Component,props){let tree;await act(async()=>{tree=Renderer.create(React.createElement(Component,props))});trees.push(tree);return tree}
afterEach(async()=>{await act(async()=>{while(trees.length)trees.pop().unmount()})});
function rejected(){const p=Promise.reject(new Error('server denied'));p.catch(()=>{});return p}
const alerts=tree=>tree.root.findAllByProps({role:'alert'}).map(text).join(' ');
test('edit rejection keeps typed input and displays an error without success or closing',async()=>{
 const {Edit}=components();let closed=0;const tree=await render(Edit,{isOpen:true,application:app(),onClose:()=>closed++,onSave:rejected});
 const field=tree.root.findAllByType('input').find(n=>n.props.value==='Synthetic Applicant');
 await act(async()=>field.props.onChange({target:{value:'Corrected'}}));
 await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(tree.root.findAllByType('input').some(n=>n.props.value==='Corrected'),true);assert.match(alerts(tree),/บันทึก.*ไม่สำเร็จ/);assert.equal(closed,0);assert.equal(text(tree.toJSON()).includes('สำเร็จเรียบร้อย!'),false);
});
test('edit modal can close/reopen and switch applicants without stale state or hook failure',async()=>{
 const {Edit}=components();const props={isOpen:false,application:null,onClose(){},onSave:async()=>{}};
 const tree=await render(Edit,props);await act(async()=>tree.update(React.createElement(Edit,{...props,isOpen:true,application:app()})));
 assert.equal(tree.root.findAllByType('input').some(n=>n.props.value==='Synthetic Applicant'),true);
 await act(async()=>tree.update(React.createElement(Edit,{...props,isOpen:true,application:app({id:'FSS-2569-002',fullName:'Second Applicant'})})));
 assert.equal(tree.root.findAllByType('input').some(n=>n.props.value==='Second Applicant'),true);
});
test('notes failure is awaited and does not show saved; successful acknowledgement is required',async()=>{
 const {Notes}=components();const tree=await render(Notes,{application:app(),onClose(){},onSaveNotes:rejected});
 await act(async()=>tree.root.findByType('textarea').props.onChange({target:{value:'Typed note'}}));
 await act(async()=>button(tree.root,'บันทึกความเห็น').props.onClick());
 assert.match(alerts(tree),/บันทึก.*ไม่สำเร็จ/);assert.equal(text(tree.toJSON()).includes('บันทึกแล้ว'),false);assert.equal(tree.root.findByType('textarea').props.value,'Typed note');
});
test('inline allocation failure remains visible and never reports saved',async()=>{
 const {Dashboard}=components({saveApplicationOnline:rejected});const tree=await render(Dashboard,{applications:[app()],onRefresh(){},onViewApplication(){}});
 const save=tree.root.findAllByType('button').find(n=>n.props.title==='บันทึกการจัดสรรทุน');assert.ok(save);
 await act(async()=>save.props.onClick());assert.match(text(tree.toJSON()),/บันทึก.*ไม่สำเร็จ/);assert.equal(text(tree.toJSON()).includes('บันทึกแล้ว'),false);
});
test('batch approval reports actual failed count instead of blanket success',async()=>{
 const {Dashboard}=components({saveApplicationOnline:rejected});const tree=await render(Dashboard,{applications:[app()],onRefresh(){},onViewApplication(){}});
 const open=tree.root.findAllByType('button').find(n=>n.props.title==='อนุมัติทุนแบบกลุ่มตามลำดับคะแนนความจำเป็น');assert.ok(open);
 await act(async()=>open.props.onClick());await act(async()=>button(tree.root,'ยืนยันอนุมัติ Top').props.onClick());
 assert.match(text(tree.toJSON()),/สำเร็จ 0.*ไม่สำเร็จ 1/);assert.equal(text(tree.toJSON()).includes('คนเรียบร้อยแล้ว!'),false);
});
test('dashboard propagates edit and notes failures to the dialog consumers',async()=>{
 const {Dashboard,Edit,Notes}=components({saveApplicationOnline:rejected});const tree=await render(Dashboard,{applications:[app()],onRefresh(){},onViewApplication(){}});
 await act(async()=>button(tree.root,'ทะเบียนข้อมูล').props.onClick());
 await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='แก้ไขข้อมูลผู้สมัครในฐานข้อมูล (Admin Edit)').props.onClick());
 await assert.rejects(tree.root.findByType(Edit).props.onSave({...app(),fullName:'Corrected'}),/server denied/);
 await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='ดูใบคะแนนการประเมินรายข้อ (Officer Score Sheet)').props.onClick());
 await assert.rejects(tree.root.findByType(Notes).props.onSaveNotes(app().id,'Typed note'),/server denied/);
});
for(const value of ['', '0']) test('allocation preserves explicit cleared and zero amounts instead of restoring10000 '+JSON.stringify(value),async()=>{
 const calls=[];const {Dashboard}=components({saveApplicationOnline:async(updated,original)=>{calls.push({updated,original});return updated}});
 const tree=await render(Dashboard,{applications:[app({status:'awarded',awardedAmount:10000})],onRefresh(){},onViewApplication(){}});
 const amount=tree.root.findAllByType('input').find(n=>n.props.placeholder==='10000');
 const rank=tree.root.findAllByType('input').find(n=>n.props.title?.startsWith('พิมพ์อันดับมติ'));
 await act(async()=>{amount.props.onChange({target:{value}});rank.props.onChange({target:{value:''}})});
 await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='บันทึกการจัดสรรทุน').props.onClick());
 assert.equal(calls.length,1);assert.equal(calls[0].updated.awardedAmount,value===''?undefined:0);assert.equal(calls[0].updated.finalRank,undefined);assert.equal(calls[0].original.id,app().id);
});

test('status dialog retains entered notes and stays open after server rejection',async()=>{
 const {Dashboard}=components({saveApplicationOnline:rejected});const tree=await render(Dashboard,{applications:[app()],onRefresh(){},onViewApplication(){}});
 await act(async()=>button(tree.root,'ทะเบียนข้อมูล').props.onClick());
 await act(async()=>button(tree.root,'ปรับสถานะ').props.onClick());
 const notes=tree.root.findByType('textarea');await act(async()=>notes.props.onChange({target:{value:'Unsaved status note'}}));
 await act(async()=>button(tree.root,'บันทึกการเปลี่ยนแปลง').props.onClick());
 assert.match(alerts(tree),/บันทึก.*ไม่สำเร็จ/);assert.equal(tree.root.findByType('textarea').props.value,'Unsaved status note');assert.ok(button(tree.root,'บันทึกการเปลี่ยนแปลง'));
});
test('batch approval reports mixed outcomes and refreshes acknowledged records',async()=>{
 let refreshes=0;const {Dashboard}=components({saveApplicationOnline:async updated=>{if(updated.id==='FSS-2569-002')throw new Error('denied');return updated}});
 const tree=await render(Dashboard,{applications:[app(),app({id:'FSS-2569-002',studentId:'22345678'})],onRefresh(){refreshes++},onViewApplication(){}});
 await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='อนุมัติทุนแบบกลุ่มตามลำดับคะแนนความจำเป็น').props.onClick());
 await act(async()=>button(tree.root,'ยืนยันอนุมัติ Top').props.onClick());
 assert.match(alerts(tree),/สำเร็จ 1.*ไม่สำเร็จ 1/);assert.equal(refreshes,1);
});
test('notes shows success only after its pending promise resolves',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r);const {Notes}=components();const tree=await render(Notes,{application:app(),onClose(){},onSaveNotes:()=>pending});
 await act(async()=>{button(tree.root,'บันทึกความเห็น').props.onClick()});
 assert.equal(text(tree.toJSON()).includes('บันทึกแล้ว'),false);assert.equal(tree.root.findAllByType('button').some(b=>b.props.disabled),true);
 await act(async()=>resolve());assert.equal(text(tree.toJSON()).includes('บันทึกแล้ว'),true);
});

test('open editor keeps its opening baseline when a live phone correction arrives',async()=>{
 const calls=[];const {Dashboard}=components({saveApplicationOnline:async(updated,original)=>{calls.push({updated,original});return updated}});
 const initial=app({phone:'0800000000'}),props={applications:[initial],onRefresh(){},onViewApplication(){}};
 const tree=await render(Dashboard,props);await act(async()=>button(tree.root,'ทะเบียนข้อมูล').props.onClick());
 await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='แก้ไขข้อมูลผู้สมัครในฐานข้อมูล (Admin Edit)').props.onClick());
 const field=tree.root.findAllByType('input').find(n=>n.props.value==='Synthetic Applicant');await act(async()=>field.props.onChange({target:{value:'Corrected name'}}));
 await act(async()=>tree.update(React.createElement(Dashboard,{...props,applications:[{...initial,phone:'0899999999'}]})));
 await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
 assert.equal(calls[0].original.phone,'0800000000');assert.equal(calls[0].updated.phone,calls[0].original.phone);
});
test('retrying a mixed batch retains only failed IDs and the confirmed amount',async()=>{
 const calls=[];let retry=false;const {Dashboard}=components({saveApplicationOnline:async(updated)=>{calls.push({id:updated.id,amount:updated.awardedAmount});if(!retry&&updated.id==='FSS-2569-005')throw new Error('denied');return updated}});
 const apps=Array.from({length:7},(_,i)=>app({id:'FSS-2569-00'+(i+1),studentId:String(12345671+i),finalRank:i+1}));
 const props={applications:apps,onRefresh(){},onViewApplication(){}};const tree=await render(Dashboard,props);
 await act(async()=>button(tree.root,'รอการตัดสินผล').props.onClick());await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='อนุมัติทุนแบบกลุ่มตามลำดับคะแนนความจำเป็น').props.onClick());
 await act(async()=>button(tree.root,'Top 5').props.onClick());await act(async()=>button(tree.root,'ยืนยันอนุมัติ Top').props.onClick());
 assert.equal(calls.length,5);retry=true;
 await act(async()=>tree.update(React.createElement(Dashboard,{...props,applications:apps.map((a,i)=>i<4?{...a,status:'awarded',awardedAmount:10000}:a)})));
 const retryButton=button(tree.root,'ลองบันทึกรายการที่ไม่สำเร็จ')||button(tree.root,'ยืนยันอนุมัติ Top');await act(async()=>retryButton.props.onClick());
 assert.deepEqual(calls.slice(5),[{id:'FSS-2569-005',amount:10000}]);
});
test('rejected inline award has no acknowledged status and survives replacement listener snapshots',async()=>{
 const {Dashboard}=components({saveApplicationOnline:rejected});const props={applications:[app()],onRefresh(){},onViewApplication(){}};const tree=await render(Dashboard,props);
 const status=tree.root.findAllByType('select').find(n=>n.props.value==='interviewed');await act(async()=>status.props.onChange({target:{value:'awarded'}}));
 assert.equal(text(tree.toJSON()).includes('เชื่อมโยงสู่หน้าประกาศผลแล้ว'),false);assert.equal(text(tree.toJSON()).includes('บันทึกสถานะได้รับทุนแล้ว'),false);
 const amount=tree.root.findAllByType('input').find(n=>n.props.placeholder==='10000');await act(async()=>amount.props.onChange({target:{value:'1250'}}));
 await act(async()=>tree.update(React.createElement(Dashboard,{...props,applications:[{...props.applications[0]}]})));
 assert.equal(tree.root.findAllByType('select').find(n=>n.props.value==='awarded')?.props.value,'awarded');assert.equal(tree.root.findAllByType('input').find(n=>n.props.placeholder==='10000').props.value,'1250');
});
test('inline status and preset controls are disabled while acknowledgement is pending',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r);const {Dashboard}=components({saveApplicationOnline:()=>pending});const initial=app();const tree=await render(Dashboard,{applications:[initial],onRefresh(){},onViewApplication(){}});
 await act(async()=>{tree.root.findAllByType('select').find(n=>n.props.value==='interviewed').props.onChange({target:{value:'awarded'}})});
 assert.equal(tree.root.findAllByType('select').find(n=>n.props.value==='awarded').props.disabled,true);assert.equal(button(tree.root,'5 พัน').props.disabled,true);
 await act(async()=>resolve({...initial,status:'awarded',awardedAmount:10000}));assert.equal(text(tree.toJSON()).includes('บันทึกสถานะได้รับทุนแล้ว'),true);
});
for(const mode of ['editor','status','inline'])test(mode+' unrelated edit retains historical amount and exact unedited notes',async()=>{
 const calls=[];const initial=app({awardedAmount:1250,reviewerNotes:'  historical spacing  '});const {Dashboard}=components({saveApplicationOnline:async(updated,original)=>{calls.push({updated,original});return updated}});
 const tree=await render(Dashboard,{applications:[initial],onRefresh(){},onViewApplication(){}});
 if(mode==='editor'){
  await act(async()=>button(tree.root,'ทะเบียนข้อมูล').props.onClick());await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='แก้ไขข้อมูลผู้สมัครในฐานข้อมูล (Admin Edit)').props.onClick());
  await act(async()=>tree.root.findAllByType('input').find(n=>n.props.value==='Synthetic Applicant').props.onChange({target:{value:'Corrected'}}));
  await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
 }else if(mode==='status'){
  await act(async()=>button(tree.root,'ทะเบียนข้อมูล').props.onClick());await act(async()=>button(tree.root,'ปรับสถานะ').props.onClick());await act(async()=>button(tree.root,'บันทึกการเปลี่ยนแปลง').props.onClick());
 }else await act(async()=>tree.root.findAllByType('button').find(n=>n.props.title==='บันทึกการจัดสรรทุน').props.onClick());
 assert.equal(calls[0].updated.awardedAmount,1250);assert.equal(calls[0].updated.reviewerNotes,'  historical spacing  ');
});
test('announcements displays recorded zero and cleared amounts without inventing10000',async()=>{
 const {Announcements}=components();const tree=await render(Announcements,{applications:[app({status:'awarded',awardedAmount:0}),app({id:'FSS-2569-002',studentId:'22345678',status:'awarded',awardedAmount:undefined})],timelineConfig:{academicYear:'2569',systemPhase:'awarded',steps:[]},isAdminLoggedIn:true});
 await act(async()=>button(tree.root,'2. ประกาศรายชื่อผู้ได้รับทุนการศึกษา').props.onClick());
 const cells=tree.root.findAllByType('td').map(text);assert.ok(cells.includes('฿0'));assert.ok(cells.includes('ไม่ระบุ'));assert.equal(cells.some(v=>v==='฿10,000'),false);assert.equal(text(tree.toJSON()).includes('฿20,000'),false);
});
for(const amount of [0,1250])test('editor amount constraints admit server-valid '+amount,async()=>{
 const {Edit}=components();const tree=await render(Edit,{isOpen:true,application:app({status:'awarded',awardedAmount:amount}),onClose(){},onSave:async()=>{}});await act(async()=>button(tree.root,'สถานะและการอนุมัติทุน').props.onClick());
 const input=tree.root.findAllByType('input').find(n=>n.props.type==='number');assert.ok(Number(input.props.min??0)<=amount);assert.ok(input.props.step==='any'||amount%Number(input.props.step??1)===0);
});

test('public announcement views hide names and draft award amounts until each official stage',async()=>{
 const{Announcements}=components();const props={applications:[app({status:'awarded',awardedAmount:1250})],timelineConfig:{academicYear:'2569',systemPhase:'closed_screening',steps:[]},isAdminLoggedIn:false};const tree=await render(Announcements,props);
 assert.equal(text(tree.toJSON()).includes('Synthetic Applicant'),false);
 await act(async()=>tree.update(React.createElement(Announcements,{...props,timelineConfig:{...props.timelineConfig,systemPhase:'interview_announced'}})));
 await act(async()=>button(tree.root,'2. ประกาศรายชื่อผู้ได้รับทุนการศึกษา').props.onClick());assert.equal(text(tree.toJSON()).includes('Synthetic Applicant'),false);assert.equal(text(tree.toJSON()).includes('฿1,250'),false);
});
test('public interview rows retain same-name applicants and sort by name without fabricated document scores',async()=>{
 const{Announcements}=components();const published=(id,fullName,department='จิตวิทยา')=>({id:id.repeat(64),fullName,department,studyYear:'ชั้นปีที่ 1',academicYear:'2569',status:'eligible_for_interview'});
 const tree=await render(Announcements,{applications:[published('b','Zeta applicant'),published('a','Alpha applicant'),published('c','Alpha applicant','ประวัติศาสตร์')],timelineConfig:{academicYear:'2569',systemPhase:'interview_announced',steps:[]},isAdminLoggedIn:false});
 const names=tree.root.findAllByType('td').map(text).filter(value=>value==='Alpha applicant'||value==='Zeta applicant');assert.deepEqual(names,['Alpha applicant','Alpha applicant','Zeta applicant']);
});
