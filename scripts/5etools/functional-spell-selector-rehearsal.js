'use strict';
const {digest}=require('./integrated-review');
const {createAlternativeSpellContextSession,recordId}=require('./functional-alternative-spell-context');
const {syntheticLevelReview,syntheticSpellLevelEligibility}=require('./functional-spell-level-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function rehearseSelectorContexts(typed,raw){
 const session=createAlternativeSpellContextSession(typed,raw),prepared=session.selectorGroups,rows=new Map(typed.alternativeSpellForward.records.map(r=>[digest(r),r]));
 const summary={...prepared.summary,requested:0,contextSatisfied:0,contextPending:0,contextNotSatisfied:0,scopeUnknownRejected:0,invalidScopeRejected:0,reviewedConditions:{requested:0,contextSatisfied:0,contextPending:0,contextNotSatisfied:0},syntheticOnly:true};
 for(const rulesEra of ['2014','2024']){
  const ownerInstances=[],links=[],reviewedInstances=[],reviewedLinks=[];
  for(const group of prepared.records){
   if(group.ownerEra!==rulesEra)continue;
   const eligible=group.candidates.map(c=>c.spellId);
   for(const c of group.candidates){
    const r=rows.get(c.forwardFingerprint),w=r?.selectorWitnesses.find(w=>digest(w)===c.witnessFingerprint);
    assert(r&&w,'functionalSelectorRehearsalWitnessMissing');
    const instanceId=JSON.stringify([group.groupId,c.spellId]);
    const selected=group.selector.mode==='all'?eligible:[c.spellId,...eligible.filter(id=>id!==c.spellId)].slice(0,group.selector.count??0);
    const scope={groupFingerprint:group.groupFingerprint,eligibleSpellIds:eligible,selectedSpellIds:selected,confirmed:true,reviewer:'disposable-ci-fixture',reason:'synthetic reviewed subset',ruleReference:'fixture-only'};
    ownerInstances.push({instanceId,ownerId:r.ownerId,ownerKind:r.ownerKind,rulesEra,entitlementConfirmed:true,level:20,levelBasis:r.ownerKind==='subclass'?'class':'character',levelBasisConfirmed:true,...(r.classId?{classId:r.classId}:{}),activeBlockFingerprint:group.blockFingerprint,blockSelectionConfirmed:true,selectorScopes:[scope]});
    links.push({recordId:recordId(r),recordFingerprint:c.forwardFingerprint,instanceId,witnessPath:w.path,selectorWitnessFingerprint:c.witnessFingerprint});
    // The count of one is only a disposable fixture for missing counts.
    // It is not a proposed or persisted default.
    const review=syntheticLevelReview(w,rulesEra),reviewedScope=group.selector.mode==='choose'&&group.selector.count===null?{...scope,reviewedCount:1,selectedSpellIds:[c.spellId]}:scope;
    const instance=ownerInstances[ownerInstances.length-1];
    reviewedInstances.push({...instance,selectorScopes:[reviewedScope],...(review?.interpretation==='spellLevelEligibility'&&(r.ownerKind!=='subclass'||r.classId)?{spellLevelEligibility:syntheticSpellLevelEligibility(instance)}:{})});
    reviewedLinks.push({...links[links.length-1],...(review?{levelReview:review}:{})});
   }
  }
  const request={schemaVersion:'dnd-upstream-alternative-spell-context-request.v1',reportFingerprint:typed.fingerprint,rulesEra,ownerInventoryComplete:true,ownerInstances,links};
  const positive=session.evaluate(request);
  assert(positive.summary.requested===links.length&&positive.summary.contextNotSatisfied===0&&positive.grantAuthorized===false&&positive.castAuthorized===false&&positive.writeAuthorized===false&&positive.results.filter(r=>r.status==='contextSatisfied').every(r=>r.reason==='reviewedBoundedSelectorContextMatched'),'functionalSelectorRehearsalPositiveMismatch');
  for(const k of ['requested','contextSatisfied','contextPending','contextNotSatisfied'])summary[k]+=positive.summary[k];
  const satisfied=new Set(positive.results.filter(r=>r.status==='contextSatisfied').map(r=>r.instanceId));
  const selectedLinks=links.filter(q=>satisfied.has(q.instanceId)),selectedInstances=ownerInstances.filter(i=>satisfied.has(i.instanceId));
  const unknown=session.evaluate({...request,links:selectedLinks,ownerInstances:selectedInstances.map(i=>({...i,selectorScopes:[]}))});
  const invalid=session.evaluate({...request,links:selectedLinks,ownerInstances:selectedInstances.map(i=>({...i,selectorScopes:i.selectorScopes.map(s=>({...s,eligibleSpellIds:['fixture-outside-candidate-scope'],selectedSpellIds:['fixture-outside-candidate-scope']}))}))});
  assert(unknown.summary.contextPending===selectedLinks.length&&unknown.results.every(r=>r.reason==='selectorScopePending')&&invalid.summary.contextNotSatisfied===selectedLinks.length&&invalid.results.every(r=>r.reason==='selectorScopeInvalid')&&unknown.grantAuthorized===false&&invalid.grantAuthorized===false,'functionalSelectorRehearsalNegativeMismatch');
  summary.scopeUnknownRejected+=selectedLinks.length;summary.invalidScopeRejected+=selectedLinks.length;
  const reviewed=session.evaluate({...request,ownerInstances:reviewedInstances,links:reviewedLinks});
  assert(reviewed.summary.requested===links.length&&reviewed.summary.contextNotSatisfied===0&&reviewed.summary.contextSatisfied>=positive.summary.contextSatisfied&&reviewed.grantAuthorized===false&&reviewed.castAuthorized===false&&reviewed.writeAuthorized===false,'functionalSelectorRehearsalReviewedConditionsMismatch');
  for(const k of ['requested','contextSatisfied','contextPending','contextNotSatisfied'])summary.reviewedConditions[k]+=reviewed.summary[k];
 }
 assert(summary.requested===summary.eligible&&summary.contextSatisfied+summary.contextPending===summary.requested,'functionalSelectorRehearsalCoverageMismatch');
 return summary;
}
module.exports={rehearseSelectorContexts};
