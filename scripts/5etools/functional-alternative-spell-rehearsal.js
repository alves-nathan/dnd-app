'use strict';
// Disposable per-witness instances: never an actual character or approval.
const {digest}=require('./integrated-review');
const {createAlternativeSpellContextSession,recordId}=require('./functional-alternative-spell-context');
const {syntheticLevelReview,syntheticSpellLevelEligibility}=require('./functional-spell-level-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const era=v=>['2014','2024'].includes(v);
const ownerKinds=['subclass','feat','optionalfeature','background','race'];
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function rehearseAlternativeSpellContext(report){
 const session=createAlternativeSpellContextSession(report),rows=report.alternativeSpellForward.records;
 const summary={declarations:rows.length,witnesses:0,withoutWitness:0,requested:0,contextSatisfied:0,contextPending:0,contextNotSatisfied:0,byReason:{},byMode:{},byForwardStatus:{},bySpecialLevelShape:{},reviewedSpecialLevels:{requested:0,contextSatisfied:0,contextPending:0,contextNotSatisfied:0},literalChoiceChecks:{bound:0,contextSatisfied:0,contextPending:0,invalidRejected:0},negativeChecks:{},syntheticOnly:true};
 for(const r of rows){summary.witnesses+=r.witnesses.length;if(!r.witnesses.length)summary.withoutWitness++;bump(summary.byForwardStatus,r.status??'unclassified');}
 const eras=[];
 const flags=['grantAuthorized','spellAccessAuthorized','preparationAuthorized','castAuthorized','writeAuthorized','runtimeEligible'];
 function check(result,links){
  assert(result.summary.requested===links.length&&result.summary.contextSatisfied+result.summary.contextPending+result.summary.contextNotSatisfied===links.length&&result.results.length===links.length&&result.executable===false&&flags.every(k=>result[k]===false)&&result.results.every(r=>flags.every(k=>r[k]===false)),'functionalAlternativeRehearsalAuthorizationMismatch');
 }
 for(const rulesEra of ['2014','2024']){
  const instances=[],links=[],byInstance=new Map(),expected=new Map();
  for(const r of rows){
   if((era(r.ownerEra)?r.ownerEra:'2014')!==rulesEra)continue;
   for(const w of r.witnesses.length?r.witnesses:[null]){
    const id=recordId(r),instanceId=JSON.stringify([id,w?.path??null]),c=w?.context,b=w?.blockBinding;
    const link={recordId:id,recordFingerprint:digest(r),instanceId,...(w?{witnessPath:w.path}:{})};
    links.push(link);
    if(!r.ownerId||!ownerKinds.includes(r.ownerKind))continue;
    const instance={instanceId,ownerId:r.ownerId,ownerKind:r.ownerKind,rulesEra,entitlementConfirmed:true,level:20,levelBasis:r.ownerKind==='subclass'?'class':'character',levelBasisConfirmed:true,...(r.classId?{classId:r.classId}:{}),...(b?.blockFingerprint?{activeBlockFingerprint:b.blockFingerprint,blockSelectionConfirmed:true}:{})};
    instances.push(instance);byInstance.set(instanceId,instance);
    // Independent eligibility expectation for this fully populated fixture.
    if(r.eraStatus==='sameEra'&&r.spellEra===rulesEra&&r.ownerEra===rulesEra&&w?.status==='resolvedIdentity'&&!c?.choiceCandidate&&!w.qualifier&&b?.descriptorCompatible&&['innate','known','prepared','expanded'].includes(c?.additionType)&&typeof c.levelKey==='string'&&/^(?:[1-9]|1[0-9]|20)$/.test(c.levelKey)&&(r.ownerKind!=='subclass'||r.classId))expected.set(instanceId,Number(c.levelKey));
   }
  }
  const request={schemaVersion:'dnd-upstream-alternative-spell-context-request.v1',reportFingerprint:report.fingerprint,rulesEra,ownerInventoryComplete:true,ownerInstances:instances,links};
  const result=session.evaluate(request);check(result,links);
  assert(result.results.every(r=>(r.status==='contextSatisfied')===expected.has(r.instanceId)),'functionalAlternativeRehearsalExpectedContextMismatch');
  const linksByInstance=new Map(links.map(q=>[q.instanceId,q]));
  const forwardById=new Map(rows.map(r=>[recordId(r),r]));
  for(const resultRow of result.results){
   if(resultRow.reason!=='levelExpressionPending')continue;
   const q=linksByInstance.get(resultRow.instanceId),w=forwardById.get(q.recordId).witnesses.find(w=>w.path===q.witnessPath),key=w?.context?.levelKey;
   bump(summary.bySpecialLevelShape,key==='_'?'unqualified':typeof key==='string'&&/^s[0-9]+$/.test(key)?'spellLevel':typeof key==='string'&&/^c[0-9]+$/.test(key)?'prefixedC':'other');
  }
  const specialLinks=[],specialInstances=[];
  for(const row of result.results){
   if(row.reason!=='levelExpressionPending')continue;
   const q=linksByInstance.get(row.instanceId),w=forwardById.get(q.recordId).witnesses.find(w=>w.path===q.witnessPath),review=syntheticLevelReview(w,rulesEra),i=byInstance.get(q.instanceId);
   if(!review||!i)continue;
   specialLinks.push({...q,levelReview:review});specialInstances.push({...i,...(review.interpretation==='spellLevelEligibility'?{spellLevelEligibility:syntheticSpellLevelEligibility(i)}:{})});
  }
  const reviewed=session.evaluate({...request,links:specialLinks,ownerInstances:specialInstances});check(reviewed,specialLinks);
  assert(reviewed.summary.contextNotSatisfied===0,'functionalAlternativeRehearsalSpecialLevelMismatch');
  for(const k of ['requested','contextSatisfied','contextPending','contextNotSatisfied'])summary.reviewedSpecialLevels[k]+=reviewed.summary[k];
  assert(result.summary.contextNotSatisfied===0,'functionalAlternativeRehearsalUnexpectedDenial');
  for(const k of ['requested','contextSatisfied','contextPending','contextNotSatisfied'])summary[k]+=result.summary[k];
  for(const k of ['byReason','byMode'])for(const [key,count] of Object.entries(result.summary[k]))summary[k][key]=(summary[k][key]??0)+count;
  // Rehearse independently each literal choice witness, using a disposable
  // complete group selection containing that witness; never select for a user.
  const choiceLinks=[],choiceInstances=[];
  for(const q of links){
   const r=forwardById.get(q.recordId),w=r.witnesses.find(w=>w.path===q.witnessPath),g=w?.choiceBinding,i=byInstance.get(q.instanceId);
   if(!g||!i)continue;
   assert(g.candidateSpellIds.includes(r.spellId)&&g.count>=1&&g.count<=g.candidateSpellIds.length,'functionalAlternativeRehearsalChoiceBindingMismatch');
   const selected=[r.spellId,...g.candidateSpellIds.filter(id=>id!==r.spellId)].slice(0,g.count);
   choiceLinks.push(q);choiceInstances.push({...i,choiceSelections:[{groupFingerprint:g.groupFingerprint,selectedSpellIds:selected,confirmed:true}]});
  }
  const choices=session.evaluate({...request,ownerInstances:choiceInstances,links:choiceLinks});check(choices,choiceLinks);
  assert(choices.summary.contextNotSatisfied===0&&choices.results.filter(r=>r.status==='contextSatisfied').every(r=>r.reason==='literalChoiceContextMatched'),'functionalAlternativeRehearsalChoiceMismatch');
  summary.literalChoiceChecks.bound+=choiceLinks.length;
  summary.literalChoiceChecks.contextSatisfied+=choices.summary.contextSatisfied;
  summary.literalChoiceChecks.contextPending+=choices.summary.contextPending;
  const satisfiedChoices=new Set(choices.results.filter(r=>r.status==='contextSatisfied').map(r=>r.instanceId));
  const badLinks=choiceLinks.filter(q=>satisfiedChoices.has(q.instanceId)),badInstances=choiceInstances.filter(i=>satisfiedChoices.has(i.instanceId)).map(i=>({...i,choiceSelections:i.choiceSelections.map(g=>({...g,selectedSpellIds:[]}))}));
  const invalid=session.evaluate({...request,ownerInstances:badInstances,links:badLinks});check(invalid,badLinks);
  assert(invalid.summary.contextNotSatisfied===badLinks.length&&invalid.results.every(r=>r.reason==='literalChoiceInvalid'),'functionalAlternativeRehearsalChoiceNegativeMismatch');
  summary.literalChoiceChecks.invalidRejected+=badLinks.length;
  // Only perturb already satisfied witnesses; preserve all other facts.
  const positives=links.filter(q=>expected.has(q.instanceId));
  const scenarios=[
   ['ownerAbsent','ownerInstanceAbsent',()=>null],
   ['wrongOwner','ownerInstanceMismatch',i=>({...i,ownerId:i.ownerId+':fixture-wrong-owner'})],
   ['entitlementUnknown','ownerEntitlementPending',i=>({...i,entitlementConfirmed:false})],
   ['blockUnknown','blockSelectionPending',i=>({...i,blockSelectionConfirmed:false})],
   ['wrongBlock','blockSelectionMismatch',i=>({...i,activeBlockFingerprint:i.activeBlockFingerprint+':fixture-wrong-block'})],
   ['levelBasisUnknown','levelBasisPending',i=>({...i,levelBasisConfirmed:false})],
   ['belowLevel','levelNotReached',i=>({...i,level:expected.get(i.instanceId)-1}),q=>expected.get(q.instanceId)>1],
   ['wrongClass','classIdentityMismatch',i=>({...i,classId:i.classId+':fixture-wrong-class'}),q=>byInstance.get(q.instanceId).ownerKind==='subclass']
  ];
  for(const [name,reason,mutate,filter] of scenarios){
   const qs=filter?positives.filter(filter):positives;
   const changed=qs.map(q=>mutate(byInstance.get(q.instanceId))).filter(Boolean);
   const negative=session.evaluate({...request,ownerInstances:changed,links:qs});check(negative,qs);
   assert(negative.summary.contextSatisfied===0&&negative.results.every(r=>r.reason===reason),'functionalAlternativeRehearsalNegativeMismatch');
   summary.negativeChecks[name]=(summary.negativeChecks[name]??0)+qs.length;
  }
  eras.push({rulesEra,...result.summary,syntheticOnly:true});
 }
 assert(summary.requested===summary.witnesses+summary.withoutWitness&&summary.contextSatisfied+summary.contextPending+summary.contextNotSatisfied===summary.requested,'functionalAlternativeRehearsalCoverageMismatch');
 return {summary,eras,syntheticOnly:true};
}
module.exports={rehearseAlternativeSpellContext};
