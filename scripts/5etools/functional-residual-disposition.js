'use strict';
// Explicit review actions for the still-unclassified attribution residual.
// An action records the next review obligation, never an ownership decision.
const {digest}=require('./integrated-review');
const {buildAttributionEvidenceAndResidual}=require('./functional-unattributed-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const text=v=>typeof v==='string'&&v.trim().length>0;
const actions=['keepPending','inspectStructure','seekAttributionEvidence'];
function prepareResidualDecisions(review){
 const {fingerprint,...body}=review;
 assert(review.schemaVersion==='dnd-upstream-functional-residual-review.v1'&&digest(body)===fingerprint&&review.scope==='privateResidualReviewOnly'&&review.ownership==='notEstablished'&&review.approval===false&&review.complete===false&&review.runtimeEligible===false&&review.executable===false&&Array.isArray(review.records)&&review.summary.residual===review.records.length&&review.summary.classified+review.summary.residual===review.summary.observedPending&&review.summary.decisionsRecorded===0,'functionalResidualDecisionReviewInvalid');
 const seen=new Set(),decisions=review.records.map(r=>{
  assert(!seen.has(r.coordinate)&&r.classification==='unclassifiedAttributionEvidence'&&r.decision===null&&r.ownership==='notEstablished'&&r.approval===false&&r.runtimeEligible===false&&r.executable===false&&digest(r.allowedActions)===digest(actions)&&digest(r.value)===r.inputFingerprint,'functionalResidualDecisionRecordInvalid');
  seen.add(r.coordinate);
  return {coordinate:r.coordinate,recordFingerprint:digest(r),action:null,reviewer:'',reason:''};
 });
 return {schemaVersion:'dnd-upstream-functional-residual-decisions.v1',reviewFingerprint:fingerprint,decisions};
}
function prepareVerifiedReview(review){
 const template=prepareResidualDecisions(review);
 return {template,expected:new Map(template.decisions.map(d=>[d.coordinate,d]))};
}
function evaluateVerifiedReview(review,doc,prepared){
 const {template,expected}=prepared??prepareVerifiedReview(review);
 assert(doc?.schemaVersion===template.schemaVersion&&doc.reviewFingerprint===template.reviewFingerprint&&Array.isArray(doc.decisions),'functionalResidualDecisionsInvalid');
 const recorded=new Map();
 for(const d of doc.decisions){
  const target=expected.get(d?.coordinate);
  assert(target&&!recorded.has(d.coordinate)&&d.recordFingerprint===target.recordFingerprint,'functionalResidualDecisionBindingMismatch');
  assert(d.action===null||actions.includes(d.action)&&text(d.reviewer)&&text(d.reason),'functionalResidualActionNotAuthorized');
  recorded.set(d.coordinate,d.action===null?null:{action:d.action,reviewer:d.reviewer,reason:d.reason});
 }
 const byAction={undecided:0,keepPending:0,inspectStructure:0,seekAttributionEvidence:0};
 const records=template.decisions.map(d=>{
  const decision=recorded.get(d.coordinate)??null;
  byAction[decision?.action??'undecided']++;
  return {coordinate:d.coordinate,recordFingerprint:d.recordFingerprint,decision,classification:'unclassifiedAttributionEvidence',status:'blockedPendingEvidence',approval:false,runtimeEligible:false,executable:false};
 });
 const summary={observedPending:review.summary.observedPending,classified:review.summary.classified,residual:records.length,decisionsRecorded:records.length-byAction.undecided,blockedRows:records.length,byAction};
 assert(Object.values(byAction).reduce((a,b)=>a+b,0)===summary.residual,'functionalResidualDecisionCoverageMismatch');
 return seal({schemaVersion:'dnd-upstream-functional-residual-disposition.v1',commits:review.commits,bindings:{...review.bindings,residualReview:review.fingerprint},summary,records,scope:'privateResidualDispositionOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
// Public entry point rebuilds from pinned input and conversion ledger.
// Even a correctly re-sealed but altered supplied review is rejected.
function applyResidualDecisions(plan,manifest,snapshots,review,doc){
 const {residualReview:rebuilt}=buildAttributionEvidenceAndResidual(plan,manifest,snapshots);
 assert(digest(review)===digest(rebuilt),'functionalResidualDecisionReviewStale');
 return evaluateVerifiedReview(rebuilt,doc);
}
// Reuse a freshly verified readback for multiple decision evaluations.
// The public review is cloned, so caller mutation cannot change the evaluator.
function createResidualDispositionSession(plan,manifest,snapshots){
 const {evidence,residualReview}=buildAttributionEvidenceAndResidual(plan,manifest,snapshots);
 const clone=v=>JSON.parse(JSON.stringify(v)),review=clone(residualReview);
 // The private review never escapes. Verify its seal and per-row raw hashes
 // once, then reuse only its decision template and membership index.
 let verified;
 function verifiedReview(){
  verified??=prepareVerifiedReview(review);
  return verified;
 }
 return {prepared:{evidence,residualReview},
  prepareDecisions(){return clone(verifiedReview().template);},
  apply(doc){
  const result=evaluateVerifiedReview(review,doc,verifiedReview());
  // The result is new except for commits/binding values borrowed from the
  // review. Detach these before returning to a potentially mutable caller.
  return {...result,commits:clone(result.commits),bindings:clone(result.bindings)};
 }};
}
module.exports={prepareResidualDecisions,applyResidualDecisions,createResidualDispositionSession};
