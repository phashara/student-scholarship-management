const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseApplicationUpdate}=require('../functions/lib/applicationUpdates.js');
const id='FSS-2569-11111111-1111-4111-8111-111111111111';
const original=()=>({id,submissionToken:'11111111-1111-4111-8111-111111111111',studentId:'12345678',academicYear:'2569',createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',status:'awarded',fullName:'Test Applicant',department:'จิตวิทยา',studyYear:'ชั้นปีที่ 1',phone:'0800000000',homeAddress:'Synthetic address',gpaxRange:'3.00 - 3.49',agreedToTerms:true,pdpaConsent:true,awardedAmount:10000,finalRank:1,reviewerNotes:'original'});
const patch=(changes={},clearFields=[])=>({applicationId:id,changes,clearFields});
const invalid=input=>assert.throws(()=>parseApplicationUpdate(input,original()),{code:'invalid-argument'});

test('rejects unknown, immutable, prototype and dotted update fields',()=>{
 for(const field of ['unexpected','studentId','academicYear','createdAt','updatedAt','submissionToken','id','pdpaConsent','agreedToTerms','reviewerNotes.value','__proto__','constructor']) invalid(patch(Object.fromEntries([[field,'tampered']])));
 for(const input of [null,[],{},patch([],[]),{...patch(),extra:true},{...patch(),applicationId:'bad/id'}])invalid(input);
});
test('validates review status, finite nonnegative amounts and positive safe integer ranks',()=>{
 for(const changes of [{status:'invalid'},{status:1},{awardedAmount:-1},{awardedAmount:Infinity},{awardedAmount:NaN},{awardedAmount:'10000'},{awardedAmount:Number.MAX_SAFE_INTEGER+1},{finalRank:0},{finalRank:-1},{finalRank:1.5},{finalRank:'1'},{finalRank:NaN}])invalid(patch(changes));
 assert.deepEqual(parseApplicationUpdate(patch({status:'interviewed',awardedAmount:0,finalRank:2}),original()),{changes:{status:'interviewed',awardedAmount:0,finalRank:2},clearFields:[]});
});
test('enforces changed text lengths, required text and existing option enums',()=>{
 for(const changes of [{fullName:''},{fullName:'   '},{fullName:'x'.repeat(201)},{phone:7},{reviewerNotes:'x'.repeat(5001)},{department:'invented'},{studyYear:'year5'},{parentsMaritalStatus:'invented'},{familyYearlyIncome:'anything'}])invalid(patch(changes));
 const result=parseApplicationUpdate(patch({department:'ภาควิชาประวัติศาสตร์',familyYearlyIncome:'90,000 - 119,999'}),original());
 assert.equal(result.changes.department,'ภาควิชาประวัติศาสตร์');
});
test('unchanged historical values do not block a notes-only patch or legacy full snapshot',()=>{
 const stored={...original(),department:'Historical department',familyYearlyIncome:'Legacy income'};
 assert.deepEqual(parseApplicationUpdate(patch({reviewerNotes:'reviewed'}),stored),{changes:{reviewerNotes:'reviewed'},clearFields:[]});
 assert.deepEqual(parseApplicationUpdate({application:{...stored,reviewerNotes:'reviewed',updatedAt:'ignored client clock'}},stored),{changes:{reviewerNotes:'reviewed'},clearFields:[]});
});
test('legacy adapter accepts only recognized identity alias and ignores client updatedAt',()=>{
 const stored={...original(),id:id.replace('FSS-','APP-')};
 const result=parseApplicationUpdate({application:{...stored,id,updatedAt:'future clock',reviewerNotes:'reviewed'}},stored);
 assert.deepEqual(result,{changes:{reviewerNotes:'reviewed'},clearFields:[]});
 for(const application of [{...stored,studentId:'99999999'},{...stored,academicYear:'2570'},{...stored,createdAt:'altered'},{...stored,unknown:true}]) invalid({application});
});
test('only three reviewer values can be cleared, with no duplicates or set/clear conflict',()=>{
 assert.deepEqual(parseApplicationUpdate(patch({},['awardedAmount','reviewerNotes','finalRank']),original()),{changes:{},clearFields:['awardedAmount','reviewerNotes','finalRank']});
 for(const clearFields of [['fullName'],['id'],['finalRank','finalRank'],[1],'reviewerNotes'])invalid(patch({},clearFields));
 invalid(patch({reviewerNotes:'changed'},['reviewerNotes']));
});
const attachment=n=>({fileName:'synthetic.png',fileType:'image/png',fileSize:n,dataUrl:'data:image/png;base64,'+Buffer.alloc(n).toString('base64'),uploadedAt:'2026-12-09T00:00:00Z'});
test('attachment changes validate actual byte counts and combined effective budgets',()=>{
 invalid(patch({studentPhotoDoc:attachment(451*1024)}));
 invalid(patch({studentPhotoDoc:{...attachment(16),fileSize:1}}));
 const stored={...original(),academicTranscriptDoc:attachment(400*1024)};
 assert.throws(()=>parseApplicationUpdate(patch({studentPhotoDoc:attachment(300*1024)}),stored),{code:'invalid-argument'});
 assert.equal(parseApplicationUpdate(patch({studentPhotoDoc:attachment(10)}),original()).changes.studentPhotoDoc.fileSize,10);
});
