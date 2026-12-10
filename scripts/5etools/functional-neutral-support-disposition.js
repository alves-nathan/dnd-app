'use strict';
// Explicit treatment of source-neutral support, bound to rebuilt evidence.
// Retention never proves ownership, closure, or permission to activate.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {digest}=require('./integrated-review');
const {buildNeutralSupportEvidence}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const seal=b=>({...b,fingerprint:digest(b)});
const text=v=>typeof v==='string'&&v.trim().length>0;
const roles={
 converterSampleSupport:'technicalEvidence',
 challengeRatingSupport:'mechanicalSupport',
 lootTableSupport:'mechanicalSupport',
 publicationReferenceSupport:'publicationSupport',
 tagRedirectSupport:'dependencySupport',
 spellSourceIndexSupport:'dependencySupport',
 homebrewSourceIndexSupport:'dependencySupport',
 homebrewSharedDeclarationSupport:'dependencySupport',
 homebrewTimestampIndexSupport:'technicalEvidence',
 homebrewPropertyIndexSupport:'dependencySupport',
 homebrewMetadataIndexSupport:'publicationSupport',
 homebrewSchemaDeclarationSupport:'technicalEvidence',
 homebrewNpmToolingSupport:'technicalEvidence',
 homebrewTestMetadataSupport:'technicalEvidence',
 changelogTechnicalSupport:'technicalEvidence',
 lifeTrinketSupport:'mechanicalSupport',
 creatureFeatureParameterSupport:'mechanicalSupport',
 dmScreenIndexSupport:'dependencySupport',
 mainFileIndexSupport:'dependencySupport',
 mainSubclassLookupSupport:'dependencySupport',
 mainSpellAccessLookupSupport:'dependencySupport',
 dmScreenMetadataSupport:'publicationSupport',
 mainFileMetadataSupport:'dependencySupport'
};
function prepareNeutralDisposition(plan,manifest,snapshots,evidence){
 const rebuilt=buildNeutralSupportEvidence(plan,manifest,snapshots);
 if(evidence)assert(digest(evidence)===digest(rebuilt),'functionalNeutralDispositionEvidenceMismatch');
 const groups=new Map();
 for(const r of rebuilt.records){
  assert(Object.hasOwn(roles,r.category),'functionalNeutralDispositionCategoryInvalid');
  const key=JSON.stringify([r.origin,r.path,r.blob,r.kind,r.category]),g=groups.get(key)||{origin:r.origin,path:r.path,blob:r.blob,kind:r.kind,category:r.category,role:roles[r.category],rows:[]};
  g.rows.push({coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,evidenceFingerprint:digest(r)});groups.set(key,g);
 }
 const candidates=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([key,g])=>{
  const rows=g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate)),allowedDispositions=['keepPending','requireConsultation','requireMechanicalSupport'];
  if(g.role==='technicalEvidence')allowedDispositions.push('retainTechnicalEvidence');
  if(g.role==='dependencySupport')allowedDispositions.push('requireDependencySupport');
  return {...g,rows,groupId:'neutral:'+digest(key),rowFingerprint:digest(rows),allowedDispositions};
 });
 assert(candidates.reduce((n,g)=>n+g.rows.length,0)===rebuilt.summary.preserved,'functionalNeutralDispositionDenominatorMismatch');
 const worksheet=seal({schemaVersion:'dnd-upstream-neutral-support-worksheet.v1',commits:plan.commits,inputPlan:plan.fingerprint,manifest:manifest.fingerprint,evidence:rebuilt.fingerprint,candidates,summary:{observedPending:rebuilt.summary.observedPending,preserved:rebuilt.summary.preserved,unclassified:rebuilt.summary.remainingUnclassifiedForNeutralSupport,groups:candidates.length},complete:false,runtimeEligible:false,executable:false});
 return {worksheet,decisionsTemplate:{schemaVersion:'dnd-upstream-neutral-support-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:candidates.map(g=>({groupId:g.groupId,rowFingerprint:g.rowFingerprint,disposition:null,reviewer:'',reason:''}))}};
}
// Reduce editorial repetition without changing the per-group decision
// contract. A batch binds every member and its exact row fingerprints.
function prepareNeutralBatches(worksheet){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-neutral-support-worksheet.v1'&&digest(body)===fingerprint&&worksheet.runtimeEligible===false&&worksheet.executable===false,'functionalNeutralBatchWorksheetInvalid');
 const groups=new Map(),seen=new Set();
 for(const g of worksheet.candidates){
  assert(!seen.has(g.groupId)&&Object.hasOwn(roles,g.category)&&roles[g.category]===g.role&&digest(g.rows)===g.rowFingerprint,'functionalNeutralBatchMembershipMismatch');
  seen.add(g.groupId);
  const key=JSON.stringify([g.origin,g.category,g.role]),batch=groups.get(key)||{origin:g.origin,category:g.category,role:g.role,allowedDispositions:[...g.allowedDispositions],members:[]};
  assert(digest(batch.allowedDispositions)===digest(g.allowedDispositions),'functionalNeutralBatchMembershipMismatch');
  batch.members.push({groupId:g.groupId,rowFingerprint:g.rowFingerprint,rows:g.rows.length});groups.set(key,batch);
 }
 const batches=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([key,b])=>{
  const members=b.members.sort((a,b)=>cmp(a.groupId,b.groupId)),rowCount=members.reduce((n,m)=>n+m.rows,0);
  return seal({...b,members,rowCount,batchId:'neutral-batch:'+digest(key)});
 });
 assert(batches.reduce((n,b)=>n+b.members.length,0)===worksheet.summary.groups&&batches.reduce((n,b)=>n+b.rowCount,0)===worksheet.summary.preserved,'functionalNeutralBatchCoverageMismatch');
 const proposal=seal({schemaVersion:'dnd-upstream-neutral-support-batches.v1',worksheetFingerprint:fingerprint,commits:worksheet.commits,batches,summary:{batches:batches.length,groups:worksheet.summary.groups,rows:worksheet.summary.preserved,unclassified:worksheet.summary.unclassified},approval:false,complete:false,runtimeEligible:false,executable:false});
 return {proposal,decisionsTemplate:{schemaVersion:'dnd-upstream-neutral-support-batch-decisions.v1',proposalFingerprint:proposal.fingerprint,decisions:batches.map(b=>({batchId:b.batchId,batchFingerprint:b.fingerprint,disposition:null,reviewer:'',reason:''})),individualDecisions:[]}};
}
// Review guidance is explicitly advisory, separate from the editable null
// decisions template. It cannot be consumed as a decisions document.
const roleGuidance={
 technicalEvidence:['retainTechnicalEvidence','Retain only verified technical evidence; no mechanical or ownership closure.'],
 publicationSupport:['requireConsultation','Review publication navigation and consultation support before any use.'],
 dependencySupport:['requireDependencySupport','Review dependency endpoints and semantics separately; no implied resolution.'],
 mechanicalSupport:['requireMechanicalSupport','Review the mechanical contract and consumer coverage before activation.']
};
function prepareNeutralReviewGuide(worksheet,proposal){
 const rebuilt=prepareNeutralBatches(worksheet);
 assert(digest(rebuilt.proposal)===digest(proposal),'functionalNeutralBatchProposalStale');
 const byRole={},recommendations=proposal.batches.map(b=>{
  const guidance=roleGuidance[b.role];
  assert(guidance&&b.allowedDispositions.includes(guidance[0]),'functionalNeutralDispositionNotAuthorized');
  const totals=byRole[b.role]??={batches:0,groups:0,rows:0};
  totals.batches++;totals.groups+=b.members.length;totals.rows+=b.rowCount;
  return {batchId:b.batchId,batchFingerprint:b.fingerprint,origin:b.origin,category:b.category,role:b.role,groups:b.members.length,rows:b.rowCount,suggestedDisposition:guidance[0],reviewConsideration:guidance[1]};
 });
 const summary={...proposal.summary,byRole,decisionsRecorded:0};
 return seal({schemaVersion:'dnd-upstream-neutral-support-review-guide.v1',proposalFingerprint:proposal.fingerprint,summary,recommendations,advisoryOnly:true,approval:false,complete:false,runtimeEligible:false,executable:false});
}
function composeNeutralBatchDecisions(worksheet,proposal,doc){
 const rebuilt=prepareNeutralBatches(worksheet);
 assert(digest(proposal)===digest(rebuilt.proposal),'functionalNeutralBatchProposalStale');
 const decisionsDoc=expandVerifiedBatchDecisions(worksheet,rebuilt.proposal,doc);
 // Standalone composition must still validate all individual decisions.
 applyVerifiedWorksheet(worksheet,decisionsDoc);
 return decisionsDoc;
}
// Private helper: only consume a proposal rebuilt from a verified worksheet.
function expandVerifiedBatchDecisions(worksheet,proposal,doc){
 assert(doc?.schemaVersion==='dnd-upstream-neutral-support-batch-decisions.v1'&&doc.proposalFingerprint===proposal.fingerprint&&Array.isArray(doc.decisions)&&Array.isArray(doc.individualDecisions),'functionalNeutralBatchDecisionsInvalid');
 const batches=new Map(proposal.batches.map(b=>[b.batchId,b])),seen=new Set(),groups=new Set(),decisions=[];
 for(const d of doc.decisions){
  const b=batches.get(d?.batchId);
  assert(b&&!seen.has(b.batchId)&&d.batchFingerprint===b.fingerprint,'functionalNeutralBatchDecisionBindingMismatch');seen.add(b.batchId);
  if(d.disposition===null)continue;
  assert(b.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason),'functionalNeutralDispositionNotAuthorized');
  for(const m of b.members){
   assert(!groups.has(m.groupId),'functionalNeutralBatchDecisionBindingMismatch');groups.add(m.groupId);
   decisions.push({groupId:m.groupId,rowFingerprint:m.rowFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason});
  }
 }
 for(const d of doc.individualDecisions){
  assert(d&&typeof d.groupId==='string'&&!groups.has(d.groupId),'functionalNeutralBatchDecisionBindingMismatch');groups.add(d.groupId);decisions.push(d);
 }
 return {schemaVersion:'dnd-upstream-neutral-support-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:decisions.sort((a,b)=>cmp(a.groupId,b.groupId))};
}
function applyNeutralDisposition(plan,manifest,snapshots,worksheet,doc){
 const rebuilt=prepareNeutralDisposition(plan,manifest,snapshots);
 assert(digest(rebuilt.worksheet)===digest(worksheet),'functionalNeutralDispositionWorksheetStale');
 return applyVerifiedWorksheet(rebuilt.worksheet,doc);
}
// A session owns a freshly rebuilt, private worksheet. Decisions are purely
// evaluated against that immutable snapshot; nothing is persisted/authorized.
// Standalone apply still rebuilds from snapshots at its own trust boundary.
function createNeutralDispositionSession(plan,manifest,snapshots,evidence){
 const prepared=prepareNeutralDisposition(plan,manifest,snapshots,evidence);
 const clone=v=>JSON.parse(JSON.stringify(v));
 // prepareNeutralDisposition constructs fresh candidates, rows, summary and
 // template from the validated evidence. Only commits borrow caller data.
 // Keep those fresh objects private rather than cloning the entire worksheet
 // twice; the exported prepared object remains a full detached copy.
 const worksheet=prepared.worksheet;
 worksheet.commits=clone(worksheet.commits);
 const byId=new Map(worksheet.candidates.map(g=>[g.groupId,g]));
 function evaluate(doc){
  const report=applyVerifiedWorksheet(worksheet,doc,byId);
  // Groups, decisions and summary are newly allocated for every evaluation.
  // Only commits are shared with the private worksheet.
  return {...report,commits:clone(report.commits)};
 }
 // Lazily rebuild and verify membership once per private worksheet. Nothing
 // from this cache escapes without cloning; callers' proposals are still
 // compared in full, and every decision is independently evaluated.
 let cached;
 function batches(){
  if(!cached){
   const result=prepareNeutralBatches(worksheet);
   cached={result,proposalDigest:digest(result.proposal)};
  }
  return cached;
 }
 return {prepared:clone(prepared),apply:evaluate,
  prepareBatches(){return clone(batches().result);},
  applyBatches(proposal,doc){
   const {result,proposalDigest}=batches();
   assert(digest(proposal)===proposalDigest,'functionalNeutralBatchProposalStale');
   return evaluate(expandVerifiedBatchDecisions(worksheet,result.proposal,doc));
  }};
}
function applyVerifiedWorksheet(worksheet,doc,verifiedIndex){
 assert(doc?.schemaVersion==='dnd-upstream-neutral-support-decisions.v1'&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions),'functionalNeutralDispositionDecisionsInvalid');
 const byId=verifiedIndex??new Map(worksheet.candidates.map(g=>[g.groupId,g])),decisions=new Map();
 for(const d of doc.decisions){
  const g=byId.get(d?.groupId);
  assert(g&&!decisions.has(d.groupId)&&d.rowFingerprint===g.rowFingerprint,'functionalNeutralDispositionDecisionBindingMismatch');
  assert(d.disposition===null||g.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason),'functionalNeutralDispositionNotAuthorized');
  decisions.set(d.groupId,d.disposition===null?null:{groupId:d.groupId,rowFingerprint:d.rowFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason});
 }
 let undecidedRows=0,technicalEvidenceRows=0,requiredWorkRows=0;
 const byDisposition={},groups=worksheet.candidates.map(g=>{
  const decision=decisions.get(g.groupId)??null,disposition=decision?.disposition??'undecided',n=g.rows.length;
  byDisposition[disposition]=(byDisposition[disposition]||0)+n;
  if(disposition==='undecided'||disposition==='keepPending')undecidedRows+=n;
  else if(disposition==='retainTechnicalEvidence')technicalEvidenceRows+=n;
  else requiredWorkRows+=n;
  return {groupId:g.groupId,rowFingerprint:g.rowFingerprint,rows:n,decision};
 });
 const summary={...worksheet.summary,undecidedRows,technicalEvidenceRows,requiredWorkRows,byDisposition};
 assert(summary.preserved===undecidedRows+technicalEvidenceRows+requiredWorkRows&&summary.observedPending===summary.preserved+summary.unclassified,'functionalNeutralDispositionAccountingMismatch');
 return seal({schemaVersion:'dnd-upstream-neutral-support-disposition.v1',commits:worksheet.commits,inputPlan:worksheet.inputPlan,manifest:worksheet.manifest,evidence:worksheet.evidence,worksheet:worksheet.fingerprint,summary,groups,ownership:'notEstablished',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
function run(args){
 const [mode,mainDir,brewDir,draftPath,selectionPath,dir,...rest]=args;
 assert(['prepare','prepare-batches','prepare-residual','prepare-residual-decisions','prepare-attribution'].includes(mode)&&rest.length===1||['apply','apply-batches','apply-residual','assess-attribution','plan-attribution-work','prepare-specialist-inputs','verify-main-file-index','verify-main-metadata','verify-brew-index','verify-brew-shared-declarations','verify-main-lookups','verify-main-navigation','verify-brew-metadata','verify-specialist-coverage','prepare-specialist-obligations','execute-attribution','prepare-linked-loot-review'].includes(mode)&&rest.length===3||['apply-linked-loot-review','prepare-mechanical-contract-review'].includes(mode)&&rest.length===4||mode==='apply-mechanical-contract-review'&&rest.length===5,'functionalNeutralDispositionUsageInvalid');
 const root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const {openSnapshot,buildInventory}=require('./inventory'),{verifyPinnedInputs}=require('./functional-corpus'),{buildFunctionalInputPlan}=require('./functional-input-plan'),{verifyReviewDirectory}=require('./functional-review-readback'),{privateOutput}=require('./functional-homebrew-review-workflow');
 const main=openSnapshot(mainDir,lock.main.commit,{batchJson:true}),brew=openSnapshot(brewDir,lock.homebrew.commit,{batchJson:true});verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalNeutralDispositionApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const plan=buildFunctionalInputPlan(main,brew,buildInventory(main,brew,lock.asOf),draft,doc.selection??doc),{manifest,variantOutputs}=verifyReviewDirectory(dir,plan,{includeVariantOutputs:['verify-main-lookups','verify-specialist-coverage','prepare-specialist-obligations','execute-attribution','prepare-linked-loot-review','apply-linked-loot-review','prepare-mechanical-contract-review','apply-mechanical-contract-review'].includes(mode)}),snapshots={main,homebrew:brew};
 if(mode==='prepare-attribution'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots),bundle=session.prepareReviewBundle();
  privateOutput(rest[0],root,bundle);console.log(JSON.stringify({neutral:bundle.neutral.proposal.summary,residual:bundle.residual.review.summary}));
 }else if(['prepare-linked-loot-review','apply-linked-loot-review'].includes(mode)){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const {mechanicalSupportEvidence}=session.prepareMechanicalSupportEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]),variantOutputs);
  const {prepareLinkedLootReview,applyLinkedLootReview}=require('./functional-linked-loot-review');
  if(mode==='prepare-linked-loot-review'){
   const prepared=prepareLinkedLootReview(plan,manifest,mechanicalSupportEvidence);
   privateOutput(rest[2],root,prepared);console.log(JSON.stringify(prepared.worksheet.summary));
  }else{
   const disposition=applyLinkedLootReview(plan,manifest,mechanicalSupportEvidence,read(rest[2]));
   privateOutput(rest[3],root,disposition);console.log(JSON.stringify(disposition.summary));
  }
 }else if(['prepare-mechanical-contract-review','apply-mechanical-contract-review'].includes(mode)){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareSpecialistObligations(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]),variantOutputs);
  const review=require('./functional-mechanical-contract-review').createMechanicalContractReviewSession(plan,manifest,result.specialistInputs,result.reports.mechanicalSupportEvidence,result.specialistObligations,rest[2]==='-'?undefined:read(rest[2]));
  if(mode==='prepare-mechanical-contract-review'){
   privateOutput(rest[3],root,review.prepared);console.log(JSON.stringify(review.prepared.worksheet.summary));
  }else{
   const applied=review.apply(read(rest[3]));
   privateOutput(rest[4],root,applied);console.log(JSON.stringify(applied.summary));
  }
 }else if(mode==='execute-attribution'){
  assert(rest[0]!=='-'&&rest[1]!=='-','functionalAttributionExecutionDecisionsRequired');
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareSpecialistObligations(read(rest[0]),read(rest[1]),variantOutputs);
  const execution=require('./functional-attribution-execution').assembleAttributionExecution(plan,manifest,result);
  privateOutput(rest[2],root,execution);console.log(JSON.stringify({summary:execution.summary,transition:execution.transition,executable:false}));
 }else if(mode==='prepare-specialist-obligations'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareSpecialistObligations(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]),variantOutputs);
  privateOutput(rest[2],root,result.specialistObligations);console.log(JSON.stringify(result.specialistObligations.summary));
 }else if(mode==='verify-specialist-coverage'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareSpecialistCoverage(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]),variantOutputs);
  privateOutput(rest[2],root,result.specialistCoverage);console.log(JSON.stringify(result.specialistCoverage.summary));
 }else if(mode==='verify-brew-metadata'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareBrewMetadataEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result.brewMetadataEvidence);console.log(JSON.stringify(result.brewMetadataEvidence.summary));
 }else if(mode==='verify-main-navigation'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareMainNavigationEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result.mainNavigationEvidence);console.log(JSON.stringify(result.mainNavigationEvidence.summary));
 }else if(mode==='verify-main-lookups'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareMainLookupEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]),variantOutputs);
  privateOutput(rest[2],root,result.mainLookupEvidence);console.log(JSON.stringify(result.mainLookupEvidence.summary));
 }else if(mode==='verify-brew-shared-declarations'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareBrewSharedDeclarationEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result.brewSharedDeclarationEvidence);console.log(JSON.stringify(result.brewSharedDeclarationEvidence.summary));
 }else if(mode==='verify-brew-index'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareBrewIndexEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result.brewIndexEvidence);console.log(JSON.stringify(result.brewIndexEvidence.summary));
 }else if(mode==='verify-main-metadata'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareMainMetadataEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result.mainMetadataEvidence);console.log(JSON.stringify(result.mainMetadataEvidence.summary));
 }else if(mode==='verify-main-file-index'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareMainFileIndexEvidence(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result.mainFileIndexEvidence);console.log(JSON.stringify(result.mainFileIndexEvidence.summary));
 }else if(mode==='prepare-specialist-inputs'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareSpecialistInputs(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result);console.log(JSON.stringify({summary:result.specialistInputs.summary,gate:result.report.gate}));
 }else if(mode==='plan-attribution-work'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const result=session.prepareWorkQueue(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,result);console.log(JSON.stringify({summary:result.queue.summary,gate:result.report.gate}));
 }else if(mode==='assess-attribution'){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,manifest,snapshots);
  const report=session.apply(rest[0]==='-'?undefined:read(rest[0]),rest[1]==='-'?undefined:read(rest[1]));
  privateOutput(rest[2],root,report);console.log(JSON.stringify({summary:report.summary,gate:report.gate}));
 }else if(mode==='prepare-residual-decisions'){
  const {residualReview}=require('./functional-unattributed-evidence').buildAttributionEvidenceAndResidual(plan,manifest,snapshots);
  const {prepareResidualDecisions}=require('./functional-residual-disposition');
  privateOutput(rest[0],root,{residualReview,decisionsTemplate:prepareResidualDecisions(residualReview)});console.log(JSON.stringify(residualReview.summary));
 }else if(mode==='apply-residual'){
  const w=read(rest[0]),r=require('./functional-residual-disposition').applyResidualDecisions(plan,manifest,snapshots,w.residualReview??w,read(rest[1]));
  privateOutput(rest[2],root,r);console.log(JSON.stringify(r.summary));
 }else if(mode==='prepare-residual'){
  const {residualReview}=require('./functional-unattributed-evidence').buildAttributionEvidenceAndResidual(plan,manifest,snapshots);
  privateOutput(rest[0],root,residualReview);console.log(JSON.stringify(residualReview.summary));
 }else if(mode==='prepare'){
  const r=prepareNeutralDisposition(plan,manifest,snapshots);privateOutput(rest[0],root,r);console.log(JSON.stringify(r.worksheet.summary));
 }else if(mode==='prepare-batches'){
  const session=createNeutralDispositionSession(plan,manifest,snapshots),batches=session.prepareBatches();
  privateOutput(rest[0],root,{...session.prepared,...batches,individualDecisionsTemplate:session.prepared.decisionsTemplate,decisionsTemplate:batches.decisionsTemplate,reviewGuide:prepareNeutralReviewGuide(session.prepared.worksheet,batches.proposal)});
  console.log(JSON.stringify(batches.proposal.summary));
 }else if(mode==='apply-batches'){
  const session=createNeutralDispositionSession(plan,manifest,snapshots),w=read(rest[0]),r=session.applyBatches(w.proposal??w,read(rest[1]));
  privateOutput(rest[2],root,r);console.log(JSON.stringify(r.summary));
 }else{
  const w=read(rest[0]),r=applyNeutralDisposition(plan,manifest,snapshots,w.worksheet??w,read(rest[1]));privateOutput(rest[2],root,r);console.log(JSON.stringify(r.summary));
 }
}
module.exports={prepareNeutralDisposition,applyNeutralDisposition,createNeutralDispositionSession,prepareNeutralBatches,composeNeutralBatchDecisions,prepareNeutralReviewGuide};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalNeutralDispositionFailed');process.exitCode=1;}}
