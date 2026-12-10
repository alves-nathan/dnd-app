'use strict';
// A reviewed subset of corroborated reverse candidates, not the upstream
// filter universe. The caller explicitly supplies the permitted scope.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const era=v=>['2014','2024'].includes(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=(r,w)=>JSON.stringify([digest(r),digest(w)]);
function buildSelectorContextGroups(typed,raw){
 const {fingerprint:tf,...tb}=typed,{fingerprint:rf,...rb}=raw;
 assert(typed.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&digest(tb)===tf&&typed.runtimeEligible===false&&typed.executable===false&&raw.schemaVersion==='dnd-upstream-functional-raw-dependencies.v1'&&digest(rb)===rf&&raw.typedDependencies===tf&&raw.runtimeEligible===false&&raw.executable===false,'functionalSelectorContextBindingMismatch');
 const rows=new Map(typed.alternativeSpellForward.records.map(r=>[digest(r),r])),groups=new Map(),byWitness=new Map();
 const seen=new Set(),summary={corroborated:0,eligible:0,groups:0,countReviewCandidates:0,countReviewGroups:0,byMode:{},byPendingReason:{}};
 function pending(k){summary.byPendingReason[k]=(summary.byPendingReason[k]??0)+1;}
 for(const evidence of raw.alternativeSpellReadback?.selectorCandidates??[]){
  if(evidence.status!=='boundedSelectorCorroborated')continue;
  summary.corroborated++;
  const r=rows.get(evidence.forwardFingerprint),ws=(r?.selectorWitnesses??[]).filter(w=>digest(w)===evidence.witnessFingerprint&&w.path===evidence.path);
  assert(r&&r.ownerId===evidence.ownerId&&r.spellId===evidence.spellId&&ws.length===1&&evidence.runtimeEligible===false&&evidence.grantAuthorized===false,'functionalSelectorContextWitnessMismatch');
  const w=ws[0],k=key(r,w);
  assert(!seen.has(k)&&w.status==='boundedPredicateMatched'&&w.ownerId===r.ownerId&&w.runtimeEligible===false&&w.grantAuthorized===false,'functionalSelectorContextWitnessMismatch');seen.add(k);
  if(r.eraStatus!=='sameEra'||!era(r.ownerEra)||r.ownerEra!==r.spellEra){pending('editionPending');continue;}
  if(w.selector.mode==='choose'&&w.selector.count!==null&&(!Number.isSafeInteger(w.selector.count)||w.selector.count<1)){pending('choiceCountPending');continue;}
  if(!['all','choose'].includes(w.selector.mode)||w.blockBinding?.descriptorCompatible!==true){pending('selectorShapePending');continue;}
  const meta={ownerId:r.ownerId,ownerEra:r.ownerEra,path:w.path,rawFingerprint:w.rawFingerprint,context:w.context,selector:w.selector,blockFingerprint:w.blockBinding.blockFingerprint};
  const id=digest(meta),group=groups.get(id)??{...meta,groupId:id,candidates:[]};
  assert(!group.candidates.some(c=>c.spellId===r.spellId),'functionalSelectorContextDuplicateCandidate');
  group.candidates.push({spellId:r.spellId,forwardFingerprint:digest(r),witnessFingerprint:digest(w)});groups.set(id,group);
 }
 const records=[];
 for(const g of groups.values()){
  g.candidates.sort((a,b)=>cmp(a.spellId,b.spellId));
  if(g.selector.mode==='choose'&&g.selector.count!==null&&g.candidates.length<g.selector.count){for(const c of g.candidates)pending('insufficientCorroboratedCandidates');continue;}
  const body={...g,candidateUniverse:'notEstablished',grantAuthorized:false,runtimeEligible:false},group={...body,groupFingerprint:digest(body)};
  if(g.selector.mode==='choose'&&g.selector.count===null){summary.countReviewGroups++;summary.countReviewCandidates+=g.candidates.length;}
  records.push(group);summary.eligible+=g.candidates.length;summary.byMode[g.selector.mode]=(summary.byMode[g.selector.mode]??0)+g.candidates.length;
  for(const c of g.candidates)byWitness.set(JSON.stringify([c.forwardFingerprint,c.witnessFingerprint]),group);
 }
 records.sort((a,b)=>cmp(a.groupId,b.groupId));summary.groups=records.length;
 assert(summary.eligible+Object.values(summary.byPendingReason).reduce((a,b)=>a+b,0)===summary.corroborated,'functionalSelectorContextAccountingMismatch');
 const body={schemaVersion:'dnd-upstream-selector-context-groups.v1',typedFingerprint:tf,rawFingerprint:rf,summary,records,candidateUniverse:'notEstablished',runtimeEligible:false,executable:false};
 return {prepared:{...body,fingerprint:digest(body)},lookup:(r,w)=>byWitness.get(key(r,w))};
}
function evaluateSelectorScope(group,scope,spellId){
 if(!group)return {status:'contextPending',reason:'selectorEvidencePending'};
 if(!scope||scope.confirmed!==true)return {status:'contextPending',reason:'selectorScopePending'};
 const allowed=new Set(group.candidates.map(c=>c.spellId)),eligible=scope.eligibleSpellIds,selected=scope.selectedSpellIds;
 if(!eligible.every(id=>allowed.has(id))||!eligible.length||!selected.every(id=>eligible.includes(id)))return {status:'contextNotSatisfied',reason:'selectorScopeInvalid'};
 if(group.selector.mode==='all'&&(eligible.length!==selected.length||!eligible.every(id=>selected.includes(id))))return {status:'contextNotSatisfied',reason:'selectorSelectionInvalid'};
 if(group.selector.mode==='choose'){
  const count=group.selector.count;
  if(count===null&&scope.reviewedCount===undefined)return {status:'contextPending',reason:'selectorCountReviewPending'};
  if(count!==null&&scope.reviewedCount!==undefined&&scope.reviewedCount!==count)return {status:'contextNotSatisfied',reason:'selectorCountReviewConflict'};
  if(selected.length!==(count??scope.reviewedCount))return {status:'contextNotSatisfied',reason:'selectorSelectionInvalid'};
 }else if(scope.reviewedCount!==undefined)return {status:'contextNotSatisfied',reason:'selectorCountReviewConflict'};
 if(!selected.includes(spellId))return {status:'contextNotSatisfied',reason:'selectorNotSelected'};
 return {status:'contextSatisfied',reason:'reviewedBoundedSelectorContextMatched'};
}
function validateSelectorScopes(scopes){
 assert(scopes===undefined||Array.isArray(scopes),'functionalSelectorContextScopeInvalid');
 const seen=new Set();
 for(const s of scopes??[]){
  assert(text(s?.groupFingerprint)&&!seen.has(s.groupFingerprint)&&typeof s.confirmed==='boolean'&&(s.reviewedCount===undefined||Number.isSafeInteger(s.reviewedCount)&&s.reviewedCount>=1)&&Array.isArray(s.eligibleSpellIds)&&s.eligibleSpellIds.every(text)&&new Set(s.eligibleSpellIds).size===s.eligibleSpellIds.length&&Array.isArray(s.selectedSpellIds)&&s.selectedSpellIds.every(text)&&new Set(s.selectedSpellIds).size===s.selectedSpellIds.length&&(!s.confirmed||text(s.reviewer)&&text(s.reason)&&text(s.ruleReference)),'functionalSelectorContextScopeInvalid');seen.add(s.groupFingerprint);
 }
}
module.exports={buildSelectorContextGroups,evaluateSelectorScope,validateSelectorScopes};
