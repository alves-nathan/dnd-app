'use strict';
// Pure consumer checks for explicit progression and direct spell list links.
// Context satisfaction is not a grant, preparation, slot or effect transaction.
const {digest}=require('./integrated-review');
const {createEditionReviewSession,edgeId}=require('./functional-edition-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const era=v=>['2014','2024'].includes(v);
const level=v=>Number.isSafeInteger(v)&&v>=1&&v<=20;
const text=v=>typeof v==='string'&&v.trim().length>0;
const relationKey=(from,relation,to)=>JSON.stringify([from,relation,to]);
// Upstream classes.js treats gainSubclassFeature as a rendering/progression
// milestone, not a choice of feature. Preserve the marker without granting
// any subclass feature or selecting a subclass on the character's behalf.
function classifyGrantDeclaration(ref,recipientKind,targetLevel){
 if(!ref)return {declaration:'missingOrRepeated'};
 if(!text(ref.uid)||ref.level!==targetLevel)return {declaration:'mismatch'};
 const raw=ref.raw;
 if(typeof raw==='string')return {declaration:raw===ref.uid?'literal':'mismatch'};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {declaration:'conditional'};
 const field=recipientKind==='class'?'classFeature':recipientKind==='subclass'?'subclassFeature':null;
 if(!field||raw[field]!==ref.uid)return {declaration:'mismatch'};
 const keys=Object.keys(raw);
 if(keys.length===1)return {declaration:'literalObject'};
 if(recipientKind==='class'&&keys.length===2&&Object.hasOwn(raw,'tableDisplayName')&&text(raw.tableDisplayName))return {declaration:'literalObject',tableDisplayNameFingerprint:digest(raw.tableDisplayName)};
 if(recipientKind==='class'&&keys.length===2&&Object.hasOwn(raw,'gainSubclassFeature')&&raw.gainSubclassFeature===true)return {declaration:'subclassMilestone',gainSubclassFeature:true};
 if(recipientKind==='class'&&keys.length===3&&raw.gainSubclassFeature===true&&raw.gainSubclassFeatureHasContent===true&&Object.hasOwn(raw,'gainSubclassFeature')&&Object.hasOwn(raw,'gainSubclassFeatureHasContent'))return {declaration:'subclassMilestone',gainSubclassFeature:true,gainSubclassFeatureHasContent:true};
 const supportedKeys=new Set(['classFeature','subclassFeature','gainSubclassFeature','gainSubclassFeatureHasContent','gainSubclassFeatureHasContentSource','isClassFeatureVariant','isGainAtNextFeatureLevel','isReprinted','isOptional','level','name','source','entryData','tableDisplayName']);
 // Only fixed diagnostic key names; never expose upstream property literals in public logs.
 return {declaration:'conditional',optionShape:keys.map(k=>supportedKeys.has(k)?k:'other').sort().join('+')};
}
function attachDirectLinkWitnesses(items,edges){
 for(const e of edges){
  const i=items.get(e.fromId),t=items.get(e.resolvedItemId);
  if(e.relation==='progressionFeature'){
   const p=i.payload,refs=p.mechanics?.featureGrantReferences;
   const matching=Array.isArray(refs)?refs.filter(r=>r.featureId===e.targetId):[];
   const one=matching.length===1?matching[0]:null;
   e.directContextWitness={kind:'progression',recipientKind:i.kind,classId:i.kind==='class'?i.id:p.classId??null,level:t?.payload?.levelGained??null,...classifyGrantDeclaration(one,i.kind,t?.payload?.levelGained)};
  }else if(['spellClass','spellClassVariant'].includes(e.relation)){
   e.directContextWitness={kind:'spellList',classId:e.resolvedItemId??null,spellLevel:i.payload.level??null,condition:e.spellListCondition??null,variantList:e.relation==='spellClassVariant'};
  }
 }
}
function createDirectLinkContextSession(report){
 const {fingerprint,...body}=report;
 assert(report.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&digest(body)===fingerprint&&report.runtimeEligible===false&&report.executable===false&&report.semanticClosure==='notEstablished'&&Array.isArray(report.edges),'functionalDirectContextBindingMismatch');
 const byId=new Map(),byRelation=new Map();
 for(const value of report.edges){
  const e=JSON.parse(JSON.stringify(value)),id=edgeId(e);
  assert(!byId.has(id),'functionalDirectContextDuplicateEdge');byId.set(id,e);
  const k=relationKey(e.fromId,e.relation,e.targetId),list=byRelation.get(k)??[];
  list.push(e);byRelation.set(k,list);
 }
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-direct-link-context-request.v1'&&request.reportFingerprint===fingerprint&&era(request.rulesEra)&&typeof request.classInventoryComplete==='boolean'&&Array.isArray(request.classInstances)&&Array.isArray(request.links),'functionalDirectContextRequestInvalid');
  const instances=new Map();
  for(const i of request.classInstances){
   assert(text(i?.instanceId)&&text(i.classId)&&level(i.level)&&era(i.rulesEra)&&!instances.has(i.instanceId)&&(i.subclassId===undefined||i.subclassId===null||text(i.subclassId))&&(i.enabledClassListSources===undefined||Array.isArray(i.enabledClassListSources)&&i.enabledClassListSources.every(s=>text(s)&&s.trim()===s)&&new Set(i.enabledClassListSources).size===i.enabledClassListSources.length)&&(i.classListSourcePolicyConfirmed===undefined||typeof i.classListSourcePolicyConfirmed==='boolean')&&(i.classVariantListEnabled===undefined||typeof i.classVariantListEnabled==='boolean'),'functionalDirectContextInstanceInvalid');
   instances.set(i.instanceId,i);
  }
  const disposition=request.editionDecisions===undefined?null:createEditionReviewSession(report).apply(request.editionDecisions);
  const choices=new Map((disposition?.records??[]).map(r=>[r.id,r]));
  const seen=new Set(),results=[],summary={requested:0,contextSatisfied:0,contextNotSatisfied:0,contextPending:0,byRelation:{},byReason:{}};
  const unique=(from,relation,to)=>{
   const list=byRelation.get(relationKey(from,relation,to))??[];
   return list.length===1?list[0]:null;
  };
  function check(e){
   if(!e||e.status!=='resolvedIdentity'||(e.classLinkContract??e.remainingLinkContract)?.status!=='structureVerified')return 'structurePending';
   const decision=choices.get(edgeId(e));
   if(decision?.decision?.disposition==='declineCompatibility')return 'editionCompatibilityDeclined';
   if(e.fromEra===request.rulesEra&&e.targetEra===request.rulesEra)return null;
   if(era(e.fromEra)&&era(e.targetEra)&&e.fromEra!==e.targetEra&&e.fromEra===request.rulesEra&&decision?.witnessFingerprint===digest(e)&&decision.decision?.disposition==='allowBoundedRelationContext'&&decision.decision.contextEra===request.rulesEra)return null;
   return 'editionPolicyPending';
  }
  for(const q of request.links){
   const e=byId.get(q?.edgeId),k=JSON.stringify([q?.edgeId,q?.instanceId]);
   assert(e&&['progressionFeature','spellClass','spellClassVariant'].includes(e.relation)&&text(q.instanceId)&&q.edgeFingerprint===digest(e)&&!seen.has(k),'functionalDirectContextLinkMismatch');seen.add(k);
   const w=e.directContextWitness,i=instances.get(q.instanceId);
   const supporting=[e];
   if(e.relation==='progressionFeature'&&w){
    supporting.push(unique(e.fromId,'featureGrant',e.targetId),unique(e.targetId,'classOwner',w.classId));
    if(w.recipientKind==='subclass')supporting.push(unique(e.fromId,'classOwner',w.classId),unique(e.targetId,'subclassOwner',e.fromId));
   }
   let reason=supporting.map(check).find(Boolean),status='contextPending';
   if(reason==='editionCompatibilityDeclined')status='contextNotSatisfied';
   if(!reason){
    if(!w||!text(w.classId))reason='contextWitnessPending';
    else if(w.kind==='progression'&&(!level(w.level)||!['literal','literalObject','subclassMilestone'].includes(w.declaration)))reason=w.declaration==='conditional'?'grantOptionsPending':'grantDeclarationPending';
    else if(w.kind==='spellList'&&(!Number.isInteger(w.spellLevel)||w.spellLevel<0||w.spellLevel>9))reason='spellLevelPending';
    else if(!request.classInventoryComplete)reason='classInventoryIncomplete';
    else if(!i){status='contextNotSatisfied';reason='classInstanceAbsent';}
    else if(i.rulesEra!==request.rulesEra)reason='classInstanceEditionPending';
    else if(i.classId!==w.classId){status='contextNotSatisfied';reason='classInstanceMismatch';}
    else if(w.kind==='progression'&&i.level<w.level){status='contextNotSatisfied';reason='levelNotReached';}
    else if(w.kind==='progression'&&w.recipientKind==='subclass'&&i.subclassId===undefined)reason='subclassSelectionUnknown';
    else if(w.kind==='progression'&&w.recipientKind==='subclass'&&i.subclassId!==e.fromId){status='contextNotSatisfied';reason='subclassSelectionMismatch';}
    else if(w.kind==='progression'&&!['class','subclass'].includes(w.recipientKind))reason='recipientKindPending';
    else if(w.kind==='spellList'&&w.variantList===true&&i.classVariantListEnabled===undefined)reason='classVariantListPolicyPending';
    else if(w.kind==='spellList'&&w.variantList===true&&i.classVariantListEnabled===false){status='contextNotSatisfied';reason='classVariantListDisabled';}
    else if(w.kind==='spellList'&&w.condition?.kind==='publicationDefined'&&!w.condition.unqualified){
     if(i.classListSourcePolicyConfirmed!==true||!Array.isArray(i.enabledClassListSources))reason='classListPublicationPolicyPending';
     else if(!w.condition.sources.some(s=>i.enabledClassListSources.includes(s))){status='contextNotSatisfied';reason='classListPublicationNotEnabled';}
     else{status='contextSatisfied';reason='publicationDefinedListMembershipMatched';}
    }else if(w.kind==='spellList'&&!['unconditional','publicationDefined'].includes(w.condition?.kind))reason='spellListConditionPending';
    else{status='contextSatisfied';reason=w.kind==='spellList'?'directListMembershipMatched':w.declaration==='subclassMilestone'?'subclassMilestoneContextMatched':'directProgressionContextMatched';}
   }
   summary.requested++;summary[status]++;summary.byReason[reason]=(summary.byReason[reason]||0)+1;
   const c=summary.byRelation[e.relation]??={requested:0,contextSatisfied:0,contextNotSatisfied:0,contextPending:0};c.requested++;c[status]++;
   results.push({edgeId:q.edgeId,edgeFingerprint:q.edgeFingerprint,instanceId:q.instanceId,relation:e.relation,fromId:e.fromId,targetId:e.targetId,supportingEdgeIds:supporting.filter(Boolean).map(edgeId),...(w?.gainSubclassFeature===true?{gainSubclassFeature:true,...(w.gainSubclassFeatureHasContent===true?{gainSubclassFeatureHasContent:true}:{}),subclassGrantAuthorized:false}:{}),status,reason,semanticClosure:'notEstablished',grantAuthorized:false,spellAccessAuthorized:false,writeAuthorized:false,runtimeEligible:false});
  }
  const out={schemaVersion:'dnd-upstream-direct-link-context-result.v1',reportFingerprint:fingerprint,requestFingerprint:digest(request),...(disposition?{editionDispositionFingerprint:disposition.fingerprint}:{}),summary,results,scope:'hypotheticalDirectRelationshipContextOnly',semanticClosure:'notEstablished',grantAuthorized:false,spellAccessAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false};
  return {...out,fingerprint:digest(out)};
 }
 return {evaluate};
}
module.exports={attachDirectLinkWitnesses,createDirectLinkContextSession,classifyGrantDeclaration};
