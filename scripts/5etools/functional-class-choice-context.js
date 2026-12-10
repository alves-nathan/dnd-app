'use strict';
// Exact physical declarations, hypothetical facts, no feature acquisition.
const {digest}=require('./integrated-review');
const {normalizeSchedule,scheduledCount,evaluatePrerequisite}=require('./semantic-eligibility');
const {classifyGrantDeclaration}=require('./functional-direct-link-context');
const assert=(ok,c='functionalClassChoiceBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const actions={homebrewClassGraphReviewPending:'classProgression',homebrewOptionalFeatureOwnerPending:'optionalFeatureOwner',homebrewOptionalFeatureOwnerContextReviewPending:'optionalFeatureOwner',homebrewOptionalFeatureSelectorCandidatePending:'optionalFeatureOwner',homebrewOptionalFeatureTypeReviewPending:'optionalFeatureOwner',homebrewFeaturePrerequisiteReviewPending:'prerequisiteAndChoice'};
const abilities=['STR','DEX','CON','INT','WIS','CHA'];
const flags={spellcasting:'canCastSpell',spellcasting2020:'hasSpellcastingOrPactMagicFeature',spellcastingFeature:'hasSpellcastingFeature'};
const pending=()=>({op:'pending'});
function projectPrerequisite(raw){
 // No implicit class/feat resolution; preserve unsupported leaves as unknown.
 if(!Array.isArray(raw)||!raw.length)return pending();
 return {op:'any',children:raw.map(group=>{
  if(!rec(group)||!Object.keys(group).length)return pending();
  return {op:'all',children:Object.entries(group).map(([k,v])=>{
   if(k==='level'&&int(v,1,20))return {op:'characterLevel',minimum:v};
   if(k==='ability'&&Array.isArray(v)&&v.length)return {op:'any',children:v.map(a=>rec(a)&&Object.keys(a).length&&Object.entries(a).every(([key,n])=>abilities.includes(key.toUpperCase())&&key===key.toLowerCase()&&int(n,1,30))?{op:'all',children:Object.entries(a).map(([key,n])=>({op:'abilityMinimum',ability:key.toUpperCase(),minimum:n}))}:pending())};
   if(Object.hasOwn(flags,k)&&v===true)return {op:'fact',fact:flags[k]};
   return pending();
  })};
 })};
}
function hasKnown(node){return ['all','any'].includes(node.op)?node.children.some(hasKnown):node.op!=='pending';}
function validateFacts(f){
 return rec(f)&&Object.keys(f).every(k=>['characterLevel','abilities','flags'].includes(k))&&
 (!Object.hasOwn(f,'characterLevel')||int(f.characterLevel,0,20))&&
 (!Object.hasOwn(f,'abilities')||rec(f.abilities)&&Object.entries(f.abilities).every(([k,v])=>abilities.includes(k)&&int(v,1,30)))&&
 (!Object.hasOwn(f,'flags')||rec(f.flags)&&Object.entries(f.flags).every(([k,v])=>Object.values(flags).includes(k)&&typeof v==='boolean'));
}
function pointer(raw,path){return path.split('/').slice(1).reduce((v,k)=>v?.[k],raw);}
function buildClassChoiceContext(plan,manifest,packs,snapshots,typed,optionalOwners,rows=new Map(plan.rows.map(r=>[coord(r),r])),expectedItems,{sharedReadOnly=false}={}){
 const target=manifest.ledger.filter(l=>l.status==='partialReview'&&l.diagnostics.some(d=>Object.hasOwn(actions,d)));
 const all=new Map(),outputById=expectedItems??new Map(manifest.ledger.flatMap(l=>l.outputs.map(o=>[o.id,{o,r:rows.get(l.coordinate),l}])));
 for(const pack of packs)for(const item of pack.items){assert(!all.has(item.id));all.set(item.id,{item,packId:pack.id});}
 const edges=new Map();
 for(const e of typed.edges)if(['classOwner','subclassOwner','progressionFeature'].includes(e.relation)){
  const k=JSON.stringify([e.fromId,e.relation,e.targetId]),list=edges.get(k)||[];list.push(e);edges.set(k,list);
 }
 function edgeVerified(from,relation,to){
  const list=edges.get(JSON.stringify([from.id,relation,to?.id]))||[];
  return list.length===1&&list[0].status==='resolvedIdentity'&&list[0].classLinkContract?.status==='structureVerified'&&from.source.rulesEra===to.source.rulesEra;
 }
 let lastKey,lastDoc;
 function physical(r){
  const snapshot=snapshots[r.origin],k=JSON.stringify([r.origin,r.path]);
  assert(snapshot&&snapshot.commit===plan.commits[r.origin]&&snapshot.files.get(r.path)===r.blob);
  if(k!==lastKey){lastKey=k;lastDoc=snapshot.readJson(r.path);}
  const raw=lastDoc[r.kind]?.[r.index];assert(rec(raw)&&digest(raw)===r.valueFingerprint);return raw;
 }
 function direct(i){
  const entry=outputById.get(i.id),r=entry?.r,raw=i.payload?.mechanics?.upstreamClassRecord??i.payload?.mechanics?.upstreamFeature;
  if(!r||r.disposition!=='included'||!rec(raw)||i.provenance?.lineage?.length!==0||i.metadata?.homebrewCopyReview||digest(raw)!==r.valueFingerprint)return null;
  return {r,raw};
 }
 const retainedGrants=new Map();
 for(const g of typed.crossOwnerGrantContract?.records??[]){
  if(g.basis!=='explicitHomebrewSameClassReference')continue;
  const key=JSON.stringify([g.recipientId,g.index]);assert(!retainedGrants.has(key));retainedGrants.set(key,g);
 }
 const owners=[],fields=new Map(),byId=new Map(),summary={physicalRows:target.length,outputRecords:0,byAction:{},byStatus:{},fields:0,literalVerified:0,fieldPending:0,byFieldKind:{},semanticClosureEstablished:0,runtimeEligible:false};
 for(const l of target){
  const r=rows.get(l.coordinate);assert(r?.origin==='homebrew'&&r.disposition==='included'&&r.valueFingerprint===l.inputFingerprint&&r.sourceId===l.sourceId&&l.outputs.length);
  const raw=physical(r),work=[...new Set(l.diagnostics.filter(d=>Object.hasOwn(actions,d)).map(d=>actions[d]))];for(const a of work)bump(summary.byAction,a);
  for(const o of l.outputs){
   const entry=all.get(o.id),i=entry?.item;assert(i&&entry.packId===o.packId&&digest(i)===o.fingerprint&&i.provenance.origin==='homebrew'&&i.provenance.path===r.path&&i.provenance.index===r.index&&i.provenance.blob===r.blob&&i.provenance.commit===plan.commits.homebrew&&!byId.has(i.id));
   const d=direct(i),ownerFields=[];
   const add=(path,kind,sourceRow,sourcePath,value,projection)=>{
    const f=seal({path,kind,rawFingerprint:digest(value),status:projection?'literalVerified':'fieldPending',...(projection?{projection}:{}),witness:{coordinate:coord(sourceRow),inputFingerprint:sourceRow.valueFingerprint,path:sourcePath},ownerId:i.id,outputFingerprint:o.fingerprint,grantAuthorized:false});
    const key=JSON.stringify([i.id,path]);assert(!fields.has(key));fields.set(key,f);ownerFields.push(f);summary.fields++;summary[f.status]++;bump(summary.byFieldKind,kind);
   };
   if(d&&work.includes('classProgression')){
    if(['class','subclass'].includes(i.kind)){
     const property=i.kind==='class'?'classFeatures':'subclassFeatures',values=raw[property],links=i.payload.mechanics.featureGrantReferences;
     const retained=i.payload.mechanics.explicitCrossOwnerFeatureGrantReferences??[];
     assert(Array.isArray(values)&&Array.isArray(links)&&Array.isArray(retained)&&values.length===links.length+retained.length&&(!retained.length||i.kind==='subclass'));
     let directIndex=0,retainedIndex=0;
     for(const [n,v] of values.entries()){
      const fingerprint=digest(v),link=links[directIndex],grant=retained[retainedIndex];
      const directMatch=!!link&&digest(link.raw)===fingerprint,retainedMatch=!!grant&&digest(grant.raw)===fingerprint;
      // Each raw occurrence belongs to exactly one ordered stream. A retained
      // declaration has no progressionFeature edge and is never a direct grant.
      assert(directMatch!==retainedMatch);
      const path='/'+property+'/'+n;
      if(retainedMatch){
       const record=retainedGrants.get(JSON.stringify([i.id,retainedIndex]));
       assert(record&&record.field==='explicitCrossOwnerFeatureGrantReferences'&&record.status==='structureVerified'&&record.runtimeEligible===false&&record.semanticClosure==='notEstablished'&&record.grantFingerprint===digest(grant)&&record.ownerId===grant.ownerId&&record.featureId===grant.featureId);
       retainedIndex++;
       add(path,'classProgression',r,path,v,null);
       continue;
      }
      directIndex++;
      const t=all.get(link.featureId)?.item;
      const witness=classifyGrantDeclaration(link,i.kind,t?.payload?.levelGained);
      const ready=edgeVerified(i,'progressionFeature',t)&&['literal','literalObject','subclassMilestone'].includes(witness.declaration)&&int(link.level,1,20);
      add(path,'classProgression',r,path,v,ready?{kind:'declaredProgression',targetId:t.id,level:link.level,declaration:witness.declaration,selectionSemantics:'notEstablished'}:null);
     }
     assert(directIndex===links.length&&retainedIndex===retained.length);
    }else if(i.kind==='feature'&&Object.hasOwn(raw,'level')){
     const cls=all.get(i.payload.classId)?.item,sub=all.get(i.payload.subclassId)?.item;
     const ready=int(Number(raw.level),1,20)&&Number(raw.level)===i.payload.levelGained&&edgeVerified(i,'classOwner',cls)&&(r.kind!=='subclassFeature'||edgeVerified(i,'subclassOwner',sub)&&sub.payload.classId===cls.id);
     add('/level','featureOwner',r,'/level',raw.level,ready?{kind:'declaredFeatureOwner',classId:cls.id,...(sub?{subclassId:sub.id}:{}),level:Number(raw.level)}:null);
    }
   }
   if(d&&work.includes('optionalFeatureOwner')){
    const evidence=optionalOwners.get(i.id);
    assert(digest(evidence??null)===digest(i.metadata?.homebrewOptionalFeatureOwnerReview??null));
    for(const [n,link] of (evidence?.links||[]).entries()){
     const grantor=all.get(link.grantorId)?.item,g=grantor&&direct(grantor);
     assert(g&&g.r.valueFingerprint===link.inputFingerprint&&grantor.source.rulesEra===i.source.rulesEra);
     const v=pointer(g.raw,link.path);assert(v!==undefined);
     let projection=null;
     if(link.context==='selectorCandidate'&&rec(v)){
      const schedule=normalizeSchedule(v.progression);
      if(schedule.status==='structured'&&digest(schedule)===digest(link.schedule))projection={kind:'optionalSelectorSchedule',schedule,selector:clone(link.selector),grantorId:grantor.id,classId:link.classId,selectionSemantics:'notEstablished'};
     }else if(['structuredReference','choiceReference'].includes(link.context)&&typeof v==='string'&&v===link.uid&&int(link.level,1,20)){
      projection={kind:'optionalReference',grantorId:grantor.id,classId:link.classId,level:link.level,context:link.context,selectionSemantics:'notEstablished'};
     }
     add('/ownerLinks/'+n,'optionalFeatureOwner',g.r,link.path,v,projection);
    }
   }
   if(d&&work.includes('prerequisiteAndChoice')&&Object.hasOwn(raw,'prerequisite')){
    const tree=projectPrerequisite(raw.prerequisite);
    add('/prerequisite','prerequisiteAndChoice',r,'/prerequisite',raw.prerequisite,hasKnown(tree)?{kind:'boundedPrerequisite',tree}:null);
   }
   const owner=seal({coordinate:l.coordinate,inputFingerprint:r.valueFingerprint,ownerId:i.id,outputFingerprint:o.fingerprint,rulesEra:i.source.rulesEra,work,status:!d?'unsupportedOwner':ownerFields.length?'fieldsObserved':'noStructuredContext',fields:ownerFields});
   owners.push(owner);byId.set(i.id,owner);summary.outputRecords++;bump(summary.byStatus,owner.status);
  }
 }
 assert(summary.fields===summary.literalVerified+summary.fieldPending);
 const prepared=seal({schemaVersion:'dnd-upstream-class-choice-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,owners:owners.sort((a,b)=>cmp(a.ownerId,b.ownerId)),semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-class-choice-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.ownerId)&&text(q.path)&&['2014','2024'].includes(q.rulesEra)&&['lookup','level','prerequisite'].includes(q.operation),'functionalClassChoiceRequestInvalid');
  if(q.operation==='level')assert(int(q.level,1,20),'functionalClassChoiceRequestInvalid');
  if(q.operation==='prerequisite')assert(validateFacts(q.facts),'functionalClassChoiceRequestInvalid');
  const owner=byId.get(q.ownerId),f=fields.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(f&&review.fieldFingerprint===f.fingerprint&&review.rulesEra===q.rulesEra&&review.scope===q.operation&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalClassChoiceReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(f){
   if(f.status!=='literalVerified')reason='fieldEvidencePending';
   else if(owner.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else if(q.operation==='lookup'){status='contextSatisfied';reason='reviewedDeclarationMatched';result=clone(f.projection);}
   else if(q.operation==='level'){
    const p=f.projection;
    if(p.kind==='optionalSelectorSchedule'){
     const count=scheduledCount(p.schedule,q.level);
     if(count!==undefined){status='contextSatisfied';reason='declaredCountMatched';result={count,level:q.level};}
     else reason='scheduleLevelPending';
    }else if(['declaredProgression','declaredFeatureOwner','optionalReference'].includes(p.kind)){
     status=p.level===q.level?'contextSatisfied':'contextNotSatisfied';reason=p.level===q.level?'declaredLevelMatched':'differentDeclaredLevel';result={declaredLevel:p.level,level:q.level};
    }else reason='operationPending';
   }else if(f.projection.kind==='boundedPrerequisite'){
    const eligibility=evaluatePrerequisite(f.projection.tree,q.facts);
    status=eligibility==='satisfied'?'contextSatisfied':eligibility==='notSatisfied'?'contextNotSatisfied':'contextPending';reason='hypotheticalPrerequisiteEvaluated';result={eligibility};
   }else reason='operationPending';
  }
  return seal({schemaVersion:'dnd-upstream-class-choice-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,selectionAuthorized:false,eligibilityAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:require('./functional-prepared-report').exposePrepared(prepared,sharedReadOnly),evaluate};
}
module.exports={buildClassChoiceContext,projectPrerequisite};
