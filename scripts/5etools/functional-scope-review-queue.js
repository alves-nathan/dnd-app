'use strict';
// Review queue over the complete input denominator, not a source approval.
// Distinguish unattributed observations from named source decisions.
const {digest}=require('./integrated-review');
const {buildCoverage}=require('./functional-coverage-report');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const routes={sourcePending:'sourceDecision',sharedSupportPending:'supportAttribution',partialReview:'mechanicalSemantics',conversionPending:'canonicalConversion',homebrewPending:'homebrewReview',auxiliaryPending:'auxiliaryDisposition',validationBlocked:'stagingValidation',mechanicalReferencePending:'mechanicalReferenceImplementation'};
const statusKeys=['excluded','sourcePending','sharedSupportPending','convertedReview','partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','consultationReview','definitionSupportReview','mechanicalReferencePending'];
const blank=()=>({observed:0,selected:0,excluded:0,pending:0,byStatus:{},byAction:{}});
const bump=(o,k,n)=>{if(n)o[k]=(o[k]||0)+n;};
function buildScopeReviewQueue(plan,manifest){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&digest(pb)===pf&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.scope==='privateReviewPacksOnly'&&manifest.runtimeEligible===false&&manifest.complete===false&&manifest.executable===false&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits),'functionalScopeQueueBindingMismatch');
 const coverage=buildCoverage(plan,manifest.ledger,manifest.counts);
 assert(digest(coverage)===digest(manifest.coverage),'functionalScopeQueueCoverageMismatch');
 const totals=blank(),byOrigin={main:blank(),homebrew:blank()},byFamily=Object.create(null),sources=[];
 function accumulate(t,c,unknown){
  t.observed+=c.observed;t.selected+=c.selected;
  for(const status of statusKeys){
   const n=c.byStatus[status]||0;
   bump(t.byStatus,status,n);
   if(status==='excluded')t.excluded+=n;
   if(Object.hasOwn(routes,status)){
    const action=status==='sourcePending'&&unknown?'identifySource':routes[status];
    t.pending+=n;bump(t.byAction,action,n);
   }
  }
 }
 for(const s of coverage.bySource){
  const id=JSON.parse(s.sourceId);
  assert(Array.isArray(id)&&id.length===2&&id[0]===s.origin&&Object.hasOwn(byOrigin,s.origin)&&(id[1]===null||typeof id[1]==='string'&&id[1].length>0),'functionalScopeQueueSourceInvalid');
  const unknown=id[1]===null,t=blank(),families=[];
  accumulate(t,s.totals,unknown);accumulate(totals,s.totals,unknown);accumulate(byOrigin[s.origin],s.totals,unknown);
  for(const [family,c] of Object.entries(s.byFamily).sort(([a],[b])=>cmp(a,b))){
   const f=blank();accumulate(f,c,unknown);accumulate(byFamily[family]??=blank(),c,unknown);
   families.push({family,...f});
  }
  assert(families.reduce((n,f)=>n+f.observed,0)===t.observed&&families.reduce((n,f)=>n+f.pending,0)===t.pending,'functionalScopeQueueFamilyMismatch');
  sources.push({sourceId:s.sourceId,origin:s.origin,attribution:unknown?'unattributed':'named',...t,families});
 }
 for(const status of statusKeys)assert((totals.byStatus[status]||0)===manifest.counts[status],'functionalScopeQueueStatusMismatch');
 assert(totals.observed===coverage.observed&&totals.selected===coverage.selected&&Object.values(totals.byStatus).reduce((a,b)=>a+b,0)===totals.observed,'functionalScopeQueueDenominatorMismatch');
 const summary={...totals,sourceGroups:sources.length,namedSourcesPending:sources.filter(s=>s.attribution==='named'&&s.byAction.sourceDecision>0).length,byOrigin,byFamily};
 const body={schemaVersion:'dnd-upstream-functional-scope-review-queue.v1',commits:plan.commits,inputPlan:pf,manifest:mf,summary,sources,scope:'privateDecisionAndWorkInventory',scopeAgreement:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildScopeReviewQueue};
