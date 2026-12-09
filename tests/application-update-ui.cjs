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
