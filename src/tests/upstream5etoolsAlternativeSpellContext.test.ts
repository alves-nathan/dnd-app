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
