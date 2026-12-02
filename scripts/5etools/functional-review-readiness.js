'use strict';
// Separate source decisions, physical bindings, representation and runtime.
const {digest}=require('./integrated-review');
const {selectFunctionalCorpus}=require('./functional-corpus');
const {prepareReview}=require('./functional-homebrew-review-workflow');
const {buildHomebrewReviewBindings,reviewForRow}=require('./functional-homebrew-review');
const {buildHomebrewReviewQueue}=require('./functional-homebrew-review-queue');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const sealed=x=>{const {fingerprint,...body}=x;return digest(body)===fingerprint;};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const blank=()=>({sources:0,approvedSources:0,awaitingReviewSources:0,identityPendingSources:0,selectedRows:0,boundRows:0,canonicalRows:0,canonicalItems:0,referenceRows:0,fallbackRows:0,outputlessRows:0,approvedOutputlessRows:0,unboundRows:0,byStatus:{}});
function buildReviewReadiness(snapshot,inventory,draft,selection,plan,manifest,contract){
 const {worksheet}=prepareReview(snapshot,inventory,draft,selection),scope=selectFunctionalCorpus(draft,selection);
 const bindings=buildHomebrewReviewBindings(snapshot,inventory,draft.commits,new Map(scope.sources.map(s=>[s.id,s.decision?.disposition??null])),selection.homebrewReviewDecisions??[]);
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&contract.schemaVersion==='dnd-upstream-initial-catalog-contract.v1'&&sealed(plan)&&sealed(manifest)&&sealed(contract)&&digest(plan.commits)===digest(draft.commits)&&digest(manifest.commits)===digest(draft.commits)&&digest(contract.commits)===digest(draft.commits)&&plan.bindings.corpus===draft.fingerprint&&plan.bindings.scope===scope.fingerprint&&manifest.bindings.inputPlan===plan.fingerprint&&contract.bindings.inputPlan===plan.fingerprint&&contract.bindings.conversionManifest===manifest.fingerprint&&contract.readiness.status==='blocked'&&contract.runtimeEligible===false&&manifest.runtimeEligible===false,'functionalReviewReadinessBindingMismatch');
 assert(contract.inventory.observed===plan.rows.length&&contract.inventory.selected===manifest.counts.selected&&contract.inventory.canonicalItems===manifest.counts.exportedItems&&contract.inventory.referenceRecords===manifest.counts.referenceRecords,'functionalReviewReadinessInventoryMismatch');
 const queue=buildHomebrewReviewQueue(draft,worksheet),candidates=new Map(worksheet.candidates.map(c=>[c.selectionId,c])),sourceRows=new Map(),byRoute={},totals=blank();
 for(const g of queue.groups)for(const m of g.members){
  const c=candidates.get(m.selectionId),b=bindings.get(m.selectionId);
  assert(c&&!sourceRows.has(m.selectionId)&&(!b||c.status==='reviewRequired'),'functionalReviewReadinessSourceMismatch');
  const state=b?'approved':c.status==='identityPending'?'identityPending':'awaitingReview';
  const record={selectionId:m.selectionId,sourceId:m.sourceId,route:g.route,groupId:g.groupId,editionCandidate:g.editionCandidate,state,...(b?{decisionFingerprint:b.decisionFingerprint,rulesEra:b.rulesEra}:{}),...(c.status==='identityPending'?{reasons:c.reasons}:{}),rows:blank()};
  sourceRows.set(m.selectionId,record);
  for(const t of [totals,byRoute[g.route]??=blank()]){
   t.sources++;t[state==='approved'?'approvedSources':state==='identityPending'?'identityPendingSources':'awaitingReviewSources']++;
  }
 }
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),seen=new Set();
 assert(ledger.size===manifest.ledger.length&&ledger.size===plan.rows.length,'functionalReviewReadinessLedgerMismatch');
 let selectedBrew=0;
 for(const r of plan.rows){
  const k=coord(r),l=ledger.get(k);
  assert(l&&!seen.has(k)&&l.sourceId===r.sourceId&&l.inputFingerprint===r.valueFingerprint&&Array.isArray(l.outputs)&&!(l.outputs.length&&l.referenceOutput),'functionalReviewReadinessLedgerMismatch');seen.add(k);
  if(r.origin!=='homebrew'||r.disposition!=='included')continue;
  selectedBrew++;
  const source=sourceRows.get(r.sourceId),expected=reviewForRow(r,bindings);
  assert(source&&digest(expected)===digest(r.homebrewReview??null),'functionalReviewReadinessReviewBindingMismatch');
  assert(expected||(!l.outputs.length&&!l.referenceOutput),'functionalReviewReadinessUnboundOutput');
  for(const t of [totals,byRoute[source.route],source.rows]){
   t.selectedRows++;if(expected)t.boundRows++;else t.unboundRows++;
   bump(t.byStatus,l.status);
   if(l.outputs.length){t.canonicalRows++;t.canonicalItems+=l.outputs.length;}
   else if(l.referenceOutput){t.referenceRows++;if(l.status==='homebrewPending'&&l.referenceOutput.usage==='mechanicalReferencePending')t.fallbackRows++;}
   else{t.outputlessRows++;if(expected)t.approvedOutputlessRows++;}
  }
 }
 for(const t of [totals,...Object.values(byRoute),...[...sourceRows.values()].map(s=>s.rows)])assert(t.selectedRows===t.boundRows+t.unboundRows&&t.selectedRows===t.canonicalRows+t.referenceRows+t.outputlessRows&&t.fallbackRows<=t.referenceRows&&t.approvedOutputlessRows<=t.outputlessRows,'functionalReviewReadinessAccountingMismatch');
 assert(totals.selectedRows===selectedBrew&&totals.sources===worksheet.counts.selected&&totals.approvedSources===bindings.size&&totals.identityPendingSources===worksheet.counts.identityPending&&totals.approvedSources+totals.awaitingReviewSources+totals.identityPendingSources===totals.sources,'functionalReviewReadinessAccountingMismatch');
 const syntheticDecisions=(selection.homebrewReviewDecisions??[]).filter(d=>d.reviewer==='disposable-ci-fixture').length;
 const summary={homebrew:totals,byRoute,syntheticDecisions,decisionScope:'localReviewOnly',catalog:{observed:contract.inventory.observed,selected:contract.inventory.selected,consultation:contract.inventory.consultation,observedEvidence:contract.inventory.observedEvidence,readiness:contract.readiness},transition:{gate19A:'blocked',gate19B:'notAuthorized',mechanicalParity:'notEstablished',reason:'reviewEvidenceIsNotFunctionalCompletion'},complete:false,runtimeEligible:false,executable:false};
 const body={schemaVersion:'dnd-upstream-functional-review-readiness.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,scope:scope.fingerprint,queue:queue.fingerprint,inputPlan:plan.fingerprint,manifest:manifest.fingerprint,initialCatalog:contract.fingerprint,decisions:digest([...(selection.homebrewReviewDecisions??[])].sort((a,b)=>cmp(a.sourceId,b.sourceId)))},sources:[...sourceRows.values()].sort((a,b)=>cmp(a.selectionId,b.selectionId)),summary,scope:'privateReviewReadinessOnly',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function publicReviewReadinessSummary(report){return {...report.summary,fingerprint:report.fingerprint};}
module.exports={buildReviewReadiness,publicReviewReadinessSummary};
