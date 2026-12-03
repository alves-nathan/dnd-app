'use strict';
// Consolidate the attribution workstream without changing selection, ledger,
// ownership, semantic closure or the initial catalog's activation blockers.
const {digest}=require('./integrated-review');
const {createNeutralDispositionSession}=require('./functional-neutral-support-disposition');
const {createResidualDispositionSession,prepareResidualDecisions}=require('./functional-residual-disposition');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
function createAttributionDispositionSession(plan,manifest,snapshots,neutralEvidence){
 const neutral=createNeutralDispositionSession(plan,manifest,snapshots,neutralEvidence);
 const residual=createResidualDispositionSession(plan,manifest,snapshots);
 const {worksheet,decisionsTemplate:neutralTemplate}=neutral.prepared;
 const {evidence,residualReview}=residual.prepared;
 const residualTemplate=prepareResidualDecisions(residualReview);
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
 const bindings={inputPlan:plan.fingerprint,manifest:manifest.fingerprint,unattributedEvidence:evidence.fingerprint,neutralWorksheet:worksheet.fingerprint,residualReview:residualReview.fingerprint};
 // Capture only verified counts and bindings. The exposed templates and
 // worksheets cannot modify the closed-over evaluators.
 const templates=JSON.parse(JSON.stringify({neutral:neutralTemplate,residual:residualTemplate}));
 const batchProposal=neutral.prepareBatches().proposal;
 function apply(neutralDoc=templates.neutral,residualDoc=templates.residual){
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
  return seal({schemaVersion:'dnd-upstream-functional-attribution-disposition.v1',commits:plan.commits,bindings:{...bindings,neutralDisposition:n.fingerprint,residualDisposition:u.fingerprint},summary,gate:{status:blockers.length?'blocked':'technicalReviewAccounted',reviewActionsRecorded,blockers},scope:'privateAttributionDispositionOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
 }
 return {neutral,residual,templates:JSON.parse(JSON.stringify(templates)),apply};
}
module.exports={createAttributionDispositionSession};
