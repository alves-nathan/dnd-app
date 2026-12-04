const {digest}=require('../../scripts/5etools/integrated-review');
const {createAlternativeSpellContextSession,recordId}=require('../../scripts/5etools/functional-alternative-spell-context');
function fixture(){
 const reverse={spellId:'spell',ownerId:'sub',path:['subclass','FIX','Class','SUP','Sub']};
 const r={spellId:'spell',ownerId:'sub',ownerKind:'subclass',classId:'class',ownerEra:'2024',spellEra:'2024',eraStatus:'sameEra',reversePath:reverse.path,reverseFingerprint:digest(reverse),grantAuthorized:false,runtimeEligible:false,witnesses:[{path:'/additionalSpells/0/prepared/3/0',status:'resolvedIdentity',context:{block:0,additionType:'prepared',levelKey:'3'},blockBinding:{blockFingerprint:'block',blockCount:1,descriptorCompatible:true}}]};
 const body={schemaVersion:'dnd-upstream-typed-dependency-report.v1',semanticClosure:'notEstablished',runtimeEligible:false,executable:false,mainAlternativeSpellLinks:{records:[reverse]},alternativeSpellForward:{records:[r],summary:{declarations:1},grantAuthorized:false,runtimeEligible:false}};
 const report={...body,fingerprint:digest(body)};
 const instance={instanceId:'i',ownerId:'sub',ownerKind:'subclass',classId:'class',rulesEra:'2024',entitlementConfirmed:true,level:3,levelBasis:'class',levelBasisConfirmed:true,blockSelectionConfirmed:true,activeBlockFingerprint:'block'};
 const request={schemaVersion:'dnd-upstream-alternative-spell-context-request.v1',reportFingerprint:report.fingerprint,rulesEra:'2024',ownerInventoryComplete:true,ownerInstances:[instance],links:[{recordId:recordId(r),recordFingerprint:digest(r),instanceId:'i',witnessPath:r.witnesses[0].path}]};
 return {report,request,instance};
}
test('evaluates bounded additional spell context without authorizing access or preparation',()=>{
 const {report,request,instance}=fixture(),session=createAlternativeSpellContextSession(report);
 expect(session.evaluate(request)).toMatchObject({summary:{contextSatisfied:1,byMode:{prepared:1}},grantAuthorized:false,preparationAuthorized:false,castAuthorized:false,runtimeEligible:false});
 const withInstance=(v:any)=>session.evaluate({...request,ownerInstances:[{...instance,...v}]}).summary.byReason;
 expect(withInstance({level:2})).toEqual({levelNotReached:1});
 expect(withInstance({levelBasis:'character'})).toEqual({levelBasisPending:1});
 expect(withInstance({classId:'other'})).toEqual({classIdentityMismatch:1});
 expect(withInstance({blockSelectionConfirmed:false})).toEqual({blockSelectionPending:1});
 expect(withInstance({activeBlockFingerprint:'other'})).toEqual({blockSelectionMismatch:1});
 expect(withInstance({entitlementConfirmed:false})).toEqual({ownerEntitlementPending:1});
 expect(session.evaluate({...request,ownerInstances:[]}).summary.byReason).toEqual({ownerInstanceAbsent:1});
 expect(()=>session.evaluate({...request,links:[{...request.links[0],recordFingerprint:'bad'}]})).toThrow('functionalAlternativeContextLinkMismatch');
});
export {};

test('rehearses all witnesses and independent negative contexts without treating fixture selection as approval',()=>{
 const {rehearseAlternativeSpellContext}=require('../../scripts/5etools/functional-alternative-spell-rehearsal');
 const {report}=fixture();
 const {fingerprint,...body}=report;
 const base=body.alternativeSpellForward.records[0];
 const reverse={spellId:'unresolved',ownerId:'sub',path:['subclass','FIX','Class','SUP','Sub']};
 const unresolved={...base,spellId:'unresolved',reverseFingerprint:digest(reverse),reversePath:reverse.path,witnesses:[]};
 const choiceReverse={...reverse,spellId:'choice'};
 const choice={...base,spellId:'choice',reverseFingerprint:digest(choiceReverse),reversePath:choiceReverse.path,witnesses:base.witnesses.map(w=>({...w,context:{...w.context,choiceCandidate:true}}))};
 const mixedReverse={...reverse,spellId:'mixed'};
 const mixed={...base,spellId:'mixed',reverseFingerprint:digest(mixedReverse),reversePath:mixedReverse.path,spellEra:'2014',eraStatus:'mixedEra'};
 const next={...body,mainAlternativeSpellLinks:{records:[...body.mainAlternativeSpellLinks.records,reverse,choiceReverse,mixedReverse]},alternativeSpellForward:{...body.alternativeSpellForward,summary:{declarations:4},records:[base,unresolved,choice,mixed]}};
 const r=rehearseAlternativeSpellContext({...next,fingerprint:digest(next)});
 expect(r.summary).toMatchObject({declarations:4,witnesses:3,withoutWitness:1,requested:4,contextSatisfied:1,contextPending:3,contextNotSatisfied:0,byReason:{explicitAdditionalSpellContextMatched:1,explicitWitnessPending:2,editionPolicyPending:1},negativeChecks:{ownerAbsent:1,wrongOwner:1,entitlementUnknown:1,blockUnknown:1,wrongBlock:1,levelBasisUnknown:1,belowLevel:1,wrongClass:1},syntheticOnly:true});
});

test('requires confirmed literal choices and exact cardinality without granting spells',()=>{
 const {report,request,instance}=fixture();
 const {fingerprint,...body}=report;
 const base=body.alternativeSpellForward.records[0];
 const group={ownerId:'sub',groupPath:'/fixture',rawFingerprint:'fixture',count:1,candidateSpellIds:['spell','other']};
 const binding={...group,groupFingerprint:digest(group)};
 const row={...base,witnesses:base.witnesses.map(w=>({...w,context:{...w.context,choiceCandidate:true},choiceBinding:binding}))};
 const next={...body,alternativeSpellForward:{...body.alternativeSpellForward,records:[row]}};
 const sealed={...next,fingerprint:digest(next)},session=createAlternativeSpellContextSession(sealed);
 const req={...request,reportFingerprint:sealed.fingerprint,links:[{...request.links[0],recordFingerprint:digest(row)}]};
 const choose=(selectedSpellIds:string[],confirmed=true)=>session.evaluate({...req,ownerInstances:[{...instance,choiceSelections:[{groupFingerprint:binding.groupFingerprint,selectedSpellIds,confirmed}]}]});
 expect(session.evaluate(req).summary.byReason).toEqual({literalChoicePending:1});
 expect(choose(['spell'],false).summary.byReason).toEqual({literalChoicePending:1});
 expect(choose(['spell','other']).summary.byReason).toEqual({literalChoiceInvalid:1});
 expect(choose(['invalid']).summary.byReason).toEqual({literalChoiceInvalid:1});
 expect(choose(['other']).summary.byReason).toEqual({literalChoiceNotSelected:1});
 expect(choose(['spell'])).toMatchObject({summary:{contextSatisfied:1,byReason:{literalChoiceContextMatched:1}},grantAuthorized:false,castAuthorized:false});
 expect(()=>choose(['spell','spell'])).toThrow('functionalAlternativeContextChoiceSelectionInvalid');
});

test('special level interpretations require exact reviewed witness and independent spell level eligibility',()=>{
 const {report,request,instance}=fixture();
 const {fingerprint,...body}=report,base=body.alternativeSpellForward.records[0];
 for(const key of ['_','s3']){
  const w={...base.witnesses[0],context:{...base.witnesses[0].context,levelKey:key}};
  const row={...base,witnesses:[w]},next={...body,alternativeSpellForward:{...body.alternativeSpellForward,records:[row]}};
  const sealed={...next,fingerprint:digest(next)},session=createAlternativeSpellContextSession(sealed);
  const req={...request,reportFingerprint:sealed.fingerprint,links:[{...request.links[0],recordFingerprint:digest(row)}]};
  expect(session.evaluate(req).summary.byReason).toEqual({levelExpressionPending:1});
  const review={witnessFingerprint:digest(w),levelKey:key,contextEra:'2024',interpretation:key==='_'?'noAdditionalLevelThreshold':'spellLevelEligibility',reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
  const reviewed={...req,links:[{...req.links[0],levelReview:review}]};
  expect(()=>session.evaluate({...reviewed,links:[{...reviewed.links[0],levelReview:{...review,witnessFingerprint:'other'}}]})).toThrow('functionalSpellLevelReviewBindingMismatch');
  if(key==='_')expect(session.evaluate(reviewed).summary.contextSatisfied).toBe(1);
  else{
   expect(session.evaluate(reviewed).summary.byReason).toEqual({spellLevelEligibilityPending:1});
   const run=(maximum:number,classId='class')=>session.evaluate({...reviewed,ownerInstances:[{...instance,spellLevelEligibility:{maximum,basis:'class',classId,confirmed:true}}]});
   expect(run(2).summary.byReason).toEqual({spellLevelThresholdNotReached:1});
   expect(run(3,'other').summary.byReason).toEqual({spellLevelEligibilityPending:1});
   expect(run(3)).toMatchObject({summary:{contextSatisfied:1},grantAuthorized:false,castAuthorized:false});
  }
 }
});
