'use strict';
const {expectedCreatureFeatureComposition}=require('./functional-creature-feature-oracle');
const {expectedChallengeRating}=require('./functional-challenge-rating-oracle');
// Independent direct legacy reference, with no session/AST dependency.
function expectedCreatureCrEstimate(rows,raw,adjustments,expectedCr,attackMode,selected){
 let hp=raw.hp,ac=raw.ac;
 if(adjustments.vulnerabilityApplies)hp/=2;
 if(adjustments.defenseMode==='resistance'){
  if(expectedCr<5)hp*=2;
  else if(expectedCr<11)hp*=1.5;
  else if(expectedCr<17)hp*=1.25;
 }
 if(adjustments.defenseMode==='immunity'){
  if(expectedCr<11)hp*=2;
  else if(expectedCr<17)hp*=1.5;
  else hp*=1.25;
 }
 if(adjustments.flightAcApplies)ac+=2;
 if([3,4].includes(adjustments.saveProficiencyCount))ac+=2;
 if([5,6].includes(adjustments.saveProficiencyCount))ac+=4;
 const base={hp,hpActual:raw.hp,ac,dpr:raw.dpr,[attackMode]:raw[attackMode]};
 const effective=expectedCreatureFeatureComposition(base,expectedCr,attackMode,selected);
 return {base,effective,...expectedChallengeRating(rows,effective,attackMode)};
}
module.exports={expectedCreatureCrEstimate};
