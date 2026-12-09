'use strict';
// Consolidate the attribution workstream without changing selection, ledger,
// ownership, semantic closure or the initial catalog's activation blockers.
const {digest}=require('./integrated-review');
const {createNeutralDispositionSession}=require('./functional-neutral-support-disposition');
const {createResidualDispositionSession}=require('./functional-residual-disposition');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const clone=v=>JSON.parse(JSON.stringify(v));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const routes={undecided:'editorialDisposition',keepPending:'editorialDisposition',retainTechnicalEvidence:'technicalRetention',requireConsultation:'consultation',requireDependencySupport:'dependencySupport',requireMechanicalSupport:'mechanicalSupport'};
const residualRoutes={undecided:'residualEvidence',keepPending:'residualEvidence',inspectStructure:'residualStructure',seekAttributionEvidence:'residualAttribution'};
function buildWorkQueue(report,n,u,groupIndex,residualIndex,namedRows){
 const items=[],byRoute={},byCategory={},seen=new Set();
 const add=(item,rows)=>{
  for(const row of rows){assert(!seen.has(row.coordinate),'functionalAttributionWorkQueuePartitionMismatch');seen.add(row.coordinate);}
  const entry={...item,rows:clone(rows),rowCount:rows.length,activation:'review-required',approval:false,runtimeEligible:false,executable:false};
  items.push(seal(entry));
  byRoute[item.route]=(byRoute[item.route]||0)+rows.length;
  byCategory[item.category]=(byCategory[item.category]||0)+rows.length;
 };
 for(const g of n.groups){
  const source=groupIndex.get(g.groupId),decision=g.decision?.disposition??'undecided',route=routes[decision];
  assert(source&&source.rowFingerprint===g.rowFingerprint&&source.rows.length===g.rows&&route,'functionalAttributionWorkQueueBindingMismatch');
  add({workId:g.groupId,origin:source.origin,category:source.category,role:source.role,route,decisionRecorded:g.decision!==null,decision: g.decision,blocked:route!=='technicalRetention',binding:g.rowFingerprint},source.rows);
 }
 for(const row of u.records){
  const source=residualIndex.get(row.coordinate),route=residualRoutes[row.decision?.action??'undecided'];
  assert(source&&source.recordFingerprint===row.recordFingerprint&&route,'functionalAttributionWorkQueueBindingMismatch');
  add({workId:'residual:'+digest(row.coordinate),origin:source.origin,category:'unclassifiedAttributionEvidence',role:'unclassified',route,decisionRecorded:row.decision!==null,decision:row.decision,blocked:true,binding:row.recordFingerprint},[{coordinate:row.coordinate,inputFingerprint:source.inputFingerprint}]);
 }
 for(const row of namedRows)add({workId:'named:'+digest(row.coordinate),origin:row.origin,category:'namedSourcePending',role:'unresolved',route:'namedSourceReview',decisionRecorded:false,decision:null,blocked:true,binding:row.inputFingerprint},[{coordinate:row.coordinate,inputFingerprint:row.inputFingerprint}]);
 items.sort((a,b)=>cmp(a.workId,b.workId));
 const pending=items.reduce((sum,i)=>sum+(i.blocked?i.rowCount:0),0),s=report.summary;
 assert(seen.size===s.observedPending+s.namedSourcePending&&pending===s.pendingAttributionWork&&(byRoute.technicalRetention||0)===s.technicalEvidenceRetained&&(byRoute.editorialDisposition||0)===s.neutralUndecidedOrPending&&['consultation','dependencySupport','mechanicalSupport'].reduce((sum,k)=>sum+(byRoute[k]||0),0)===s.requiredSpecialistWork&&['residualEvidence','residualStructure','residualAttribution'].reduce((sum,k)=>sum+(byRoute[k]||0),0)===s.residualBlocked&&(byRoute.namedSourceReview||0)===s.namedSourcePending,'functionalAttributionWorkQueueAccountingMismatch');
 return seal({schemaVersion:'dnd-upstream-functional-attribution-work-queue.v1',commits:report.commits,bindings:{...report.bindings,attributionDisposition:report.fingerprint},summary:{rows:seen.size,groups:items.length,pending,retainedTechnical:s.technicalEvidenceRetained,byRoute,byCategory},items,scope:'privateAttributionWorkQueueOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
function createAttributionDispositionSession(plan,manifest,snapshots,neutralEvidence){
 const neutral=createNeutralDispositionSession(plan,manifest,snapshots,neutralEvidence);
 const residual=createResidualDispositionSession(plan,manifest,snapshots);
 const {worksheet,decisionsTemplate:neutralTemplate}=neutral.prepared;
 const {evidence,residualReview}=residual.prepared;
 const residualTemplate=residual.prepareDecisions();
 const expected=new Map(),classified=new Map(),unclassified=new Map();
 for(const r of plan.rows){
  if(r.sourceId===JSON.stringify([r.origin,null])&&['sourcePending','sharedSupportPending'].includes(r.disposition)){
   const key=coord(r);
   assert(!expected.has(key),'functionalAttributionDispositionPartitionMismatch');
   expected.set(key,r.valueFingerprint);
  }
 }
 for(const g of worksheet.candidates)for(const row of g.rows){
  assert(expected.get(row.coordinate)===row.inputFingerprint&&!classified.has(row.coordinate),'functionalAttributionDispositionPartitionMismatch');
  classified.set(row.coordinate,{inputFingerprint:row.inputFingerprint,category:g.category});
 }
 for(const row of residualReview.records){
  assert(expected.get(row.coordinate)===row.inputFingerprint&&!classified.has(row.coordinate)&&!unclassified.has(row.coordinate),'functionalAttributionDispositionPartitionMismatch');
  unclassified.set(row.coordinate,row.inputFingerprint);
 }
 const seen=new Set();
 for(const row of evidence.records){
  const match=classified.get(row.coordinate);
  assert(!seen.has(row.coordinate)&&expected.get(row.coordinate)===row.inputFingerprint&&(match?row.classification==='classifiedNeutralSupport'&&row.category===match.category&&row.inputFingerprint===match.inputFingerprint:row.classification==='unclassifiedAttributionEvidence'&&unclassified.get(row.coordinate)===row.inputFingerprint),'functionalAttributionDispositionPartitionMismatch');
  seen.add(row.coordinate);
 }
 assert(seen.size===expected.size&&classified.size+unclassified.size===expected.size&&worksheet.summary.observedPending===expected.size&&worksheet.summary.preserved===classified.size&&worksheet.summary.unclassified===unclassified.size&&residualReview.summary.residual===unclassified.size,'functionalAttributionDispositionPartitionMismatch');
 const namedPending=evidence.summary.namedPending;
 const namedRows=plan.rows.filter(r=>r.disposition==='sourcePending'&&r.sourceId!==JSON.stringify([r.origin,null])).map(r=>({coordinate:coord(r),inputFingerprint:r.valueFingerprint,origin:r.origin}));
 assert(namedRows.length===namedPending,'functionalAttributionDispositionPartitionMismatch');
 const groupIndex=new Map(worksheet.candidates.map(g=>[g.groupId,clone(g)]));
 // The detached template contains the exact record fingerprints calculated
 // during the private review's seal, raw hash and membership verification.
 // The public prepared review is still untouched during construction.
 const residualFingerprints=new Map(residualTemplate.decisions.map(d=>[d.coordinate,d.recordFingerprint]));
 assert(residualFingerprints.size===residualReview.records.length,'functionalAttributionDispositionPartitionMismatch');
 const residualIndex=new Map(residualReview.records.map(r=>{
  const recordFingerprint=residualFingerprints.get(r.coordinate);
  assert(recordFingerprint,'functionalAttributionDispositionPartitionMismatch');
  return [r.coordinate,{recordFingerprint,origin:r.origin,inputFingerprint:r.inputFingerprint}];
 }));
 const bindings={inputPlan:plan.fingerprint,manifest:manifest.fingerprint,unattributedEvidence:evidence.fingerprint,neutralWorksheet:worksheet.fingerprint,residualReview:residualReview.fingerprint};
 // Capture only verified counts and bindings. The exposed templates and
 // worksheets cannot modify the closed-over evaluators.
 const templates=JSON.parse(JSON.stringify({neutral:neutralTemplate,residual:residualTemplate}));
 const batchProposal=neutral.prepareBatches().proposal;
 const bundleWorksheet=clone(worksheet),bundleResidualReview=clone(residualReview);
 // Keep the raw evidence snapshot private from caller mutation.
 const specialistEvidence=clone(evidence);
 function evaluate(neutralDoc=templates.neutral,residualDoc=templates.residual){
  const n=neutralDoc?.schemaVersion==='dnd-upstream-neutral-support-batch-decisions.v1'?neutral.applyBatches(batchProposal,neutralDoc):neutral.apply(neutralDoc);
  const u=residual.apply(residualDoc);
  const ns=n.summary,us=u.summary;
  assert(ns.observedPending===expected.size&&ns.preserved===classified.size&&ns.unclassified===unclassified.size&&us.observedPending===expected.size&&us.classified===classified.size&&us.residual===unclassified.size&&us.blockedRows===unclassified.size,'functionalAttributionDispositionAccountingMismatch');
  const neutralDecisionsRecorded=n.groups.reduce((sum,g)=>sum+(g.decision?g.rows:0),0);
  const summary={observedPending:expected.size,classified:classified.size,unclassified:unclassified.size,namedSourcePending:namedPending,neutralDecisionsRecorded,residualDecisionsRecorded:us.decisionsRecorded,neutralUndecidedOrPending:ns.undecidedRows,technicalEvidenceRetained:ns.technicalEvidenceRows,requiredSpecialistWork:ns.requiredWorkRows,residualBlocked:us.blockedRows};
  summary.pendingAttributionWork=summary.neutralUndecidedOrPending+summary.requiredSpecialistWork+summary.residualBlocked+summary.namedSourcePending;
  assert(summary.observedPending===summary.neutralUndecidedOrPending+summary.technicalEvidenceRetained+summary.requiredSpecialistWork+summary.residualBlocked,'functionalAttributionDispositionAccountingMismatch');
  const blockers=[
   {code:'neutralDispositionPending',rows:summary.neutralUndecidedOrPending},
   {code:'neutralSpecialistWorkPending',rows:summary.requiredSpecialistWork},
   {code:'unclassifiedAttributionEvidence',rows:summary.residualBlocked},
   {code:'namedSourceDecisionPending',rows:summary.namedSourcePending}
  ].filter(b=>b.rows>0);
  const reviewActionsRecorded=summary.neutralDecisionsRecorded===summary.classified&&summary.residualDecisionsRecorded===summary.unclassified;
  const report=seal({schemaVersion:'dnd-upstream-functional-attribution-disposition.v1',commits:plan.commits,bindings:{...bindings,neutralDisposition:n.fingerprint,residualDisposition:u.fingerprint},summary,gate:{status:blockers.length?'blocked':'technicalReviewAccounted',reviewActionsRecorded,blockers},scope:'privateAttributionDispositionOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
  return {report,n,u};
 }
 function apply(neutralDoc,residualDoc){return evaluate(neutralDoc,residualDoc).report;}
 function prepareWorkQueue(neutralDoc,residualDoc){
  const {report,n,u}=evaluate(neutralDoc,residualDoc);
  return {report,queue:buildWorkQueue(report,n,u,groupIndex,residualIndex,namedRows)};
 }
 function prepareSpecialistInputs(neutralDoc,residualDoc){
  const {report,queue}=prepareWorkQueue(neutralDoc,residualDoc);
  const specialistInputs=require('./functional-attribution-specialist-inputs').buildSpecialistInputs(report,queue,specialistEvidence);
  return {report,queue,specialistInputs};
 }
 function prepareMainFileIndexEvidence(neutralDoc,residualDoc){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const mainFileIndexEvidence=require('./functional-main-file-index-evidence').buildMainFileIndexEvidence(plan,manifest,snapshots,result.specialistInputs);
  return {...result,mainFileIndexEvidence};
 }
 function prepareMainMetadataEvidence(neutralDoc,residualDoc){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const mainMetadataEvidence=require('./functional-main-metadata-evidence').buildMainMetadataEvidence(plan,manifest,snapshots,result.specialistInputs);
  return {...result,mainMetadataEvidence};
 }
 function prepareBrewIndexEvidence(neutralDoc,residualDoc){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const brewIndexEvidence=require('./functional-brew-index-evidence').buildBrewIndexEvidence(plan,manifest,snapshots,result.specialistInputs);
  return {...result,brewIndexEvidence};
 }
 function prepareBrewSharedDeclarationEvidence(neutralDoc,residualDoc){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const brewSharedDeclarationEvidence=require('./functional-brew-shared-declaration-evidence').buildBrewSharedDeclarationEvidence(plan,manifest,snapshots,result.specialistInputs);
  return {...result,brewSharedDeclarationEvidence};
 }
 function prepareMainLookupEvidence(neutralDoc,residualDoc,variantOutputs){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const mainLookupEvidence=require('./functional-main-lookup-evidence').buildMainLookupEvidence(plan,manifest,snapshots,result.specialistInputs,variantOutputs);
  return {...result,mainLookupEvidence};
 }
 function prepareMainNavigationEvidence(neutralDoc,residualDoc){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const mainNavigationEvidence=require('./functional-main-navigation-evidence').buildMainNavigationEvidence(plan,manifest,snapshots,result.specialistInputs);
  return {...result,mainNavigationEvidence};
 }
 function prepareBrewMetadataEvidence(neutralDoc,residualDoc){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const brewMetadataEvidence=require('./functional-brew-metadata-evidence').buildBrewMetadataEvidence(plan,manifest,snapshots,result.specialistInputs);
  return {...result,brewMetadataEvidence};
 }
 function prepareMechanicalSupportEvidence(neutralDoc,residualDoc,variantOutputs){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const mechanicalSupportEvidence=require('./functional-mechanical-support-evidence').buildMechanicalSupportEvidence(plan,manifest,snapshots,result.specialistInputs,variantOutputs);
  return {...result,mechanicalSupportEvidence};
 }
 function prepareSpecialistCoverage(neutralDoc,residualDoc,variantOutputs){
  const result=prepareSpecialistInputs(neutralDoc,residualDoc);
  const {buildSpecialistReports,buildSpecialistCoverage}=require('./functional-specialist-coverage');
  const reports=buildSpecialistReports(plan,manifest,snapshots,result.specialistInputs,variantOutputs);
  return {...result,reports,specialistCoverage:buildSpecialistCoverage(plan,manifest,result.specialistInputs,reports)};
 }
 function prepareSpecialistObligations(neutralDoc,residualDoc,variantOutputs){
  const result=prepareSpecialistCoverage(neutralDoc,residualDoc,variantOutputs);
  const specialistObligations=require('./functional-specialist-obligations').buildSpecialistObligations(plan,manifest,result.specialistInputs,result.reports,result.specialistCoverage);
  return {...result,specialistObligations};
 }
 function prepareReviewBundle(){
  const {proposal,decisionsTemplate}=neutral.prepareBatches();
  const {prepareNeutralReviewGuide}=require('./functional-neutral-support-disposition');
  return {schemaVersion:'dnd-upstream-functional-attribution-review-bundle.v1',neutral:{worksheet:clone(bundleWorksheet),proposal,decisionsTemplate,reviewGuide:prepareNeutralReviewGuide(bundleWorksheet,proposal)},residual:{review:clone(bundleResidualReview),decisionsTemplate:clone(templates.residual)},approval:false,complete:false,runtimeEligible:false,executable:false};
 }
 return {neutral,residual,templates:clone(templates),apply,prepareWorkQueue,prepareSpecialistInputs,prepareMainFileIndexEvidence,prepareMainMetadataEvidence,prepareBrewIndexEvidence,prepareBrewSharedDeclarationEvidence,prepareMainLookupEvidence,prepareMainNavigationEvidence,prepareBrewMetadataEvidence,prepareMechanicalSupportEvidence,prepareSpecialistCoverage,prepareSpecialistObligations,prepareReviewBundle};
}
module.exports={createAttributionDispositionSession};
