'use strict';
// Package the already validated specialist pipeline as one private result.
// Reconcile each pending attribution row, not just aggregate totals.
// Nothing here changes ownership, selection, mechanical semantics or gates.
const {digest}=require('./integrated-review');
const assert=(ok,code='functionalAttributionExecutionBindingMismatch')=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const sealed=r=>{if(!r)return false;const {fingerprint,...body}=r;return digest(body)===fingerprint;};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const specialistRoutes=new Set(['consultation','dependencySupport','mechanicalSupport']);
function assembleAttributionExecution(plan,manifest,result){
 const {report,queue,specialistInputs:inputs,reports,specialistCoverage:coverage,specialistObligations:obligations}=result;
 for(const r of [report,queue,inputs,coverage,obligations]){
  assert(sealed(r)&&r.bindings.inputPlan===plan.fingerprint&&r.bindings.manifest===manifest.fingerprint&&digest(r.commits)===digest(plan.commits)&&r.approval===false&&r.complete===false&&r.runtimeEligible===false&&r.executable===false);
 }
 assert(report.schemaVersion==='dnd-upstream-functional-attribution-disposition.v1'&&queue.schemaVersion==='dnd-upstream-functional-attribution-work-queue.v1'&&inputs.schemaVersion==='dnd-upstream-functional-attribution-specialist-inputs.v1'&&coverage.schemaVersion==='dnd-upstream-functional-specialist-coverage.v1'&&obligations.schemaVersion==='dnd-upstream-functional-specialist-obligations.v1');
 assert(queue.bindings.attributionDisposition===report.fingerprint&&inputs.bindings.workQueue===queue.fingerprint&&inputs.bindings.attributionDisposition===report.fingerprint&&coverage.bindings.specialistInputs===inputs.fingerprint&&obligations.bindings.specialistInputs===inputs.fingerprint&&obligations.bindings.specialistCoverage===coverage.fingerprint);
 const expected=new Map(plan.rows.filter(r=>['sourcePending','sharedSupportPending'].includes(r.disposition)).map(r=>[coord(r),r])),seen=new Set(),specialist=new Map();
 assert(expected.size===manifest.counts.sourcePending+manifest.counts.sharedSupportPending);
 let retained=0,editorial=0,specialistRows=0;
 for(const item of queue.items){
  assert(sealed(item)&&item.rowCount===item.rows.length&&item.approval===false&&item.runtimeEligible===false&&item.executable===false);
  for(const row of item.rows){
   const raw=expected.get(row.coordinate);
   assert(raw&&!seen.has(row.coordinate)&&raw.valueFingerprint===row.inputFingerprint,'functionalAttributionExecutionPartitionMismatch');seen.add(row.coordinate);
   if(specialistRoutes.has(item.route)){
    assert(item.blocked===true&&item.decisionRecorded===true);
    specialist.set(row.coordinate,{item,row});specialistRows++;
   }else if(item.route==='technicalRetention'){
    assert(item.blocked===false&&item.decisionRecorded===true);retained++;
   }else{assert(item.blocked===true);editorial++;}
  }
 }
 const s=report.summary;
 assert(seen.size===expected.size&&queue.summary.rows===seen.size&&retained===s.technicalEvidenceRetained&&specialistRows===s.requiredSpecialistWork&&editorial+specialistRows===s.pendingAttributionWork&&editorial+retained+specialistRows===seen.size&&queue.summary.pending===s.pendingAttributionWork,'functionalAttributionExecutionAccountingMismatch');
 const bound=new Set();
 for(const item of inputs.items){
  assert(sealed(item)&&item.rowCount===item.records.length&&item.approval===false&&item.runtimeEligible===false&&item.executable===false);
  for(const row of item.records){
   const e=specialist.get(row.coordinate);
   assert(e&&!bound.has(row.coordinate)&&item.workId===e.item.workId&&item.workFingerprint===e.item.fingerprint&&item.route===e.item.route&&item.category===e.item.category&&row.inputFingerprint===e.row.inputFingerprint&&digest(row.value)===row.inputFingerprint,'functionalAttributionExecutionPartitionMismatch');
   bound.add(row.coordinate);
  }
 }
 assert(bound.size===specialistRows&&inputs.summary.rows===specialistRows&&inputs.summary.checksEstablished===0,'functionalAttributionExecutionAccountingMismatch');
 // Reconcile the actual eight verifier reports and obligation ledger against
 // their existing validators; a re-sealed mismatched report is not sufficient.
 const rebuilt=require('./functional-specialist-obligations').buildSpecialistObligations(plan,manifest,inputs,reports,coverage);
 assert(digest(rebuilt)===digest(obligations)&&obligations.summary.rows===specialistRows&&coverage.summary.rows===specialistRows&&coverage.summary.semanticChecksEstablished===0&&coverage.summary.runtimeChecksEstablished===0&&obligations.summary.semanticChecksEstablished===0&&obligations.summary.runtimeChecksEstablished===0&&obligations.transition.gate19A==='blocked'&&obligations.transition.gate19B==='notAuthorized','functionalAttributionExecutionAccountingMismatch');
 const summary={attributionRows:seen.size,technicalEvidenceRows:retained,editorialOrResidualRows:editorial,specialistRows,pendingAttributionRows:editorial+specialistRows,structuralReportRows:coverage.summary.structuralReportRows,verifierPendingRows:coverage.summary.verifierPendingRows,obligations:obligations.summary.obligations,structuralPendingRows:obligations.summary.structuralPendingRows,semanticChecksEstablished:0,runtimeChecksEstablished:0,countsAdditiveAcrossRowsAndObligations:false};
 return seal({schemaVersion:'dnd-upstream-functional-attribution-execution.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,attributionDisposition:report.fingerprint,workQueue:queue.fingerprint,specialistInputs:inputs.fingerprint,specialistCoverage:coverage.fingerprint,specialistObligations:obligations.fingerprint},summary,report,queue,specialistInputs:inputs,reports,specialistCoverage:coverage,specialistObligations:obligations,scope:'privateAttributionExecutionOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,transition:{gate19A:'blocked',gate19B:'notAuthorized'},complete:false,runtimeEligible:false,executable:false});
}
module.exports={assembleAttributionExecution};
