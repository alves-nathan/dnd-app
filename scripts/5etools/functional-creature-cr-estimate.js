'use strict';
// Private end-to-end legacy estimate. Every applicability decision is explicit.
// No inference from creature names, tags or stat blocks; no runtime writes.
const {digest}=require('./integrated-review');
const {createCreatureFeatureCompositionSession}=require('./functional-creature-feature-composition');
const {createChallengeRatingSession}=require('./functional-challenge-rating-context');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const text=v=>typeof v==='string'&&v.trim().length>0;
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>rec(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function creatureEstimateInputFingerprint(request){
 return digest({rulesEra:request.rulesEra,expectedCr:request.expectedCr,attackMode:request.attackMode,raw:request.raw,adjustments:request.adjustments,selections:request.selections.map(s=>({coordinate:s.coordinate,...(s.trait!==undefined?{trait:s.trait}:{})}))});
}
function createCreatureCrEstimateSession(inputs,evidence){
 const composition=createCreatureFeatureCompositionSession(inputs,evidence),cr=createChallengeRatingSession(inputs,evidence);
 const compositionContext=composition.prepared.fingerprint,crContext=cr.prepared.fingerprint;
 const policy=seal({algorithm:'legacyReviewedPreComposition.v1',rulesEra:'2014',vulnerabilityMultiplier:0.5,resistanceMultipliers:[2,1.5,1.25,1],immunityMultipliers:[2,2,1.5,1.25],bands:[[0,4],[5,10],[11,16],[17,30]],flight:'explicitEffectiveAcEligibility',saveProficiency:'explicitCount0To6',rounding:'deferredToComposition',compositionContext,crContext});
 const prepared=seal({schemaVersion:'dnd-upstream-creature-cr-estimate-context.v1',policy,composition:composition.prepared,challengeRating:cr.prepared,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 const contextFingerprint=prepared.fingerprint,policyFingerprint=policy.fingerprint;
 const resistance=[2,1.5,1.25,1],immunity=[2,2,1.5,1.25];
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-creature-cr-estimate-request.v1'&&request.contextFingerprint===contextFingerprint&&['2014','2024'].includes(request.rulesEra)&&['attackBonus','saveDc'].includes(request.attackMode)&&Number.isInteger(request.expectedCr)&&request.expectedCr>=0&&request.expectedCr<=30&&Array.isArray(request.selections)&&request.selections.every(s=>rec(s)&&text(s.coordinate)),'functionalCreatureCrEstimateRequestInvalid');
  const {raw,adjustments,attackMode,expectedCr,rulesEra}=request;
  assert(exact(raw,['hp','ac','dpr',attackMode])&&Object.entries(raw).every(([k,v])=>Number.isSafeInteger(v)&&(k==='attackBonus'||v>=0)),'functionalCreatureCrEstimateRawInvalid');
  assert(exact(adjustments,['vulnerabilityApplies','defenseMode','flightAcApplies','saveProficiencyCount'])&&typeof adjustments.vulnerabilityApplies==='boolean'&&['none','resistance','immunity'].includes(adjustments.defenseMode)&&typeof adjustments.flightAcApplies==='boolean'&&Number.isInteger(adjustments.saveProficiencyCount)&&adjustments.saveProficiencyCount>=0&&adjustments.saveProficiencyCount<=6,'functionalCreatureCrEstimateAdjustmentInvalid');
  const inputFingerprint=creatureEstimateInputFingerprint(request),review=request.inputReview;
  if(review!==undefined)assert(rec(review)&&review.contextFingerprint===contextFingerprint&&review.policyFingerprint===policyFingerprint&&review.inputFingerprint===inputFingerprint&&review.rulesEra===rulesEra&&typeof review.compatible==='boolean'&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference),'functionalCreatureCrEstimateInputReviewMismatch');
  const result=(status,reason,extra={})=>seal({schemaVersion:'dnd-upstream-creature-cr-estimate-result.v1',contextFingerprint,requestFingerprint:digest(request),inputFingerprint,status,reason,...extra,writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
  if(rulesEra!=='2014')return result('contextPending','algorithmEditionUnsupported');
  if(!review)return result('contextPending','inputReviewPending');
  if(!review.compatible)return result('contextNotSatisfied','inputReviewDeclined');
  const band=expectedCr<=4?0:expectedCr<=10?1:expectedCr<=16?2:3;
  const multiplier=adjustments.defenseMode==='resistance'?resistance[band]:adjustments.defenseMode==='immunity'?immunity[band]:1;
  const hp=raw.hp*(adjustments.vulnerabilityApplies?0.5:1)*multiplier;
  const ac=raw.ac+(adjustments.flightAcApplies?2:0)+(adjustments.saveProficiencyCount>=5?4:adjustments.saveProficiencyCount>=3?2:0);
  if(!Number.isFinite(hp)||hp>Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(ac))return result('contextPending','preCompositionOutOfRange');
  const base={hp,hpActual:raw.hp,ac,dpr:raw.dpr,[attackMode]:raw[attackMode]};
  const composed=composition.evaluate({schemaVersion:'dnd-upstream-creature-feature-composition-request.v1',contextFingerprint:compositionContext,rulesEra,expectedCr,attackMode,base,selections:request.selections,...(request.compositionReview!==undefined?{policyReview:request.compositionReview}:{})});
  if(composed.status!=='contextSatisfied')return result(composed.status,composed.reason,{blockedStage:'composition'});
  const estimated=cr.evaluate({schemaVersion:'dnd-upstream-challenge-rating-request.v1',contextFingerprint:crContext,rulesEra,attackMode,effective:composed.effective,...(request.algorithmReview!==undefined?{algorithmReview:request.algorithmReview}:{}),...(request.tableReview!==undefined?{tableReview:request.tableReview}:{})});
  if(estimated.status!=='contextSatisfied')return result(estimated.status,estimated.reason,{blockedStage:'challengeRating'});
  return result('contextSatisfied','reviewedCreatureEstimate',{base,composition:composed,challengeRating:estimated});
 }
 return {prepared,evaluate};
}
module.exports={createCreatureCrEstimateSession,creatureEstimateInputFingerprint};
