const {digest}=require('../../scripts/5etools/integrated-review');
const {inspectMechanicalValue}=require('../../scripts/5etools/functional-mechanical-support-evidence');
const {createCreatureFeatureSession}=require('../../scripts/5etools/functional-creature-feature-context');
const {createCreatureCrEstimateSession,creatureEstimateInputFingerprint}=require('../../scripts/5etools/functional-creature-cr-estimate');
const {expectedCreatureCrEstimate}=require('../../scripts/5etools/functional-creature-cr-estimate-oracle');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const ratings=['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))];
 const crRows=ratings.map((_cr,i)=>({_cr,pb:2+Math.floor(i/5),ac:12+Math.floor(i/6),hpMin:i===32?800:i===33?825:i*25+1,hpMax:(i+1)*25,attackBonus:3+Math.floor(i/5),dprMin:i*9,dprMax:i===33?320:i*9+8,saveDc:11+Math.floor(i/5)}));
 const featureValues=[{name:'fixture A',example:'fixture',effect:'fixture',hp:'hp'},{name:'fixture B',example:'fixture',effect:'fixture',dpr:'hpActual * 0.33',attackBonus:'4'},{name:'fixture C',example:'fixture',effect:'fixture',hp:'trait*3',hasNumberParam:true}];
 const groups=[{shape:'challengeRatingRow',category:'challengeRatingSupport',path:'data/msbcr.json',kind:'cr',values:crRows},{shape:'creatureFeatureParameter',category:'creatureFeatureParameterSupport',path:'data/monsterfeatures.json',kind:'monsterfeatures',values:featureValues}];
 const commits={main:'fixture'},bindings={inputPlan:'plan',manifest:'manifest'};
 const items=groups.map(g=>seal({workId:g.kind,route:'mechanicalSupport',category:g.category,records:g.values.map((value,index)=>({origin:'main',path:g.path,kind:g.kind,index,coordinate:JSON.stringify(['main',g.path,g.kind,index]),inputFingerprint:digest(value),value}))}));
 const inputs=seal({schemaVersion:'dnd-upstream-functional-attribution-specialist-inputs.v1',commits,bindings,items,approval:false,runtimeEligible:false});
 const records=items.flatMap((item,i)=>item.records.map((row:any)=>({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,shape:groups[i].shape,status:'structuralShapeVerified',evidence:inspectMechanicalValue(groups[i].shape,row.value)})));
 const evidence=seal({schemaVersion:'dnd-upstream-functional-mechanical-support-evidence.v1',commits,bindings:{...bindings,specialistInputs:inputs.fingerprint},records,collections:groups.map(g=>({shape:g.shape,status:'collectionStructureVerified',observedRows:g.values.length,expectedRows:g.values.length})),approval:false,runtimeEligible:false});
 const session=createCreatureCrEstimateSession(inputs,evidence),featureSession=createCreatureFeatureSession(inputs,evidence);
 const review={rulesEra:'2014',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 const p=session.prepared;
 const selections=featureSession.prepared.features.map((f:any)=>({coordinate:f.coordinate,...(f.requiredParameters.includes('trait')?{trait:3}:{}),editionReview:{...review,featureFingerprint:f.fingerprint}}));
 const request={schemaVersion:'dnd-upstream-creature-cr-estimate-request.v1',contextFingerprint:p.fingerprint,rulesEra:'2014',expectedCr:10,attackMode:'attackBonus',raw:{hp:71,ac:12,dpr:10,attackBonus:3},adjustments:{vulnerabilityApplies:false,defenseMode:'resistance',flightAcApplies:true,saveProficiencyCount:4},selections:[...selections].reverse(),compositionReview:{...review,contextFingerprint:p.composition.fingerprint,policyFingerprint:p.composition.policy.fingerprint},algorithmReview:{...review,contextFingerprint:p.challengeRating.fingerprint,policyFingerprint:p.challengeRating.policy.fingerprint},tableReview:{...review,tableFingerprint:p.challengeRating.policy.tableFingerprint}};
 const approve=(q:any)=>({...q,inputReview:{...review,contextFingerprint:p.fingerprint,policyFingerprint:p.policy.fingerprint,inputFingerprint:creatureEstimateInputFingerprint(q)}});
 return {session,crRows,featureValues,request,approve};
}
test('legacy estimate integrates preprocessing, ordered feature composition and rating',()=>{
 const {session,crRows,featureValues,request,approve}=fixture();
 const selected=featureValues.map((value,i)=>({value,trait:i===2?3:undefined}));
 for(const expectedCr of [0,4,5,10,11,16,17,30])for(const defenseMode of ['none','resistance','immunity'])for(const attackMode of ['attackBonus','saveDc']){
  const raw={hp:71,ac:12,dpr:10,[attackMode]:attackMode==='saveDc'?14:3};
  const adjustments={...request.adjustments,defenseMode,vulnerabilityApplies:expectedCr%2===0,saveProficiencyCount:expectedCr%7};
  const result=session.evaluate(approve({...request,expectedCr,attackMode,raw,adjustments}));
  const expected=expectedCreatureCrEstimate(crRows,raw,adjustments,expectedCr,attackMode,selected);
  expect(result).toMatchObject({status:'contextSatisfied',base:expected.base,composition:{effective:expected.effective},challengeRating:{rating:expected.rating,proficiencyBonus:expected.proficiencyBonus},writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false});
 }
 const result=session.evaluate(approve(request));
 expect(result.base).toEqual({hp:106.5,hpActual:71,ac:16,dpr:10,attackBonus:3});
 expect(result.composition.effective).toEqual({hp:222,ac:16,dpr:33,attackBonus:7});
});
test('missing, stale or declined review cannot return partial estimates',()=>{
 const {session,request,approve}=fixture();
 expect(session.evaluate(request).reason).toBe('inputReviewPending');
 expect(session.evaluate({...request,rulesEra:'2024'}).reason).toBe('algorithmEditionUnsupported');
 const approved=approve(request);
 expect(()=>session.evaluate({...approved,raw:{...request.raw,hp:72}})).toThrow('functionalCreatureCrEstimateInputReviewMismatch');
 expect(session.evaluate({...approved,inputReview:{...approved.inputReview,compatible:false}}).reason).toBe('inputReviewDeclined');
 const {compositionReview,...withoutComposition}=request;
 const pending=session.evaluate(approve(withoutComposition));
 expect(pending).toMatchObject({status:'contextPending',blockedStage:'composition'});expect(pending.base).toBeUndefined();
 const {tableReview,...withoutTable}=request;
 const blocked=session.evaluate(approve(withoutTable));
 expect(blocked).toMatchObject({status:'contextPending',blockedStage:'challengeRating'});expect(blocked.composition).toBeUndefined();
 expect(session.evaluate(approve({...request,raw:{...request.raw,hp:Number.MAX_SAFE_INTEGER},adjustments:{...request.adjustments,defenseMode:'immunity'}})).reason).toBe('preCompositionOutOfRange');
 expect(()=>session.evaluate(approve({...request,adjustments:{...request.adjustments,saveProficiencyCount:7}}))).toThrow('functionalCreatureCrEstimateAdjustmentInvalid');
});
export {};
