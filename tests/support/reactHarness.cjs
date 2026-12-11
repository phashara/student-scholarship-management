const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('../../functions/node_modules/typescript');
const React=require('react'),Renderer=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
global.localStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
function components(service={}, {timeline=false,pdf={},pdfExport={}}={}){
 const root=path.resolve('src'),cache=new Map();
 const overrides=new Map([
  [path.join(root,'services/firebaseService.ts'),{saveApplicationOnline:async()=>{},saveTimelineConfigOnline:async()=>{},...service}],
  [path.join(root,'utils/pdfRenderer.ts'),{renderPdfPages:async()=>[],...pdf}],
  [path.join(root,'utils/pdfExport.ts'),{downloadElementAsPdf:async()=>true,getStudentPdfFileName:()=> 'test.pdf',...pdfExport}],
 ]);
 for(const name of ['DocumentViewerModal','DeleteApplicantModal','TimelineEditorModal','LifecyclePhaseControl']) if (!timeline || !['TimelineEditorModal','LifecyclePhaseControl'].includes(name)) overrides.set(path.join(root,'components',name+'.tsx'),{[name]:()=>null});
 function load(file){
  if(overrides.has(file))return overrides.get(file);if(cache.has(file))return cache.get(file).exports;
  const mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));cache.set(file,mod);
  const originalRequire=mod.require.bind(mod);
  mod.require=id=>{if(id.startsWith('.')){const base=path.resolve(path.dirname(file),id);for(const candidate of [base,base+'.ts',base+'.tsx'])if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile())return load(candidate)}return originalRequire(id)};
  const result=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}});
  mod._compile(result.outputText,file);return mod.exports;
 }
 return {Slip:()=>load(path.join(root,'components/ApplicationSlipModal.tsx')).ApplicationSlipModal,List:()=>load(path.join(root,'components/ApplicantListSection.tsx')).ApplicantListSection,Form:()=>load(path.join(root,'components/ScholarshipForm.tsx')).ScholarshipForm,Clear:()=>load(path.join(root,'components/ClearApplicationsModal.tsx')).ClearApplicationsModal,TimelineEditor:load(path.join(root,'components/TimelineEditorModal.tsx')).TimelineEditorModal,Lifecycle:load(path.join(root,'components/LifecyclePhaseControl.tsx')).LifecyclePhaseControl,Timeline:load(path.join(root,'components/TimelineSection.tsx')).TimelineSection,Privacy:load(path.join(root,'components/PrivacyNotice.tsx')).PrivacyNotice,Status:load(path.join(root,'components/StatusTracker.tsx')).StatusTracker,Announcements:load(path.join(root,'components/AnnouncementsSection.tsx')).AnnouncementsSection,Edit:load(path.join(root,'components/AdminEditApplicantModal.tsx')).AdminEditApplicantModal,Notes:load(path.join(root,'components/ItemizedScoreModal.tsx')).ItemizedScoreModal,Dashboard:load(path.join(root,'components/ReviewerDashboard.tsx')).ReviewerDashboard};
}
const text=node=>typeof node==='string'?node:!node?'':Array.isArray(node)?node.map(text).join(''):text(node.children);
const button=(root,label)=>root.findAllByType('button').find(node=>text(node).includes(label));
module.exports={React,Renderer,components,text,button};
