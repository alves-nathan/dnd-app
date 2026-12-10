'use strict';
// Explicit bounded interpretation, never an inferred upstream rule.
// Spell-level eligibility is not a spell slot, known/prepared spell or cast.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const numeric=k=>typeof k==='string'&&/^(?:[1-9]|1[0-9]|20)$/.test(k);
const spellKey=k=>typeof k==='string'&&/^s[1-9]$/.test(k);
const level=v=>Number.isSafeInteger(v)&&v>=1&&v<=20;
function validateSpellLevelEligibility(e){
 if(e===undefined)return;
 assert(e&&typeof e.confirmed==='boolean'&&Number.isSafeInteger(e.maximum)&&e.maximum>=0&&e.maximum<=9&&['class','character'].includes(e.basis)&&(e.basis==='class'?text(e.classId):e.classId===undefined),'functionalSpellLevelEligibilityInvalid');
}
function validateLevelReview(review,witness,rulesEra){
 if(review===undefined)return;
 const k=witness?.context?.levelKey;
 assert(review&&witness&&review.witnessFingerprint===digest(witness)&&review.levelKey===k&&review.contextEra===rulesEra&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference)&&(k==='_'?review.interpretation==='noAdditionalLevelThreshold':spellKey(k)&&review.interpretation==='spellLevelEligibility'),'functionalSpellLevelReviewBindingMismatch');
}
function evaluateLevel(witness,instance,owner,review){
 const k=witness.context.levelKey,basis=owner.ownerKind==='subclass'?'class':'character';
 if(numeric(k)){
  if(!instance.levelBasisConfirmed||!level(instance.level)||instance.levelBasis!==basis)return {status:'contextPending',reason:'levelBasisPending'};
  if(instance.level<Number(k))return {status:'contextNotSatisfied',reason:'levelNotReached'};
  return null;
 }
 if(!review)return {status:'contextPending',reason:'levelExpressionPending'};
 if(k==='_')return null;
 const e=instance.spellLevelEligibility;
 if(!e?.confirmed||e.basis!==basis||basis==='class'&&e.classId!==owner.classId)return {status:'contextPending',reason:'spellLevelEligibilityPending'};
 if(e.maximum<Number(k.slice(1)))return {status:'contextNotSatisfied',reason:'spellLevelThresholdNotReached'};
 return null;
}
// Disposable CI only: no real interpretation or eligibility approval.
function syntheticLevelReview(w,rulesEra){
 const k=w?.context?.levelKey;
 if(k!=='_'&&!spellKey(k))return undefined;
 return {witnessFingerprint:digest(w),levelKey:k,contextEra:rulesEra,interpretation:k==='_'?'noAdditionalLevelThreshold':'spellLevelEligibility',reviewer:'disposable-ci-fixture',reason:'synthetic level interpretation',ruleReference:'fixture-only'};
}
function syntheticSpellLevelEligibility(i){
 return {maximum:9,confirmed:true,basis:i.ownerKind==='subclass'?'class':'character',...(i.ownerKind==='subclass'?{classId:i.classId}: {})};
}
module.exports={validateSpellLevelEligibility,validateLevelReview,evaluateLevel,syntheticLevelReview,syntheticSpellLevelEligibility};
