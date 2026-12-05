'use strict';
// Coordinate the existing private decision evaluators without altering
// owner scope, source approvals, attribution ownership or mechanical grants.
const {digest}=require('./integrated-review');
const {applyIdentityReferenceReview}=require('./functional-identity-reference-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const sealed=r=>{const {fingerprint,...body}=r;return digest(body)===fingerprint;};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const clone=x=>JSON.parse(JSON.stringify(x));
function createScopeDecisionMatrix(plan,manifest,identityReview,attributionSession){
 const w=identityReview.worksheet,{proposal,decisionsTemplate:neutral}=attributionSession.neutral.prepareBatches(),residual=attributionSession.templates.residual;
 const before=attributionSession.apply();
 const check=(r,schema)=>assert(r.schemaVersion===schema&&sealed(r)&&digest(r.commits)===digest(plan.commits)&&r.runtimeEligible===false&&r.complete===false&&r.executable===false,'functionalScopeMatrixBindingMismatch');
 check(w,'dnd-upstream-identity-reference-review.v1');
 check(proposal,'dnd-upstream-neutral-support-batches.v1');
 check(before,'dnd-upstream-functional-attribution-disposition.v1');
 assert(w.bindings.inputPlan===plan.fingerprint&&w.bindings.manifest===manifest.fingerprint&&before.bindings.inputPlan===plan.fingerprint&&before.bindings.manifest===manifest.fingerprint&&proposal.worksheetFingerprint===before.bindings.neutralWorksheet&&residual.reviewFingerprint===before.bindings.residualReview&&w.absenceEstablished===false,'functionalScopeMatrixBindingMismatch');
 const identity=identityReview.decisionsTemplate;
 assert(identity.worksheetFingerprint===w.fingerprint&&neutral.proposalFingerprint===proposal.fingerprint&&identity.decisions.length===w.records.length&&residual.decisions.length===before.summary.unclassified&&proposal.summary.rows===before.summary.classified,'functionalScopeMatrixAccountingMismatch');
 const identityRoutes={},identityRecords=w.records.map(r=>{
  assert(sealed(r)&&r.identityEstablished===false&&r.approval===false&&r.runtimeEligible===false,'functionalScopeMatrixBindingMismatch');
  identityRoutes[r.route]=(identityRoutes[r.route]||0)+1;
  return {selectionId:r.selectionId,recordFingerprint:r.fingerprint,route:r.route,selectedRows:r.selectedRows,occurrences:r.occurrences.length,evidence:r.evidence,allowedDispositions:r.allowedDispositions,unit:'sourceIdentity',mechanicalApproval:'notEstablished'};
 });
 const neutralRecords=proposal.batches.map(b=>({batchId:b.batchId,batchFingerprint:b.fingerprint,origin:b.origin,category:b.category,role:b.role,groups:b.members.length,rows:b.rowCount,allowedDispositions:b.allowedDispositions,unit:'physicalRows',mechanicalApproval:'notEstablished'}));
 const residualRecords=residual.decisions.map(d=>({coordinate:d.coordinate,recordFingerprint:d.recordFingerprint,allowedActions:['keepPending','inspectStructure','seekAttributionEvidence'],unit:'physicalRow',mechanicalApproval:'notEstablished'}));
 const named=new Map();
 for(const r of plan.rows){
  if(r.disposition!=='sourcePending'||r.sourceId===JSON.stringify([r.origin,null]))continue;
  const entry=named.get(r.sourceId)||{sourceId:r.sourceId,origin:r.origin,rows:0,route:'originalSourceSelectionRequired',unit:'physicalRows',mechanicalApproval:'notEstablished'};
  entry.rows++;named.set(r.sourceId,entry);
 }
 const namedSourceRecords=[...named.values()].sort((a,b)=>cmp(a.sourceId,b.sourceId));
 const summary={identitySources:identityRecords.length,identityRoutes,neutralBatches:neutralRecords.length,neutralRows:proposal.summary.rows,residualRows:residualRecords.length,namedSourceGroups:namedSourceRecords.length,namedSourceRows:namedSourceRecords.reduce((n,r)=>n+r.rows,0),attributionRows:before.summary.observedPending+before.summary.namedSourcePending,countsAdditiveAcrossIdentityAndAttribution:false};
 assert(summary.identitySources===w.summary.sources&&summary.namedSourceRows===before.summary.namedSourcePending&&summary.neutralRows+summary.residualRows+summary.namedSourceRows===summary.attributionRows&&summary.attributionRows===manifest.counts.sourcePending+manifest.counts.sharedSupportPending,'functionalScopeMatrixAccountingMismatch');
 const matrix=seal({schemaVersion:'dnd-upstream-functional-scope-decision-matrix.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,identityWorksheet:w.fingerprint,neutralProposal:proposal.fingerprint,residualReview:residual.reviewFingerprint,unapprovedAttribution:before.fingerprint},summary,identityRecords,neutralRecords,residualRecords,namedSourceRecords,scope:'privateScopeReviewCoordinationOnly',selectionChangeAuthorized:false,approval:false,complete:false,runtimeEligible:false,executable:false});
 const template={schemaVersion:'dnd-upstream-functional-scope-matrix-decisions.v1',matrixFingerprint:matrix.fingerprint,identity,neutral,residual};
 // Close over the rebuilt identity worksheet; mutable exports cannot
 // alter the input or the matrix fingerprint used for authorization.
 const identityInput={worksheet:clone(w)};
 const matrixFingerprint=matrix.fingerprint;
 const bindings=clone(matrix.bindings),totals=clone(summary);
 function apply(doc){
  assert(doc?.schemaVersion===template.schemaVersion&&doc.matrixFingerprint===matrixFingerprint&&doc.identity&&doc.neutral&&doc.residual,'functionalScopeMatrixDecisionMismatch');
  const i=applyIdentityReferenceReview(identityInput,doc.identity);
  const a=attributionSession.apply(doc.neutral,doc.residual);
  assert(i.summary.identityPending===totals.identitySources&&a.summary.observedPending+a.summary.namedSourcePending===totals.attributionRows&&a.approval===false&&a.runtimeEligible===false,'functionalScopeMatrixAccountingMismatch');
  return seal({schemaVersion:'dnd-upstream-functional-scope-matrix-disposition.v1',commits:plan.commits,bindings:{...bindings,matrix:matrixFingerprint,identityDisposition:i.fingerprint,attributionDisposition:a.fingerprint},summary:{...totals,identityRetained:i.summary.retainedUnresolved,identityPending:i.summary.identityPending,neutralDecisionRows:a.summary.neutralDecisionsRecorded,residualDecisionRows:a.summary.residualDecisionsRecorded,technicalEvidenceRows:a.summary.technicalEvidenceRetained,specialistWorkRows:a.summary.requiredSpecialistWork,attributionPendingRows:a.summary.pendingAttributionWork},identityDisposition:i,attributionDisposition:a,selectionChangeAuthorized:false,scopeAgreement:'notEstablished',approval:false,transition:{gate19A:'blocked',gate19B:'notAuthorized'},complete:false,runtimeEligible:false,executable:false});
 }
 return {prepared:{matrix,decisionsTemplate:template},apply};
}
module.exports={createScopeDecisionMatrix};
