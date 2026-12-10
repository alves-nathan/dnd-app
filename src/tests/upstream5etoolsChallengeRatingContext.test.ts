const {digest}=require('../../scripts/5etools/integrated-review');
const {inspectMechanicalValue}=require('../../scripts/5etools/functional-mechanical-support-evidence');
const {createChallengeRatingSession}=require('../../scripts/5etools/functional-challenge-rating-context');
const {expectedChallengeRating}=require('../../scripts/5etools/functional-challenge-rating-oracle');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(invalid=false){
 const ratings=['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))];
 const shape='challengeRatingRow',category='challengeRatingSupport',path='data/msbcr.json',kind='cr',commits={main:'fixture'};
 const values=ratings.map((_cr,i)=>({_cr,pb:2+Math.floor(i/5),ac:12+Math.floor(i/6),hpMin:i===32?800:i===33?825:i*25+1,hpMax:i===33?850:(i+1)*25,attackBonus:3+Math.floor(i/5),dprMin:i*9,dprMax:i===33?320:i*9+8,saveDc:11+Math.floor(i/5)}));
 if(invalid)values[2].hpMin++;
 const rows=values.map((value,index)=>({origin:'main',path,kind,index,coordinate:JSON.stringify(['main',path,kind,index]),inputFingerprint:digest(value),value}));
 const item=seal({workId:'work',route:'mechanicalSupport',category,records:rows});
 const bindings={inputPlan:'plan',manifest:'manifest'};
 const inputs=seal({schemaVersion:'dnd-upstream-functional-attribution-specialist-inputs.v1',commits,bindings,items:[item],approval:false,runtimeEligible:false});
 const records=rows.map(r=>({coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category,shape,status:'structuralShapeVerified',evidence:inspectMechanicalValue(shape,r.value)}));
 const evidence=seal({schemaVersion:'dnd-upstream-functional-mechanical-support-evidence.v1',commits,bindings:{...bindings,specialistInputs:inputs.fingerprint},records,collections:[{shape,status:'collectionStructureVerified',observedRows:34,expectedRows:34}],approval:false,runtimeEligible:false});
 const session=createChallengeRatingSession(inputs,evidence),contextFingerprint=session.prepared.fingerprint;
 const review={rulesEra:'2014',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 const request={schemaVersion:'dnd-upstream-challenge-rating-request.v1',contextFingerprint,rulesEra:'2014',algorithmReview:{...review,contextFingerprint,policyFingerprint:session.prepared.policy.fingerprint},tableReview:{...review,tableFingerprint:session.prepared.policy.tableFingerprint}};
 return {session,values,request};
}
test('all rating pairs agree with the independent oracle in both attack modes',()=>{
 const {session,values,request}=fixture();
 for(const defense of values)for(const offense of values)for(const attackMode of ['attackBonus','saveDc'] as const){
  const effective={hp:defense.hpMin,ac:defense.ac,dpr:offense.dprMin,[attackMode]:offense[attackMode]};
  const result=session.evaluate({...request,attackMode,effective});
  const expected=expectedChallengeRating(values,effective,attackMode);
  expect(result).toMatchObject({status:'contextSatisfied',rating:expected.rating,proficiencyBonus:expected.proficiencyBonus,defensive:{adjustedRating:expected.defensiveRating},offensive:{adjustedRating:expected.offensiveRating},writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false});
 }
});
test('clamps adjustments, handles overlapping bands and caps, rejects unreviewed editions',()=>{
 const {session,values,request}=fixture();
 const base={...request,attackMode:'attackBonus',effective:{hp:800,ac:values[32].ac,dpr:0,attackBonus:values[0].attackBonus}};
 expect(session.evaluate(base).defensive.baseRating).toBe('29');
 expect(session.evaluate({...base,effective:{...base.effective,hp:825}}).defensive.baseRating).toBe('30');
 expect(session.evaluate({...base,effective:{hp:10000,ac:100,dpr:10000,attackBonus:100}})).toMatchObject({rating:'30',capped:{hp:850,dpr:320}});
 expect(session.evaluate({...base,effective:{hp:0,ac:0,dpr:0,attackBonus:-100}})).toMatchObject({rating:'0',defensive:{baseRating:null,reason:'noMatchingBand'}});
 for(const diff of [-3,-2,-1,0,1,2,3]){
  const row=values[10],effective={hp:row.hpMin,ac:row.ac+diff,dpr:row.dprMin,attackBonus:row.attackBonus+diff};
  const result=session.evaluate({...base,effective});
  expect(result.defensive.adjustment).toEqual(Math.trunc(diff/2)||0);
  expect(result.offensive.adjustment).toEqual(Math.trunc(diff/2)||0);
 }
 const {algorithmReview,...noReview}=base;
 expect(session.evaluate(noReview).reason).toBe('editionReviewPending');
 expect(session.evaluate({...base,algorithmReview:{...algorithmReview,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>session.evaluate({...base,algorithmReview:{...algorithmReview,policyFingerprint:'stale'}})).toThrow('functionalChallengeRatingAlgorithmReviewMismatch');
 const {tableReview,...rest}=noReview;
 expect(session.evaluate({...rest,rulesEra:'2024'}).reason).toBe('algorithmEditionUnsupported');
 expect(()=>session.evaluate({...base,effective:{...base.effective,hp:1.5}})).toThrow('functionalChallengeRatingStatsInvalid');
 const broken=fixture(true);
 expect(broken.session.evaluate({...broken.request,attackMode:'attackBonus',effective:base.effective}).reason).toBe('tableBandContractMismatch');
});
export {};
