'use strict';
// Hypothetical context only. The caller supplies verified possession/selection
// facts; this module never chooses blocks, resolves prerequisites or casts.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const era=v=>['2014','2024'].includes(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const level=v=>Number.isSafeInteger(v)&&v>=1&&v<=20;
const modes=['innate','known','prepared','expanded'];
const ownerKinds=['subclass','feat','optionalfeature','background','race'];
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const recordId=r=>JSON.stringify([r.spellId,r.reversePath]);
function createAlternativeSpellContextSession(report,rawReport){
 const {fingerprint,...body}=report;
 assert(report.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&digest(body)===fingerprint&&report.runtimeEligible===false&&report.executable===false&&report.semanticClosure==='notEstablished','functionalAlternativeContextBindingMismatch');
 const forward=report.alternativeSpellForward,reverse=report.mainAlternativeSpellLinks;
 assert(forward?.grantAuthorized===false&&forward.runtimeEligible===false&&forward.records.length===forward.summary.declarations&&reverse.records.length===forward.records.length,'functionalAlternativeContextReportInvalid');
 const byId=new Map(),reverseById=new Map();
 for(const r of reverse.records){const id=JSON.stringify([r.spellId,r.path]);assert(!reverseById.has(id),'functionalAlternativeContextDuplicateReverse');reverseById.set(id,r);}
 for(const r of forward.records){
  const id=recordId(r),rev=reverseById.get(id);
  assert(!byId.has(id)&&rev&&digest(rev)===r.reverseFingerprint&&r.ownerId===(rev.ownerId??null)&&r.grantAuthorized===false&&r.runtimeEligible===false,'functionalAlternativeContextWitnessMismatch');
  byId.set(id,JSON.parse(JSON.stringify(r)));
 }
 const policy=rawReport?require('./functional-alternative-spell-policy').createAlternativeSpellPolicySession(report,rawReport):null;
 const policyRows=new Map((policy?.prepared.worksheet.records??[]).map(r=>[r.id,r]));
 const selectorModule=require('./functional-spell-selector-context'),selectorGroups=rawReport?selectorModule.buildSelectorContextGroups(report,rawReport):null;
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-alternative-spell-context-request.v1'&&request.reportFingerprint===fingerprint&&era(request.rulesEra)&&typeof request.ownerInventoryComplete==='boolean'&&Array.isArray(request.ownerInstances)&&Array.isArray(request.links),'functionalAlternativeContextRequestInvalid');
  assert(request.policyDecisions===undefined||policy,'functionalAlternativeContextPolicyMissing');
  const dispositions=request.policyDecisions?new Map(policy.apply(request.policyDecisions).records.map(r=>[r.id,r.decision])):new Map();
  const instances=new Map();
  for(const i of request.ownerInstances){
   assert(text(i?.instanceId)&&text(i.ownerId)&&ownerKinds.includes(i.ownerKind)&&era(i.rulesEra)&&!instances.has(i.instanceId)&&typeof i.entitlementConfirmed==='boolean'&&(i.level===undefined||level(i.level))&&(i.levelBasis===undefined||['class','character'].includes(i.levelBasis))&&(i.levelBasisConfirmed===undefined||typeof i.levelBasisConfirmed==='boolean')&&(i.classId===undefined||text(i.classId))&&(i.activeBlockFingerprint===undefined||text(i.activeBlockFingerprint))&&(i.blockSelectionConfirmed===undefined||typeof i.blockSelectionConfirmed==='boolean'),'functionalAlternativeContextInstanceInvalid');
   assert(i.choiceSelections===undefined||Array.isArray(i.choiceSelections),'functionalAlternativeContextChoiceSelectionInvalid');
   const groups=new Set();
   for(const v of i.choiceSelections??[]){
    assert(text(v?.groupFingerprint)&&!groups.has(v.groupFingerprint)&&Array.isArray(v.selectedSpellIds)&&v.selectedSpellIds.every(text)&&new Set(v.selectedSpellIds).size===v.selectedSpellIds.length&&typeof v.confirmed==='boolean','functionalAlternativeContextChoiceSelectionInvalid');
    groups.add(v.groupFingerprint);
   }
   selectorModule.validateSelectorScopes(i.selectorScopes);
   instances.set(i.instanceId,i);
  }
  const seen=new Set(),results=[],summary={requested:0,contextSatisfied:0,contextNotSatisfied:0,contextPending:0,byMode:{},byReason:{}};
  for(const q of request.links){
   const r=byId.get(q?.recordId),k=JSON.stringify([q?.recordId,q?.instanceId,q?.witnessPath,q?.policyId,q?.selectorWitnessFingerprint]);
   assert(r&&q.recordFingerprint===digest(r)&&text(q.instanceId)&&!seen.has(k)&&(q.witnessPath===undefined||text(q.witnessPath)),'functionalAlternativeContextLinkMismatch');seen.add(k);
   const i=instances.get(q.instanceId),matches=r.witnesses.filter(w=>w.path===q.witnessPath);
   const p=q.policyId===undefined?null:policyRows.get(q.policyId);
   assert(q.policyId===undefined||p&&p.recordId===q.recordId&&p.recordFingerprint===q.recordFingerprint&&p.witnessPath===q.witnessPath,'functionalAlternativeContextPolicyLinkMismatch');
   const decision=p?dispositions.get(p.id):null;
   const allowed=decision?.disposition==='allowBoundedContext'&&decision.contextEra===request.rulesEra&&p.contextEra===request.rulesEra;
   const selector=q.selectorWitnessFingerprint===undefined?null:(r.selectorWitnesses??[]).find(w=>digest(w)===q.selectorWitnessFingerprint&&w.path===q.witnessPath);
   assert(q.selectorWitnessFingerprint===undefined||selector&&!p,'functionalAlternativeContextSelectorLinkMismatch');
   const selectorGroup=selector?selectorGroups?.lookup(r,selector):null;
   const selectorScope=selectorGroup?i?.selectorScopes?.find(v=>v.groupFingerprint===selectorGroup.groupFingerprint):null;
   const w=selector??(p?p.witness:matches.length===1?matches[0]:null),c=w?.context,b=w?.blockBinding,g=w?.choiceBinding;
   const choice=g?i?.choiceSelections?.find(v=>v.groupFingerprint===g.groupFingerprint):null;
   let reason,status='contextPending';
   if(!r.ownerId||!ownerKinds.includes(r.ownerKind))reason='ownerIdentityPending';
   else if(p&&decision?.disposition==='declineCompatibility'){status='contextNotSatisfied';reason='compatibilityDeclined';}
   else if(p&&!allowed)reason='relationshipPolicyPending';
   else if(!allowed&&(r.eraStatus!=='sameEra'||r.ownerEra!==request.rulesEra||r.spellEra!==request.rulesEra))reason='editionPolicyPending';
   else if(selector&&!selectorGroup)reason='selectorEvidencePending';
   else if(!selector&&(!w||!(w.status==='resolvedIdentity'||allowed&&['staticDefault','declaredDefaultRedirect'].includes(p?.kind)&&w.status==='defaultIdentityCandidate')||c?.choiceCandidate&&(!g||p)||w.qualifier))reason='explicitWitnessPending';
   else if(!b||!b.descriptorCompatible||!modes.includes(c?.additionType))reason='blockBindingPending';
   else if(!request.ownerInventoryComplete)reason='ownerInventoryIncomplete';
   else if(!i){status='contextNotSatisfied';reason='ownerInstanceAbsent';}
   else if(i.ownerId!==r.ownerId||i.ownerKind!==r.ownerKind){status='contextNotSatisfied';reason='ownerInstanceMismatch';}
   else if(i.rulesEra!==request.rulesEra)reason='ownerEditionPending';
   else if(!i.entitlementConfirmed)reason='ownerEntitlementPending';
   else if(r.ownerKind==='subclass'&&(!r.classId||!i.classId))reason='classIdentityPending';
   else if(r.ownerKind==='subclass'&&i.classId!==r.classId){status='contextNotSatisfied';reason='classIdentityMismatch';}
   else if(!i.blockSelectionConfirmed||!i.activeBlockFingerprint)reason='blockSelectionPending';
   else if(i.activeBlockFingerprint!==b.blockFingerprint){status='contextNotSatisfied';reason='blockSelectionMismatch';}
   // Interpret only numeric 1..20 level keys, with explicit caller
   // confirmation of the applicable level basis. Special keys are pending.
   else if(typeof c.levelKey!=='string'||!/^(?:[1-9]|1[0-9]|20)$/.test(c.levelKey))reason='levelExpressionPending';
   else if(!i.levelBasisConfirmed||!level(i.level)||i.levelBasis!==(r.ownerKind==='subclass'?'class':'character'))reason='levelBasisPending';
   else if(i.level<Number(c.levelKey)){status='contextNotSatisfied';reason='levelNotReached';}
   else if(selector)({status,reason}=selectorModule.evaluateSelectorScope(selectorGroup,selectorScope,r.spellId));
   else if(c.choiceCandidate&&(!choice||!choice.confirmed))reason='literalChoicePending';
   else if(c.choiceCandidate&&(choice.selectedSpellIds.length!==g.count||!choice.selectedSpellIds.every(id=>g.candidateSpellIds.includes(id)))){status='contextNotSatisfied';reason='literalChoiceInvalid';}
   else if(c.choiceCandidate&&!choice.selectedSpellIds.includes(r.spellId)){status='contextNotSatisfied';reason='literalChoiceNotSelected';}
   else{status='contextSatisfied';reason=c.choiceCandidate?'literalChoiceContextMatched':p?'reviewedAdditionalSpellContextMatched':'explicitAdditionalSpellContextMatched';}
   summary.requested++;summary[status]++;bump(summary.byReason,reason);
   bump(summary.byMode,modes.includes(c?.additionType)?c.additionType:'unresolved');
   results.push({recordId:q.recordId,recordFingerprint:q.recordFingerprint,instanceId:q.instanceId,witnessPath:q.witnessPath??null,policyId:q.policyId??null,choiceGroupFingerprint:g?.groupFingerprint??null,selectorGroupFingerprint:selectorGroup?.groupFingerprint??null,spellId:r.spellId,ownerId:r.ownerId,mode:c?.additionType??null,levelKey:c?.levelKey??null,rechargeType:c?.rechargeType??null,rechargeKey:c?.rechargeKey??null,status,reason,semanticClosure:'notEstablished',grantAuthorized:false,spellAccessAuthorized:false,preparationAuthorized:false,castAuthorized:false,writeAuthorized:false,runtimeEligible:false});
  }
  const out={schemaVersion:'dnd-upstream-alternative-spell-context-result.v1',reportFingerprint:fingerprint,requestFingerprint:digest(request),summary,results,scope:'hypotheticalExplicitAdditionalSpellContextOnly',semanticClosure:'notEstablished',grantAuthorized:false,spellAccessAuthorized:false,preparationAuthorized:false,castAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false};
  return {...out,fingerprint:digest(out)};
 }
 return {evaluate,selectorGroups:selectorGroups?.prepared};
}
module.exports={createAlternativeSpellContextSession,recordId};
