const {digest}=require('../../scripts/5etools/integrated-review');
const {inspectMechanicalValue}=require('../../scripts/5etools/functional-mechanical-support-evidence');
const {createCreatureFeatureSession,parseCreatureFeatureExpression}=require('../../scripts/5etools/functional-creature-feature-context');
const {expectedCreatureFeatureDelta}=require('../../scripts/5etools/functional-creature-feature-oracle');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
const shape='creatureFeatureParameter',category='creatureFeatureParameterSupport',path='data/monsterfeatures.json',kind='monsterfeatures';
function fixture(values:Record<string,unknown>[]){
 const commits={main:'fixture'},bindings={inputPlan:'plan',manifest:'manifest'};
 const rows=values.map((v,index)=>{
  const value={name:'Fixture '+index,example:'fixture',effect:'fixture',...v};
  return {origin:'main',path,kind,index,coordinate:JSON.stringify(['main',path,kind,index]),inputFingerprint:digest(value),value};
 });
 const item=seal({workId:'work',route:'mechanicalSupport',category,records:rows});
 const inputs=seal({schemaVersion:'dnd-upstream-functional-attribution-specialist-inputs.v1',commits,bindings,items:[item],approval:false,runtimeEligible:false});
 const records=rows.map(row=>({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category,shape,status:'structuralShapeVerified',evidence:inspectMechanicalValue(shape,row.value)}));
 const body={schemaVersion:'dnd-upstream-functional-mechanical-support-evidence.v1',commits,bindings:{...bindings,specialistInputs:inputs.fingerprint},records,collections:[{shape,status:'collectionStructureVerified',observedRows:rows.length,expectedRows:rows.length}],approval:false,runtimeEligible:false};
 const session=createCreatureFeatureSession(inputs,seal(body));
 return {session,inputs,body,rows};
}
test('bounded feature expressions agree with independent arithmetic at CR boundaries',()=>{
 const values=[
  {ac:'1',dpr:'2',attackBonus:'4'},
  {hp:'hp',dpr:'hpActual * 0.33'},
  {dpr:'trait',hp:'trait*3',hasNumberParam:true},
  {hp:'Math.floor((expectedCr <= 10) ? hp * 0.25 : 0)'},
  {hp:'((expectedCr >= 0 && expectedCr <= 4) ? 10*trait : ((expectedCr >= 5 && expectedCr <= 10) ? 20*trait : ((expectedCr >= 11) ? 30*trait : 0)))',hasNumberParam:true},
  {hp:'((expectedCr >= 0 && expectedCr <= 4) ? 7 : ((expectedCr >= 5 && expectedCr <= 10) ? 14 : ((expectedCr >= 11 && expectedCr <= 16) ? 21 : ((expectedCr >= 17) ? 28 : 0))))'},
 ];
 const {session,rows}=fixture(values);
 expect(session.prepared.summary).toMatchObject({rows:6,verifiedRows:6,expressionReady:6,unsupportedFields:0});
 for(const [index,row] of rows.entries()){
  const feature=session.prepared.features[index];
  const editionReview={featureFingerprint:feature.fingerprint,rulesEra:'2014',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
  for(const expectedCr of [0,4,5,10,11,16,17,30]){
   const parameters={expectedCr,hp:103.5,hpActual:71,trait:3};
   const request={schemaVersion:'dnd-upstream-creature-feature-request.v1',contextFingerprint:session.prepared.fingerprint,coordinate:row.coordinate,rulesEra:'2014',parameters};
   const result=session.evaluate({...request,editionReview});
   const expected=Object.fromEntries(Object.entries(values[index]).filter(([k])=>k!=='hasNumberParam').map(([k,v])=>[k,expectedCreatureFeatureDelta(v,parameters)]));
   expect(result).toMatchObject({status:'contextSatisfied',deltas:expected,writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false});
   expect(session.evaluate(request).reason).toBe('editionReviewPending');
   expect(session.evaluate({...request,editionReview:{...editionReview,compatible:false}}).reason).toBe('editionDeclined');
  }
 }
});
test('unreviewed syntax, missing inputs, stale review and incomplete evidence fail closed',()=>{
 const {session,inputs,body,rows}=fixture([{hp:'trait*3',hasNumberParam:true},{hp:'hp + 1'},{hp:'trait*3'}]);
 const feature=session.prepared.features[0];
 const editionReview={featureFingerprint:feature.fingerprint,rulesEra:'2024',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 const request={schemaVersion:'dnd-upstream-creature-feature-request.v1',contextFingerprint:session.prepared.fingerprint,coordinate:rows[0].coordinate,rulesEra:'2024',parameters:{}};
 expect(session.evaluate({...request,editionReview}).reason).toBe('parameterPending');
 expect(session.evaluate({...request,parameters:{trait:0},editionReview}).deltas).toEqual({hp:0});
 expect(session.evaluate({...request,parameters:{trait:Number.MAX_SAFE_INTEGER},editionReview}).reason).toBe('resultOutOfRange');
 expect(()=>session.evaluate({...request,parameters:{trait:-1},editionReview})).toThrow('functionalCreatureFeatureParameterInvalid');
 expect(()=>session.evaluate({...request,editionReview:{...editionReview,featureFingerprint:'stale'}})).toThrow('functionalCreatureFeatureEditionReviewMismatch');
 for(const i of [1,2]){
  expect(session.evaluate({...request,coordinate:rows[i].coordinate,editionReview:{...editionReview,featureFingerprint:session.prepared.features[i].fingerprint}}).reason).toBe('expressionUnsupported');
 }
 expect(()=>createCreatureFeatureSession(inputs,seal({...body,records:body.records.slice(0,1)}))).toThrow('functionalCreatureFeatureCoverageMismatch');
 for(const invalid of ['h p','1 0','trait;3','Math.random()','hp + 1','trait*4','hp.constructor'])expect(parseCreatureFeatureExpression('hp',invalid)).toBeNull();
 expect(parseCreatureFeatureExpression('attackBonus','hp')).toBeNull();
 expect(parseCreatureFeatureExpression('hp','trait * 3')).not.toBeNull();
});
test('composition follows physical order with current HP, fixed actual HP and final rounding',()=>{
 const {inputs,body,rows}=fixture([{hp:'trait*3',hasNumberParam:true},{hp:'hp',attackBonus:'4'},{dpr:'hpActual * 0.33'},{hp:'Math.floor((expectedCr <= 10) ? hp * 0.25 : 0)'},{dpr:'hpActual * 0.33'}]);
 const {createCreatureFeatureCompositionSession}=require('../../scripts/5etools/functional-creature-feature-composition');
 const {expectedCreatureFeatureComposition}=require('../../scripts/5etools/functional-creature-feature-oracle');
 const session=createCreatureFeatureCompositionSession(inputs,seal(body));
 const featureSession=createCreatureFeatureSession(inputs,seal(body));
 const rulesEra='2014',contextFingerprint=session.prepared.fingerprint;
 const review={rulesEra,compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 const policyReview={...review,contextFingerprint,policyFingerprint:session.prepared.policy.fingerprint};
 const selections=rows.map((r,i)=>({coordinate:r.coordinate,...(i===0?{trait:3}:{}),editionReview:{...review,featureFingerprint:featureSession.prepared.features[i].fingerprint}}));
 const request={schemaVersion:'dnd-upstream-creature-feature-composition-request.v1',contextFingerprint,rulesEra,expectedCr:10,attackMode:'attackBonus',base:{hp:100.5,hpActual:71,ac:12,dpr:10,attackBonus:-1},selections:[...selections].reverse(),policyReview};
 const result=session.evaluate(request);
 expect(result).toMatchObject({status:'contextSatisfied',effective:{hp:273,ac:12,dpr:56,attackBonus:3},writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false});
 expect(result.steps.map((s:any)=>s.coordinate)).toEqual(rows.map(r=>r.coordinate));
 const selected=rows.map((r,i)=>({value:r.value,trait:i===0?3:undefined}));
 expect(result.effective).toEqual(expectedCreatureFeatureComposition(request.base,10,'attackBonus',selected));
 const save={...request,attackMode:'saveDc',base:{hp:100.5,hpActual:71,ac:12,dpr:10,saveDc:14}};
 expect(session.evaluate(save)).toMatchObject({effective:{hp:273,ac:12,dpr:56,saveDc:14},steps:[{}, {attackBonusSuppressed:true},{},{},{}]});
 expect(session.evaluate({...request,selections:[]}).effective).toEqual({hp:100,ac:12,dpr:10,attackBonus:-1});
 expect(session.evaluate(Object.fromEntries(Object.entries(request).filter(([k])=>k!=='policyReview'))).reason).toBe('compositionPolicyPending');
 expect(session.evaluate({...request,policyReview:{...policyReview,compatible:false}}).reason).toBe('compositionPolicyDeclined');
 expect(()=>session.evaluate({...request,policyReview:{...policyReview,contextFingerprint:'stale'}})).toThrow('functionalCreatureCompositionPolicyMismatch');
 expect(()=>session.evaluate({...request,selections:[selections[0],selections[0]]})).toThrow('functionalCreatureCompositionSelectionInvalid');
 const pending=session.evaluate({...request,selections:[selections[0],{coordinate:rows[1].coordinate}]});
 expect(pending.reason).toBe('editionReviewPending');expect(pending.effective).toBeUndefined();expect(pending.steps).toBeUndefined();
 const missing=session.evaluate({...request,selections:[{coordinate:selections[0].coordinate,editionReview:selections[0].editionReview}]});
 expect(missing.reason).toBe('parameterPending');expect(missing.effective).toBeUndefined();
 const overflow=session.evaluate({...request,base:{...request.base,hp:Number.MAX_SAFE_INTEGER},selections:[selections[1]]});
 expect(overflow.reason).toBe('compositionResultOutOfRange');expect(overflow.effective).toBeUndefined();
});
export {};
