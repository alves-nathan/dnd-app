'use strict';
// Reviewed legacy CR estimate from explicit effective statistics.
// No stat derivation, upstream execution, XP calculation or runtime writes.
const {digest}=require('./integrated-review');
const {createMechanicalTableSession}=require('./functional-mechanical-table-context');
const seal=b=>({...b,fingerprint:digest(b)});
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const ratings=['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))];
const eighths=rating=>rating==='1/8'?1:rating==='1/4'?2:rating==='1/2'?4:Number(rating)*8;
function averageRating(a,b){
 const sum=eighths(a)+eighths(b);
 // The pinned legacy calculator has explicit low fractional rounding cases.
 if([1,2,3].includes(sum))return '1/8';
 if([4,5,6].includes(sum))return '1/4';
 if([8,9].includes(sum))return '1/2';
 return String(Math.floor((sum+8)/16));
}
function createChallengeRatingSession(inputs,evidence){
 const tables=createMechanicalTableSession(inputs,evidence);
 const table=tables.prepared.tables.find(t=>t.shape==='challengeRatingRow');
 const policy=seal({algorithm:'pinnedLegacyChallengeRatingEstimate.v1',supportedRulesEra:'2014',hpCap:850,dprCap:320,overlap:'lastPhysicalMatch',missingBand:'zeroRating',adjustment:'truncateDifferenceDividedByTwo',average:'legacyFractionalRounding',tableFingerprint:table?.fingerprint??null});
 const prepared=seal({schemaVersion:'dnd-upstream-challenge-rating-context.v1',tableContextFingerprint:tables.prepared.fingerprint,policy,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 const contextFingerprint=prepared.fingerprint,tableFingerprint=table?.fingerprint,policyFingerprint=policy.fingerprint;
 let cached;
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-challenge-rating-request.v1'&&request.contextFingerprint===contextFingerprint&&['2014','2024'].includes(request.rulesEra)&&['attackBonus','saveDc'].includes(request.attackMode),'functionalChallengeRatingRequestInvalid');
  const stats=request.effective,keys=['hp','ac','dpr',request.attackMode];
  assert(stats&&typeof stats==='object'&&!Array.isArray(stats)&&Object.keys(stats).length===keys.length&&keys.every(k=>Object.hasOwn(stats,k)&&Number.isSafeInteger(stats[k])&&(k==='attackBonus'||stats[k]>=0)),'functionalChallengeRatingStatsInvalid');
  const review=request.algorithmReview,tableReview=request.tableReview;
  if(review!==undefined)assert(review&&review.contextFingerprint===contextFingerprint&&review.policyFingerprint===policyFingerprint&&review.rulesEra===request.rulesEra&&typeof review.compatible==='boolean'&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference),'functionalChallengeRatingAlgorithmReviewMismatch');
  if(tableReview!==undefined)assert(table&&tableReview&&tableReview.tableFingerprint===tableFingerprint&&tableReview.rulesEra===request.rulesEra&&typeof tableReview.compatible==='boolean'&&text(tableReview.reviewer)&&text(tableReview.reason)&&text(tableReview.ruleReference),'functionalChallengeRatingTableReviewMismatch');
  const result=(status,reason,extra={})=>seal({schemaVersion:'dnd-upstream-challenge-rating-result.v1',contextFingerprint,requestFingerprint:digest(request),status,reason,...extra,writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
  if(!table)return result('contextPending','tableUnavailable');
  if(request.rulesEra!=='2014')return result('contextPending','algorithmEditionUnsupported');
  if(!review||!tableReview)return result('contextPending','editionReviewPending');
  if(!review.compatible||!tableReview.compatible)return result('contextNotSatisfied','editionDeclined');
  const reviewKey=digest(tableReview);
  if(cached?.reviewKey!==reviewKey){
   const rows=ratings.map(rating=>{
    const q=tables.evaluate({schemaVersion:'dnd-upstream-mechanical-table-request.v1',contextFingerprint:tables.prepared.fingerprint,shape:'challengeRatingRow',rulesEra:request.rulesEra,rating,editionReview:tableReview});
    assert(q.status==='contextSatisfied','functionalChallengeRatingTableReadbackMismatch');
    return {value:q.value,coordinate:q.coordinate,inputFingerprint:q.inputFingerprint};
   });
   // No arbitrary gaps or multiple overlapping bands are allowed. The pinned
   // high-HP boundary overlaps (28/29 and 29/30) are handled explicitly.
   const valid=rows[0].value.hpMin===1&&rows[0].value.dprMin===0&&rows.at(-1).value.hpMax===850&&rows.at(-1).value.dprMax===320&&rows.every(({value:v},i)=>{
    if(!i)return true;
    const prev=rows[i-1].value,overlap=v._cr==='29'||v._cr==='30';
    return v.hpMin===prev.hpMax+(overlap?0:1)&&v.hpMax>prev.hpMax&&v.hpMin>prev.hpMin&&v.dprMin===prev.dprMax+1&&v.dprMax>prev.dprMax;
   });
   cached={reviewKey,rows,valid};
  }
  if(!cached.valid)return result('contextPending','tableBandContractMismatch');
  const rows=cached.rows;
  const hp=Math.min(stats.hp,policy.hpCap),dpr=Math.min(stats.dpr,policy.dprCap);
  function dimension(value,min,max,stat,key){
   let index=-1;
   for(let i=0;i<rows.length;i++)if(value>=rows[i].value[min]&&value<=rows[i].value[max])index=i;
   if(index===-1)return {baseRating:null,adjustedRating:'0',reason:'noMatchingBand'};
   const base=rows[index],adjustment=(Math.trunc((stat-base.value[key])/2)||0),adjusted=rows[Math.max(0,Math.min(rows.length-1,index+adjustment))];
   return {baseRating:base.value._cr,adjustedRating:adjusted.value._cr,adjustment,baseCoordinate:base.coordinate,baseInputFingerprint:base.inputFingerprint,adjustedCoordinate:adjusted.coordinate,adjustedInputFingerprint:adjusted.inputFingerprint};
  }
  const defensive=dimension(hp,'hpMin','hpMax',stats.ac,'ac');
  const offensive=dimension(dpr,'dprMin','dprMax',stats[request.attackMode],request.attackMode);
  const rating=averageRating(defensive.adjustedRating,offensive.adjustedRating),final=rows[ratings.indexOf(rating)];
  assert(final,'functionalChallengeRatingAverageMismatch');
  return result('contextSatisfied','reviewedLegacyEstimate',{rating,proficiencyBonus:final.value.pb,defensive,offensive,capped:{hp,dpr},effective:{...stats},finalCoordinate:final.coordinate,finalInputFingerprint:final.inputFingerprint});
 }
 return {prepared,evaluate};
}
module.exports={createChallengeRatingSession};
