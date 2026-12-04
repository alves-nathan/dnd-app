'use strict';
// Composition of explicitly selected feature deltas, not creature stat derivation or CR calculation.
const {digest}=require('./integrated-review');
const {createCreatureFeatureSession}=require('./functional-creature-feature-context');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const text=v=>typeof v==='string'&&v.trim().length>0;
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const bounded=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER;
const fields=['hp','ac','dpr','attackBonus'];
function createCreatureFeatureCompositionSession(inputs,evidence){
 const session=createCreatureFeatureSession(inputs,evidence),shape=session.prepared;
 const features=new Map(shape.features.map(f=>[f.coordinate,f]));
 const order=new Map();
 for(const item of inputs.items.filter(i=>i.route==='mechanicalSupport'&&i.category==='creatureFeatureParameterSupport'))for(const row of item.records)order.set(row.coordinate,row.index);
 const policy=seal({mode:'physicalOrderSequential',hpBasis:'currentEffectiveHp',hpActualBasis:'fixedCallerHp',rounding:'floorHpAndDprAfterAll',saveDcMode:'suppressAttackBonusDelta',scope:'featureCompositionOnly'});
 const prepared=seal({schemaVersion:'dnd-upstream-creature-feature-composition-context.v1',featureContextFingerprint:shape.fingerprint,policy,summary:{...shape.summary},semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 const contextFingerprint=prepared.fingerprint,policyFingerprint=policy.fingerprint;
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-creature-feature-composition-request.v1'&&request.contextFingerprint===contextFingerprint&&['2014','2024'].includes(request.rulesEra)&&['attackBonus','saveDc'].includes(request.attackMode)&&Number.isInteger(request.expectedCr)&&request.expectedCr>=0&&request.expectedCr<=30&&rec(request.base)&&Array.isArray(request.selections),'functionalCreatureCompositionRequestInvalid');
  const base=request.base,keys=['hp','hpActual','ac','dpr',request.attackMode];
  assert(Object.keys(base).length===keys.length&&keys.every(k=>Object.hasOwn(base,k)&&bounded(base[k])&&(k==='attackBonus'||base[k]>=0))&&Number.isSafeInteger(base.hpActual)&&Number.isSafeInteger(base.ac)&&Number.isSafeInteger(base[request.attackMode]),'functionalCreatureCompositionBaseInvalid');
  const selected=new Set();
  for(const s of request.selections){
   assert(rec(s)&&Object.keys(s).every(k=>['coordinate','trait','editionReview'].includes(k))&&text(s.coordinate)&&!selected.has(s.coordinate),'functionalCreatureCompositionSelectionInvalid');
   selected.add(s.coordinate);
   if(s.trait!==undefined)assert(Number.isSafeInteger(s.trait)&&s.trait>=0,'functionalCreatureCompositionSelectionInvalid');
   const f=features.get(s.coordinate);
   if(s.editionReview!==undefined)assert(f&&s.editionReview.featureFingerprint===f.fingerprint&&s.editionReview.rulesEra===request.rulesEra&&typeof s.editionReview.compatible==='boolean'&&text(s.editionReview.reviewer)&&text(s.editionReview.reason)&&text(s.editionReview.ruleReference),'functionalCreatureCompositionFeatureReviewMismatch');
   if(f&&!f.requiredParameters.includes('trait'))assert(s.trait===undefined,'functionalCreatureCompositionSelectionInvalid');
  }
  const review=request.policyReview;
  if(review!==undefined)assert(rec(review)&&review.policyFingerprint===policyFingerprint&&review.contextFingerprint===contextFingerprint&&review.rulesEra===request.rulesEra&&typeof review.compatible==='boolean'&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference),'functionalCreatureCompositionPolicyMismatch');
  const result=(status,reason,extra={})=>seal({schemaVersion:'dnd-upstream-creature-feature-composition-result.v1',contextFingerprint,requestFingerprint:digest(request),status,reason,...extra,writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
  if(!review)return result('contextPending','compositionPolicyPending');
  if(!review.compatible)return result('contextNotSatisfied','compositionPolicyDeclined');
  if(!shape.summary.verifiedRows||shape.summary.verifiedRows!==shape.summary.rows)return result('contextPending','collectionUnavailable');
  if([...selected].some(c=>!features.has(c)))return result('contextPending','featureUnavailable');
  const ordered=[...request.selections].sort((a,b)=>order.get(a.coordinate)-order.get(b.coordinate));
  const current={hp:base.hp,ac:base.ac,dpr:base.dpr,[request.attackMode]:base[request.attackMode]};
  const steps=[];
  for(const s of ordered){
   const p={expectedCr:request.expectedCr,hp:current.hp,hpActual:base.hpActual,...(s.trait!==undefined?{trait:s.trait}:{})};
   const evaluated=session.evaluate({schemaVersion:'dnd-upstream-creature-feature-request.v1',contextFingerprint:shape.fingerprint,coordinate:s.coordinate,rulesEra:request.rulesEra,parameters:p,...(s.editionReview!==undefined?{editionReview:s.editionReview}:{})});
   if(evaluated.status!=='contextSatisfied')return result(evaluated.status,evaluated.reason,{blockedCoordinate:s.coordinate});
   const applied={};
   for(const field of fields.filter(k=>Object.hasOwn(evaluated.deltas,k))){
    if(field==='attackBonus'&&request.attackMode==='saveDc')continue;
    applied[field]=evaluated.deltas[field];
    current[field]+=applied[field];
   }
   if(!Object.values(current).every(bounded))return result('contextPending','compositionResultOutOfRange',{blockedCoordinate:s.coordinate});
   steps.push({coordinate:s.coordinate,evaluationFingerprint:evaluated.fingerprint,applied,...(request.attackMode==='saveDc'&&Object.hasOwn(evaluated.deltas,'attackBonus')?{attackBonusSuppressed:true}:{})});
  }
  const effective={...current,hp:Math.floor(current.hp),dpr:Math.floor(current.dpr)};
  return result('contextSatisfied','reviewedCompositionEvaluated',{effective,steps});
 }
 return {prepared,evaluate};
}
module.exports={createCreatureFeatureCompositionSession};
