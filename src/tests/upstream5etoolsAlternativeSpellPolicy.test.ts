const {digest}=require('../../scripts/5etools/integrated-review');
const {createAlternativeSpellPolicySession}=require('../../scripts/5etools/functional-alternative-spell-policy');
const {createAlternativeSpellContextSession}=require('../../scripts/5etools/functional-alternative-spell-context');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
test('requires a fingerprint-bound directional decision for a direct mixed or migrated grant context',()=>{
 const path=['feat','FIX','Fixture'],ownerId='owner',w:any={path:'/fixture',rawFingerprint:'uid',status:'resolvedIdentity',context:{additionType:'known',levelKey:'3'},blockBinding:{blockFingerprint:'block',descriptorCompatible:true}};
 const rev=(spellId:string)=>({spellId,ownerId,path,witnessFingerprint:'descriptor'});
 const old=rev('old'),next=rev('new');
 const common={ownerId,ownerKind:'feat',ownerEra:'2014',reversePath:path,grantAuthorized:false,runtimeEligible:false};
 const a={...common,spellId:'old',spellEra:'2014',eraStatus:'sameEra',reverseFingerprint:digest(old),status:'explicitUidWitness',witnesses:[w]};
 const b={...common,spellId:'new',spellEra:'2024',eraStatus:'mixedEra',reverseFingerprint:digest(next),status:'selectorOrMigrationPending',witnesses:[]};
 const mixed=rev('mixed'),c={...common,spellId:'mixed',spellEra:'2024',eraStatus:'mixedEra',reverseFingerprint:digest(mixed),status:'explicitUidWitness',witnesses:[w]};
 const typed=seal({schemaVersion:'dnd-upstream-typed-dependency-report.v1',semanticClosure:'notEstablished',runtimeEligible:false,executable:false,mainAlternativeSpellLinks:{records:[old,next,mixed]},alternativeSpellForward:{summary:{declarations:3},records:[a,b,c],grantAuthorized:false,runtimeEligible:false}});
 const redirect={status:'qualifiedRedirectVerified',source:{itemId:'old',rulesEra:'2014'},target:{itemId:'new',rulesEra:'2024'}};
 const reference={ownerId,path:w.path,rawFingerprint:w.rawFingerprint,context:w.context,sourceReferenceStatus:'resolvedIdentity',redirectFingerprint:digest(redirect),sourceId:'old',targetId:'new',status:'redirectWitnessBound'};
 const raw=seal({schemaVersion:'dnd-upstream-functional-raw-dependencies.v1',typedDependencies:typed.fingerprint,runtimeEligible:false,executable:false,spellRedirectEvidence:{records:[redirect],references:[reference],reverseWitnesses:[{forwardFingerprint:digest(b),spellId:'new',ownerId,witnessFingerprints:[digest(reference)],status:'declaredMigrationCorroborated'}]}});
 const policy=createAlternativeSpellPolicySession(typed,raw),{worksheet,decisionsTemplate}=policy.prepared;
 expect(worksheet.summary).toEqual({eligible:2,directMixedEra:1,declaredRedirect:1,staticDefault:0,declaredDefaultRedirect:0});
 const row=worksheet.records.find((r:any)=>r.kind==='declaredRedirect');
 const d=decisionsTemplate.decisions.find((x:any)=>x.id===row.id);
 const allow={...d,disposition:'allowBoundedContext',contextEra:'2014',reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 const decisions={...decisionsTemplate,decisions:[allow]};
 const session=createAlternativeSpellContextSession(typed,raw);
 const request={schemaVersion:'dnd-upstream-alternative-spell-context-request.v1',reportFingerprint:typed.fingerprint,rulesEra:'2014',ownerInventoryComplete:true,ownerInstances:[{instanceId:'i',ownerId,ownerKind:'feat',rulesEra:'2014',entitlementConfirmed:true,level:3,levelBasis:'character',levelBasisConfirmed:true,activeBlockFingerprint:'block',blockSelectionConfirmed:true}],links:[{recordId:row.recordId,recordFingerprint:row.recordFingerprint,instanceId:'i',witnessPath:row.witnessPath,policyId:row.id}]};
 expect(session.evaluate(request).summary.byReason).toEqual({relationshipPolicyPending:1});
 expect(session.evaluate({...request,policyDecisions:decisions})).toMatchObject({summary:{contextSatisfied:1,byReason:{reviewedAdditionalSpellContextMatched:1}},castAuthorized:false,grantAuthorized:false});
 expect(session.evaluate({...request,policyDecisions:{...decisions,decisions:[{...allow,disposition:'declineCompatibility',contextEra:null}]}}).summary.byReason).toEqual({compatibilityDeclined:1});
 expect(()=>policy.apply({...decisions,decisions:[{...allow,contextEra:'2024'}]})).toThrow('functionalAlternativePolicyDispositionInvalid');
 expect(()=>session.evaluate({...request,links:[{...request.links[0],witnessPath:'/other'}]})).toThrow('functionalAlternativeContextPolicyLinkMismatch');
});
export {};

test('reviews independently corroborated defaults and rejects simultaneous original and redirected choices',()=>{
 const path=['feat','FIX','Fixture'],ownerId='owner',w={path:'/fixture',rawFingerprint:'uid',status:'defaultIdentityCandidate',context:{additionType:'known',levelKey:'3'},blockBinding:{blockFingerprint:'block',descriptorCompatible:true}};
 const old={spellId:'old',ownerId,path,witnessFingerprint:'descriptor'},next={...old,spellId:'new'};
 const common={ownerId,ownerKind:'feat',ownerEra:'2014',reversePath:path,grantAuthorized:false,runtimeEligible:false};
 const a={...common,spellId:'old',spellEra:'2014',eraStatus:'sameEra',reverseFingerprint:digest(old),status:'defaultUidCandidate',witnesses:[w]};
 const b={...common,spellId:'new',spellEra:'2024',eraStatus:'mixedEra',reverseFingerprint:digest(next),status:'selectorOrMigrationPending',witnesses:[]};
 const typed=seal({schemaVersion:'dnd-upstream-typed-dependency-report.v1',semanticClosure:'notEstablished',runtimeEligible:false,executable:false,mainAlternativeSpellLinks:{records:[old,next]},alternativeSpellForward:{summary:{declarations:2},records:[a,b],grantAuthorized:false,runtimeEligible:false}});
 const redirect={status:'qualifiedRedirectVerified',source:{itemId:'old',rulesEra:'2014'},target:{itemId:'new',rulesEra:'2024'}};
 const reference={ownerId,path:w.path,rawFingerprint:w.rawFingerprint,context:w.context,sourceReferenceStatus:'defaultIdentityCandidate',redirectFingerprint:digest(redirect),sourceId:'old',targetId:'new',status:'redirectWitnessBound'};
 const evidence={spellId:'old',ownerId,forwardFingerprint:digest(a),status:'staticDefaultCorroborated',effectiveRedirect:'notEstablished',runtimeEligible:false,witnesses:[{path:w.path,witnessFingerprint:digest(w),status:'staticDefaultCorroborated'}]};
 const body={schemaVersion:'dnd-upstream-functional-raw-dependencies.v1',typedDependencies:typed.fingerprint,runtimeEligible:false,executable:false,spellRedirectEvidence:{records:[redirect],references:[reference],reverseWitnesses:[{forwardFingerprint:digest(b),spellId:'new',ownerId,witnessFingerprints:[digest(reference)],status:'declaredMigrationCorroborated'}]},alternativeSpellReadback:{defaults:[evidence]}};
 const raw=seal(body),policy=createAlternativeSpellPolicySession(typed,raw),{worksheet,decisionsTemplate}=policy.prepared;
 expect(worksheet.summary).toMatchObject({eligible:2,staticDefault:1,declaredDefaultRedirect:1});
 const allowed=decisionsTemplate.decisions.map((d:any)=>({...d,disposition:'allowBoundedContext',contextEra:'2014',reviewer:'fixture',reason:'fixture',ruleReference:'fixture'}));
 expect(()=>policy.apply({...decisionsTemplate,decisions:allowed})).toThrow('functionalAlternativePolicyConflictingSelection');
 const session=createAlternativeSpellContextSession(typed,raw);
 for(const row of worksheet.records){
  const request={schemaVersion:'dnd-upstream-alternative-spell-context-request.v1',reportFingerprint:typed.fingerprint,rulesEra:'2014',ownerInventoryComplete:true,ownerInstances:[{instanceId:'i',ownerId,ownerKind:'feat',rulesEra:'2014',entitlementConfirmed:true,level:3,levelBasis:'character',levelBasisConfirmed:true,activeBlockFingerprint:'block',blockSelectionConfirmed:true}],links:[{recordId:row.recordId,recordFingerprint:row.recordFingerprint,instanceId:'i',witnessPath:row.witnessPath,policyId:row.id}]};
  expect(session.evaluate(request).summary.byReason).toEqual({relationshipPolicyPending:1});
  expect(session.evaluate({...request,policyDecisions:{...decisionsTemplate,decisions:allowed.filter((d:any)=>d.id===row.id)}})).toMatchObject({summary:{contextSatisfied:1},grantAuthorized:false,castAuthorized:false});
 }
 expect(createAlternativeSpellPolicySession(typed,seal({...body,alternativeSpellReadback:{defaults:[]}})).prepared.worksheet.summary.eligible).toBe(0);
});
