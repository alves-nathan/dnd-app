'use strict';
// Consolidated private contract review, not a production consumer or rule activation.
// The underlying specialist obligations remain pending even when a reviewer accepts
// a bounded consultation contract. Never promote synthetic rehearsal evidence.
const {digest}=require('./integrated-review');
const {createMechanicalTableSession}=require('./functional-mechanical-table-context');
const {createCreatureFeatureSession}=require('./functional-creature-feature-context');
const {createCreatureCrEstimateSession}=require('./functional-creature-cr-estimate');
const {createLinkedLootSession}=require('./functional-linked-loot-context');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const text=v=>typeof v==='string'&&v.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const contracts={
 challengeRatingRow:{category:'challengeRatingSupport',contract:'legacyCrEstimate',eras:['2014']},
 creatureFeatureParameter:{category:'creatureFeatureParameterSupport',contract:'legacyCreatureFeatureComposition',eras:['2014']},
 indexedTrinket:{category:'lifeTrinketSupport',contract:'explicitIndexedReadback',eras:['2014','2024']},
 rollInterval:{category:'lootTableSupport',contract:'explicitIntervalReadback',eras:['2014','2024']},
 linkedLootDeclaration:{category:'lootTableSupport',contract:'scopedDeclaredRelationship',eras:['2014','2024']}
};
function createMechanicalContractReviewSession(plan,manifest,inputs,evidence,obligations,lootDecisions){
 const valid=(r,schema)=>{const {fingerprint,...body}=r;return r.schemaVersion===schema&&digest(body)===fingerprint&&digest(r.commits)===digest(plan.commits)&&r.bindings.inputPlan===plan.fingerprint&&r.bindings.manifest===manifest.fingerprint&&r.approval===false&&r.complete===false&&r.runtimeEligible===false&&r.executable===false;};
 assert(valid(inputs,'dnd-upstream-functional-attribution-specialist-inputs.v1')&&valid(evidence,'dnd-upstream-functional-mechanical-support-evidence.v1')&&valid(obligations,'dnd-upstream-functional-specialist-obligations.v1')&&evidence.bindings.specialistInputs===inputs.fingerprint&&obligations.bindings.specialistInputs===inputs.fingerprint&&obligations.transition.gate19A==='blocked'&&obligations.transition.gate19B==='notAuthorized','functionalMechanicalContractBindingMismatch');
 const table=createMechanicalTableSession(inputs,evidence),feature=createCreatureFeatureSession(inputs,evidence),estimate=createCreatureCrEstimateSession(inputs,evidence),loot=createLinkedLootSession(plan,manifest,evidence,lootDecisions);
 const tables=new Map(table.prepared.tables.map(t=>[t.shape,t]));
 const features=new Map(feature.prepared.features.map(f=>[f.coordinate,f]));
 const tasks=new Map(),raw=new Map(),seen=new Set(),groups=new Map();
 for(const o of obligations.records.filter(r=>r.route==='mechanicalSupport')){
  assert(!tasks.has(o.coordinate),'functionalMechanicalContractCoverageMismatch');tasks.set(o.coordinate,o);
 }
 for(const item of inputs.items.filter(i=>i.route==='mechanicalSupport'))for(const row of item.records){
  assert(!raw.has(row.coordinate),'functionalMechanicalContractCoverageMismatch');raw.set(row.coordinate,{item,row});
 }
 for(const e of evidence.records){
  const input=raw.get(e.coordinate),o=tasks.get(e.coordinate),c=contracts[e.shape];
  assert(input&&o&&c&&!seen.has(e.coordinate)&&c.category===e.category&&input.item.category===e.category&&o.category===e.category&&input.row.inputFingerprint===e.inputFingerprint&&digest(input.row.value)===e.inputFingerprint&&o.inputFingerprint===e.inputFingerprint&&e.workId===input.item.workId&&e.workFingerprint===input.item.fingerprint&&o.workId===e.workId&&o.workFingerprint===e.workFingerprint&&o.verifier==='mechanicalSupportEvidence'&&o.reportFingerprint===evidence.fingerprint&&o.recordFingerprint===digest(e)&&o.approval===false&&o.runtimeEligible===false&&o.obligations.every(t=>t.status==='pending'),'functionalMechanicalContractRowMismatch');
  seen.add(e.coordinate);
  const g=groups.get(e.shape)||{shape:e.shape,category:c.category,contract:c.contract,supportedReviewEras:c.eras,rows:[]};
  let ready=false,witness;
  if(e.status==='structuralShapeVerified'){
   if(e.shape==='creatureFeatureParameter'){
    const f=features.get(e.coordinate);
    ready=!!f&&!f.unsupported.length;
    if(f)witness={featureFingerprint:f.fingerprint,contextFingerprint:feature.prepared.fingerprint,compositionContextFingerprint:estimate.prepared.composition.fingerprint};
   }else if(e.shape==='linkedLootDeclaration'){
    const edges=loot.prepared.edges.filter(v=>v.coordinate===e.coordinate);
    ready=edges.length>0&&edges.length===e.linkedLootEdges.length&&edges.every(v=>v.mode!=='pending');
    witness={contextFingerprint:loot.prepared.fingerprint,edges:edges.map(v=>({fingerprint:v.fingerprint,mode:v.mode}))};
   }else{
    const t=tables.get(e.shape);
    ready=!!t;
    if(t)witness={tableFingerprint:t.fingerprint,contextFingerprint:table.prepared.fingerprint,...(e.shape==='challengeRatingRow'?{algorithmContextFingerprint:estimate.prepared.challengeRating.fingerprint,algorithmPolicyFingerprint:estimate.prepared.challengeRating.policy.fingerprint,integratedEstimateFingerprint:estimate.prepared.fingerprint}:{})};
   }
  }
  g.rows.push({coordinate:e.coordinate,inputFingerprint:e.inputFingerprint,recordFingerprint:digest(e),obligationFingerprint:digest(o),ready,...(witness?{witness}:{})});
  groups.set(e.shape,g);
 }
 assert(seen.size===raw.size&&seen.size===tasks.size&&seen.size===evidence.summary.rows&&seen.size===(inputs.summary.byRoute.mechanicalSupport||0),'functionalMechanicalContractCoverageMismatch');
 const candidates=[...groups.values()].sort((a,b)=>cmp(a.shape,b.shape)).map(g=>{
  g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate));
  const ready=g.rows.every(r=>r.ready);
  return seal({...g,groupId:'mechanical-contract:'+g.shape,ready,allowedDispositions:ready?['keepPending','decline','acceptPrivateContract']:['keepPending','decline']});
 });
 const summary={groups:candidates.length,rows:seen.size,contractReadyRows:candidates.reduce((n,g)=>n+g.rows.filter(r=>r.ready).length,0),contractPendingRows:candidates.reduce((n,g)=>n+g.rows.filter(r=>!r.ready).length,0),byShape:Object.fromEntries(candidates.map(g=>[g.shape,g.rows.length])),editionDecisionsRecorded:0,productionConsumersEstablished:0,productionOraclesEstablished:0};
 const worksheet=seal({schemaVersion:'dnd-upstream-mechanical-contract-review.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:inputs.fingerprint,mechanicalEvidence:evidence.fingerprint,obligations:obligations.fingerprint,tableContext:table.prepared.fingerprint,featureContext:feature.prepared.fingerprint,estimateContext:estimate.prepared.fingerprint,lootContext:loot.prepared.fingerprint},summary,candidates,scope:'privateMechanicalContractReviewOnly',approval:false,complete:false,runtimeEligible:false,executable:false});
 const template={schemaVersion:'dnd-upstream-mechanical-contract-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:candidates.flatMap(g=>g.supportedReviewEras.map(rulesEra=>({groupId:g.groupId,groupFingerprint:g.fingerprint,rulesEra,disposition:null,reviewer:'',reason:'',ruleReference:''})))};
 function apply(doc){
  assert(doc?.schemaVersion===template.schemaVersion&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions),'functionalMechanicalContractDecisionMismatch');
  const byId=new Map(candidates.map(g=>[g.groupId,g])),decisions=new Map();
  for(const d of doc.decisions){
   const g=byId.get(d?.groupId),key=JSON.stringify([d?.groupId,d?.rulesEra]);
   assert(g&&!decisions.has(key)&&d.groupFingerprint===g.fingerprint&&g.supportedReviewEras.includes(d.rulesEra),'functionalMechanicalContractDecisionMismatch');
   assert(d.disposition===null||g.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason)&&text(d.ruleReference),'functionalMechanicalContractDispositionInvalid');
   decisions.set(key,d.disposition===null?null:{groupId:d.groupId,groupFingerprint:d.groupFingerprint,rulesEra:d.rulesEra,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason,ruleReference:d.ruleReference});
  }
  const records=template.decisions.map(d=>{
   const g=byId.get(d.groupId),decision=decisions.get(JSON.stringify([d.groupId,d.rulesEra]))??null;
   return {groupId:d.groupId,groupFingerprint:g.fingerprint,rulesEra:d.rulesEra,rows:g.rows.length,decision,status:decision?.disposition==='acceptPrivateContract'?'privateContractReviewed':decision?.disposition==='decline'?'declined':'pending',productionConsumer:'pending',productionOracle:'pending',semanticClosure:'notEstablished',runtimeEligible:false};
  });
  const accepted=records.filter(r=>r.status==='privateContractReviewed'),declined=records.filter(r=>r.status==='declined');
  const acceptedCoordinates=new Set(accepted.flatMap(r=>byId.get(r.groupId).rows.map(v=>v.coordinate)));
  return seal({schemaVersion:'dnd-upstream-mechanical-contract-disposition.v1',commits:plan.commits,worksheetFingerprint:worksheet.fingerprint,summary:{physicalRows:summary.rows,reviewedPhysicalRows:acceptedCoordinates.size,pendingPhysicalRows:summary.rows-acceptedCoordinates.size,editionDecisions:records.length,acceptedEditionDecisions:accepted.length,declinedEditionDecisions:declined.length,pendingEditionDecisions:records.length-accepted.length-declined.length,productionConsumersEstablished:0,productionOraclesEstablished:0,countsAdditiveAcrossUnits:false},records,scope:'privateMechanicalContractDispositionOnly',approval:false,semanticClosure:'notEstablished',transition:{gate19A:'blocked',gate19B:'notAuthorized'},complete:false,runtimeEligible:false,executable:false});
 }
 return {prepared:clone({worksheet,decisionsTemplate:template}),apply};
}
module.exports={createMechanicalContractReviewSession};
