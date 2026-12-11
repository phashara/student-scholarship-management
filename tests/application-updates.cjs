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

const {createApplicationUpdateService}=require('../functions/lib/applicationUpdates.js');
const {memoryStore}=require('./support/roleHarness.cjs');
const actor={uid:'synthetic-admin',email:'operator@nu.ac.th'},stamp='2026-12-09T05:00:00.000Z';
function serviceFixture(legacy=false){const store=memoryStore();const actual=legacy?id.replace('FSS-','APP-'):id;store.records.set('scholarship_applications/'+actual,{...original(),id:actual});return {...store,actual,service:createApplicationUpdateService({db:store.db,now:()=>stamp})}}
test('update service deletes reviewer values, stamps server time and returns authoritative retained fields',async()=>{
 const x=serviceFixture();const result=await x.service.update(actor,patch({fullName:'Corrected'},['awardedAmount','reviewerNotes','finalRank']));
 assert.equal(result.fullName,'Corrected');assert.equal(result.updatedAt,stamp);assert.equal(result.createdAt,original().createdAt);assert.equal(result.studentId,'12345678');
 for(const key of ['awardedAmount','reviewerNotes','finalRank']){assert.equal(Object.hasOwn(result,key),false);assert.equal(Object.hasOwn(x.records.get('scholarship_applications/'+id),key),false)}
 const audits=[...x.records.entries()].filter(([key])=>key.startsWith('audit_logs/'));assert.equal(audits.length,1);assert.ok(audits[0][1].timestamp);assert.equal(JSON.stringify(audits[0][1]).includes('Corrected'),false);
});
test('legacy fallback updates the actual APP record and never creates a FSS copy',async()=>{
 const x=serviceFixture(true);const result=await x.service.update(actor,patch({reviewerNotes:'reviewed'}));
 assert.equal(result.id,x.actual);assert.equal(x.records.has('scholarship_applications/'+id),false);assert.equal(x.records.get('scholarship_applications/'+x.actual).reviewerNotes,'reviewed');
});
test('missing application and malformed update never create or mutate records',async()=>{
 const x=serviceFixture();await assert.rejects(x.service.update(actor,{...patch({reviewerNotes:'reviewed'}),applicationId:'FSS-missing'}),{code:'not-found'});
 await assert.rejects(x.service.update(actor,patch({studentId:'99999999'})),{code:'invalid-argument'});assert.deepEqual(x.records.get('scholarship_applications/'+id),original());assert.equal(x.records.size,1);
});
test('audit failure rolls back update and clear in the same transaction',async()=>{
 const x=serviceFixture();x.failAudit('');const run=x.db.runTransaction;x.db.runTransaction=callback=>run(tx=>callback({...tx,create:(ref,data)=>{if(ref.path.startsWith('audit_logs/'))throw new Error('audit blocked');return tx.create(ref,data)}}));
 await assert.rejects(x.service.update(actor,patch({reviewerNotes:'changed'},['awardedAmount'])));assert.deepEqual(x.records.get('scholarship_applications/'+id),original());
});
test('concurrent disjoint patches retain both changes',async()=>{
 const x=serviceFixture();await Promise.all([x.service.update(actor,patch({fullName:'Corrected'})),x.service.update(actor,patch({reviewerNotes:'reviewed'}))]);
 const saved=x.records.get('scholarship_applications/'+id);assert.equal(saved.fullName,'Corrected');assert.equal(saved.reviewerNotes,'reviewed');
});
test('expected student identity guards against writing an unrelated alias record',async()=>{
 const x=serviceFixture();await assert.rejects(x.service.update(actor,{...patch({reviewerNotes:'changed'}),expectedStudentId:'99999999'}),{code:'failed-precondition'});
 assert.deepEqual(x.records.get('scholarship_applications/'+id),original());
});

test('server accepts every current form option without changing scoring constants',()=>{
 const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
 const ts=require('../functions/node_modules/typescript');const file=path.resolve('src/data/scholarshipData.ts');
 const mod=new Module(file,module);mod.filename=file;mod.require=id=>id.includes('departments')?require('../functions/lib/departments.js'):({});
 mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
 const names={department:'OFFICIAL_DEPARTMENTS_2569',studyYear:'STUDY_YEAR_OPTIONS',gpaxRange:'GPAX_RANGE_OPTIONS',fatherStatus:'PERSON_STATUS_OPTIONS',motherStatus:'PERSON_STATUS_OPTIONS',guardianStatus:'PERSON_STATUS_OPTIONS',fatherOccupation:'OCCUPATION_OPTIONS',motherOccupation:'OCCUPATION_OPTIONS',guardianOccupation:'OCCUPATION_OPTIONS',guardianRelation:'GUARDIAN_RELATION_OPTIONS',parentsMaritalStatus:'PARENTS_MARITAL_OPTIONS',familyIllnessStatus:'FAMILY_ILLNESS_OPTIONS',siblingsStudyingCount:'SIBLINGS_STUDYING_OPTIONS',familyYearlyIncome:'INCOME_BRACKET_OPTIONS',monthlyAllowance:'MONTHLY_ALLOWANCE_OPTIONS',studentLoanStatus:'STUDENT_LOAN_OPTIONS',pastScholarshipHistory:'PAST_SCHOLARSHIP_OPTIONS',accommodationType:'ACCOMMODATION_OPTIONS',partTimeWorkHistory:'PART_TIME_WORK_OPTIONS',studentActivityParticipation:'ACTIVITY_PARTICIPATION_OPTIONS',volunteerWorkParticipation:'VOLUNTEER_PARTICIPATION_OPTIONS'};
 for(const [key,name]of Object.entries(names)){assert.ok(mod.exports[name]?.length,name);for(const value of mod.exports[name])assert.doesNotThrow(()=>parseApplicationUpdate(patch({[key]:value}),original()),key+':'+value)}
});
test('effective payload budget rejects growth while allowing a shrinking historical oversized record',()=>{
 const existing={...original(),legacyBlob:'x'.repeat(850000)};
 assert.throws(()=>parseApplicationUpdate(patch({reviewerNotes:'longer than original note'}),existing),{code:'invalid-argument'});
 assert.deepEqual(parseApplicationUpdate(patch({reviewerNotes:'a'}),existing).changes,{reviewerNotes:'a'});
});

test('explicit null clearFields rejects instead of creating a no-op audit',()=>{
 invalid({...patch(),clearFields:null});
});
test('final committed payload includes server timestamp before enforcing the byte budget',async()=>{
 const x=serviceFixture();const existing={...original(),updatedAt:''};existing.legacyBlob='';existing.legacyBlob='x'.repeat(850000-Buffer.byteLength(JSON.stringify(existing),'utf8'));
 assert.equal(Buffer.byteLength(JSON.stringify(existing),'utf8'),850000);x.records.set('scholarship_applications/'+id,existing);
 await assert.rejects(x.service.update(actor,patch()),{code:'invalid-argument'});
 assert.deepEqual(x.records.get('scholarship_applications/'+id),existing);assert.equal(x.records.size,1);
 const fitting={...existing,legacyBlob:existing.legacyBlob.slice(24)};x.records.set('scholarship_applications/'+id,fitting);
 const result=await x.service.update(actor,patch());assert.ok(Buffer.byteLength(JSON.stringify(result),'utf8')<=850000);assert.equal(result.updatedAt,stamp);
});
