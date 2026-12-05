'use strict';
// Consolidate reconstructed private reports, not editorial decisions.
// Different units and overlapping queues must never be added.
const {digest}=require('./integrated-review');
const assert=(ok,code='functionalClosurePlanBindingMismatch')=>{if(!ok)throw Error(code);};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const routes={sourcePending:'scopeAttribution',sharedSupportPending:'scopeAttribution',homebrewPending:'sourceReview',auxiliaryPending:'auxiliaryDisposition',conversionPending:'conversionRepair',validationBlocked:'validationRepair',partialReview:'ruleContract',mechanicalReferencePending:'referenceContract'};
const order=[...new Set(Object.values(routes))];
function buildClosurePlan(plan,manifest,{contract,readiness,scopeQueue,attribution,obligations}){
 const check=(r,schema,input,conversion)=>{
  const {fingerprint,...body}=r;
  assert(r.schemaVersion===schema&&digest(body)===fingerprint&&digest(r.commits)===digest(plan.commits)&&input===plan.fingerprint&&conversion===manifest.fingerprint&&r.complete===false&&r.runtimeEligible===false&&r.executable===false);
 };
 check(contract,'dnd-upstream-initial-catalog-contract.v1',contract.bindings.inputPlan,contract.bindings.conversionManifest);
 check(readiness,'dnd-upstream-functional-review-readiness.v1',readiness.bindings.inputPlan,readiness.bindings.manifest);
 check(scopeQueue,'dnd-upstream-functional-scope-review-queue.v1',scopeQueue.inputPlan,scopeQueue.manifest);
 check(attribution,'dnd-upstream-functional-attribution-disposition.v1',attribution.bindings.inputPlan,attribution.bindings.manifest);
 check(obligations,'dnd-upstream-functional-specialist-obligations.v1',obligations.bindings.inputPlan,obligations.bindings.manifest);
 assert(readiness.bindings.initialCatalog===contract.fingerprint&&contract.readiness.status==='blocked'&&attribution.approval===false&&obligations.approval===false&&obligations.transition.gate19A==='blocked'&&obligations.transition.gate19B==='notAuthorized');
 const c=manifest.counts,q=scopeQueue.summary,a=attribution.summary,h=readiness.summary.homebrew,o=obligations.summary,consultation=contract.inventory.consultation;
 const accounting='functionalClosurePlanAccountingMismatch';
 assert(q.observed===plan.rows.length&&q.selected===c.selected&&contract.inventory.observed===q.observed&&contract.inventory.selected===q.selected&&consultation.selectedRows===q.selected,accounting);
 const groups=new Map();
 for(const s of scopeQueue.sources){
  assert(['main','homebrew'].includes(s.origin),accounting);
  for(const f of s.families)for(const status of Object.keys(routes)){
   const n=f.byStatus[status]||0;
   assert(count(n),accounting);
   if(!n)continue;
   const key=JSON.stringify([s.origin,f.family,status]);
   const p=groups.get(key)||{lane:routes[status],origin:s.origin,family:f.family,status,rows:0,unit:'physicalRows',owner:'19A',state:'pending'};
   p.rows+=n;groups.set(key,p);
  }
 }
 const packages=[...groups.values()].sort((a,b)=>order.indexOf(a.lane)-order.indexOf(b.lane)||cmp(a.origin,b.origin)||cmp(a.family,b.family)||cmp(a.status,b.status));
 const byStatus={},byLane={};
 for(const p of packages){byStatus[p.status]=(byStatus[p.status]||0)+p.rows;byLane[p.lane]=(byLane[p.lane]||0)+p.rows;}
 for(const status of Object.keys(routes))assert(count(c[status])&&(byStatus[status]||0)===c[status]&&(q.byStatus[status]||0)===c[status],accounting);
 assert(sum(Object.values(byStatus))===q.pending&&a.observedPending+a.namedSourcePending===c.sourcePending+c.sharedSupportPending&&a.pendingAttributionWork<=a.observedPending+a.namedSourcePending,accounting);
 const synthetic=readiness.summary.syntheticDecisions;
 assert([h.sources,h.approvedSources,h.awaitingReviewSources,h.identityPendingSources,synthetic,h.outputlessRows,consultation.verifiedPendingConsultationRows,o.linkedLootEdges,o.linkedLootPending,o.linkedLootPrefixWitnesses,o.rows,o.obligations].every(count)&&h.sources===h.approvedSources+h.awaitingReviewSources+h.identityPendingSources&&synthetic<=h.approvedSources&&h.outputlessRows<=consultation.pendingOutputlessRows&&consultation.verifiedPendingConsultationRows<=consultation.pendingOutputlessRows&&o.linkedLootPrefixWitnesses<=o.linkedLootPending&&o.linkedLootPending<=o.linkedLootEdges,accounting);
 const owners={};let tasks=0;
 for(const r of obligations.records)for(const t of r.obligations){
  assert(t.status==='pending'&&['19A','19B','19C','19D','19C/19D'].includes(t.owner),accounting);
  owners[t.owner]=(owners[t.owner]||0)+1;tasks++;
 }
 assert(obligations.records.length===o.rows&&new Set(obligations.records.map(r=>r.coordinate)).size===o.rows&&tasks===o.obligations&&Object.keys(owners).length===Object.keys(o.byOwner).length&&Object.entries(owners).every(([k,n])=>o.byOwner[k]===n),accounting);
 const stages=[
  {id:'scopeAndReview',owner:'19A',requires:[],acceptance:['explicitSourceAndAttributionDispositions','reviewIdentityPending','approvedScopeRebuilt']},
  {id:'contractsAndConversion',owner:'19A',requires:['scopeAndReview'],acceptance:['mandatoryEndpointSemantics','typedRuleAndReferenceContracts','auxiliaryDisposition','lootAliasDecision','stagingValid']},
  {id:'privateCandidate',owner:'19A',requires:['contractsAndConversion'],acceptance:['legacyIdentityPreservation','mandatoryDependencyClosure','reproduciblePrivateCatalog','fullThemeAudit']},
  {id:'bootstrap',owner:'19B',requires:['privateCandidate'],acceptance:['offlineInitialCatalog','idempotentPersistence']},
  {id:'consumers',owner:'19C/19D',requires:['bootstrap'],acceptance:['independentMechanicalOracles','relationshipConsumers']},
  {id:'lifecycle',owner:'19E/19F',requires:['consumers'],acceptance:['upgradeRestartRecovery','identityAndLocalChangesPreserved']}
 ].map(s=>({...s,status:'pending'}));
 const summary={physicalRows:{observed:q.observed,selected:q.selected,pending:q.pending,byStatus,byLane},sourceDecisions:{total:h.sources,bound:h.approvedSources,syntheticBindings:synthetic,nonFixtureBindings:h.approvedSources-synthetic,awaitingReview:h.awaitingReviewSources,identityPending:h.identityPendingSources},attribution:{observed:a.observedPending+a.namedSourcePending,pending:a.pendingAttributionWork},consultation:{verifiedOutputlessRows:consultation.verifiedPendingConsultationRows,runtimeEstablished:false},specialist:{rows:o.rows,tasksByOwner:owners,structuralPendingRows:o.structuralPendingRows,linkedLootEdges:o.linkedLootEdges,linkedLootPending:o.linkedLootPending,linkedLootPrefixWitnesses:o.linkedLootPrefixWitnesses,linkedLootWithoutPrefixWitness:o.linkedLootPending-o.linkedLootPrefixWitnesses,aliasEstablished:false},catalogBlockers:contract.readiness.blockers,independentGates:contract.readiness.gates,countsAdditiveAcrossSections:false,approvalEstablished:false};
 const body={schemaVersion:'dnd-upstream-functional-closure-plan.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,contract:contract.fingerprint,readiness:readiness.fingerprint,scopeQueue:scopeQueue.fingerprint,attribution:attribution.fingerprint,obligations:obligations.fingerprint},packages,stages,summary,scope:'privateClosurePlanningOnly',transition:{gate19A:'blocked',gate19B:'notAuthorized'},complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function publicClosurePlanSummary(plan){return {...plan.summary,fingerprint:plan.fingerprint,transition:plan.transition};}
module.exports={buildClosurePlan,publicClosurePlanSummary};
