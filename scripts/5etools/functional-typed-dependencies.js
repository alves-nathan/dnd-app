'use strict';
// Inventory of explicitly typed canonical links. Does not interpret raw tags,
// selectors, cross-era policy, inherited grants, or prove semantic closure.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const kinds={classIds:'class',subclassIds:'subclass',featureIds:'feature',featIds:'feat',spellIds:'spell'};
function buildTypedDependencyReport(manifest,packs){
 const {fingerprint,...body}=manifest;
 assert(manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.runtimeEligible===false&&digest(body)===fingerprint,'functionalTypedDependencyManifestInvalid');
 const files=new Map(manifest.files.map(f=>[f.packId,f])),expected=new Map();
 for(const l of manifest.ledger)if(['convertedReview','partialReview'].includes(l.status))for(const o of l.outputs){
  assert(!expected.has(o.id),'functionalTypedDependencyDuplicateItem');expected.set(o.id,o);
 }
 const items=new Map(),conditionIds=new Map(),seenPacks=new Set();
 for(const p of packs){
  const f=files.get(p.id);
  assert(f&&!seenPacks.has(p.id)&&p.items.length===f.items,'functionalTypedDependencyPackMismatch');seenPacks.add(p.id);
  for(const i of p.items){
   const o=expected.get(i.id);
   assert(o&&o.packId===p.id&&o.fingerprint===digest(i)&&!items.has(i.id),'functionalTypedDependencyItemMismatch');items.set(i.id,i);
   if(i.kind==='condition'){
    const id=i.payload.conditionId,list=conditionIds.get(id)||[];list.push(i);conditionIds.set(id,list);
   }
  }
 }
 assert(seenPacks.size===files.size&&items.size===manifest.counts.exportedItems&&items.size===expected.size,'functionalTypedDependencyCoverageMismatch');
 const edges=[],byStatus={},byRelation={};
 function edge(item,relation,path,id,targetKind,condition=false){
  assert(nonempty(id),'functionalTypedDependencyInvalidId');
  const targets=condition?conditionIds.get(id)||[]:items.has(id)?[items.get(id)]:[];
  const target=targets.length===1?targets[0]:null;
  const status=targets.length>1?'ambiguousTarget':!target?'missingTarget':target.kind!==targetKind?'wrongKind':'resolvedIdentity';
  const crossEra=status==='resolvedIdentity'&&item.source.rulesEra!=='unknown'&&target.source.rulesEra!=='unknown'&&item.source.rulesEra!==target.source.rulesEra;
  edges.push({fromId:item.id,relation,path,targetId:id,targetKind,status,...(target?{resolvedItemId:target.id}:{}),...(crossEra?{crossEra:true}:{})});
  byStatus[status]=(byStatus[status]||0)+1;byRelation[relation]=(byRelation[relation]||0)+1;
 }
 function list(item,relation,path,values,targetKind,condition=false){
  if(values===undefined)return;
  assert(Array.isArray(values),'functionalTypedDependencyInvalidList');
  values.forEach((id,i)=>edge(item,relation,path+'/'+i,id,targetKind,condition));
 }
 for(const i of items.values()){
  const p=i.payload;
  if(i.kind==='spell')list(i,'spellClass','/classIds',p.classIds,'class');
  if(['subclass','feature'].includes(i.kind)&&p.classId!==undefined)edge(i,'classOwner','/classId',p.classId,'class');
  if(i.kind==='feature'){
   if(p.subclassId!==undefined)edge(i,'subclassOwner','/subclassId',p.subclassId,'subclass');
   if(p.speciesId!==undefined)edge(i,'speciesOwner','/speciesId',p.speciesId,'species');
  }
  if(['class','subclass','species','feat'].includes(i.kind))list(i,'featureGrant','/featureIds',p.featureIds,'feature');
  if(i.kind==='background'){
   list(i,'featGrant','/featIds',p.featIds,'feat');list(i,'featureGrant','/grantsFeatureIds',p.grantsFeatureIds,'feature');
  }
  if(['class','subclass'].includes(i.kind))for(const [j,l] of (p.progression||[]).entries())list(i,'progressionFeature','/progression/'+j+'/featureIds',l.featureIds,'feature');
  if(['feat','feature'].includes(i.kind)&&p.prerequisite&&typeof p.prerequisite==='object')for(const [field,kind] of Object.entries(kinds))list(i,'prerequisite','/prerequisite/'+field,p.prerequisite[field],kind);
  if(i.kind==='creatureStatBlock')for(const field of ['actions','bonusActions','reactions'])for(const [j,a] of (p[field]||[]).entries())list(i,'actionCondition','/'+field+'/'+j+'/conditionIds',a.conditionIds,'condition',true);
  const parent=i.metadata?.homebrewOriginParent,base=i.metadata?.homebrewVariantReview?.base;
  if(parent)edge(i,'originParent','/metadata/homebrewOriginParent/endpointId',parent.endpointId,'species');
  if(base){
   // Variant base can be a weapon, armor or equipment; verify actual kind.
   const target=items.get(base.endpointId),kind=target&&['weapon','armor','equipment'].includes(target.kind)?target.kind:'equipment';
   edge(i,'variantBase','/metadata/homebrewVariantReview/base/endpointId',base.endpointId,kind);
  }
 }
 edges.sort((a,b)=>cmp(a.fromId,b.fromId)||cmp(a.path,b.path)||cmp(a.targetId,b.targetId));
 const summary={items:items.size,edges:edges.length,byStatus,byRelation,crossEra:edges.filter(e=>e.crossEra).length,unresolved:edges.filter(e=>e.status!=='resolvedIdentity').length};
 const result={schemaVersion:'dnd-upstream-typed-dependency-report.v1',manifestFingerprint:fingerprint,commits:manifest.commits,summary,edges,scope:'explicitCanonicalLinksOnly',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...result,fingerprint:digest(result)};
}
module.exports={buildTypedDependencyReport};
