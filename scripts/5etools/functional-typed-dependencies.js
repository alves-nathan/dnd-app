'use strict';
// Inventory of explicitly typed canonical links. Does not interpret raw tags,
// selectors, cross-era policy, inherited grants, or prove semantic closure.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const kinds={classIds:'class',subclassIds:'subclass',featureIds:'feature',featIds:'feat',spellIds:'spell'};
// Validate only explicit direct class/subclass ownership and progression.
// Never infer inherited grants, availability, rule effects or era compatibility.
function validateClassLinks(items,edges){
 const owners=new Map(),summary={owners:0,ownerStructuresVerified:0,ownerStructuresPending:0,checkedEdges:0,verifiedEdges:0,pendingEdges:0,unassessedEdges:0,crossEraEdges:0,byIssue:{}};
 const bump=code=>summary.byIssue[code]=(summary.byIssue[code]||0)+1;
 const validLevel=n=>Number.isInteger(n)&&n>=1&&n<=20;
 for(const i of items.values()){
  if(!['class','subclass'].includes(i.kind))continue;
  const p=i.payload,issues=new Set(),grants=p.featureIds,progression=p.progression,levels=new Map();
  if(!Array.isArray(grants)||!Array.isArray(progression))issues.add('ownerProjectionMissing');
  if(Array.isArray(grants)&&new Set(grants).size!==grants.length)issues.add('duplicateFeatureGrant');
  if(Array.isArray(progression)){
   const seenLevels=new Set();
   for(const row of progression){
    if(!row||!validLevel(row.level)||!Array.isArray(row.featureIds)){issues.add('invalidProgressionRow');continue;}
    if(seenLevels.has(row.level))issues.add('duplicateProgressionLevel');seenLevels.add(row.level);
    for(const id of row.featureIds){
     if(levels.has(id))issues.add('duplicateProgressionFeature');
     levels.set(id,row.level);
    }
   }
  }
  const set=new Set(Array.isArray(grants)?grants:[]);
  if(set.size!==levels.size||[...set].some(id=>!levels.has(id)))issues.add('grantProgressionSetMismatch');
  const record={itemId:i.id,kind:i.kind,status:issues.size?'structurePending':'structureVerified',issues:[...issues].sort(cmp),featureCount:set.size,progressionCount:levels.size};
  owners.set(i.id,{record,levels,set});summary.owners++;
  summary[issues.size?'ownerStructuresPending':'ownerStructuresVerified']++;
  for(const issue of issues)bump(issue);
 }
 for(const e of edges){
  const from=items.get(e.fromId),to=items.get(e.resolvedItemId),owner=owners.get(e.fromId);
  const applicable=['classOwner','subclassOwner','progressionFeature'].includes(e.relation)||e.relation==='featureGrant'&&Boolean(owner);
  if(e.crossEra)summary.crossEraEdges++;
  if(!applicable){summary.unassessedEdges++;continue;}
  const issues=new Set();
  if(e.status!=='resolvedIdentity'||!to)issues.add('endpointPending');
  else{
   if(e.relation==='classOwner'){
    if(from.kind==='feature'&&from.payload.subclassId!==undefined){
     const sub=items.get(from.payload.subclassId);
     if(sub?.kind!=='subclass'||sub.payload.classId!==to.id)issues.add('subclassClassOwnerMismatch');
    }
   }else if(e.relation==='subclassOwner'){
    if(to.payload.classId!==from.payload.classId||!nonempty(from.payload.classId))issues.add('subclassClassOwnerMismatch');
   }else{
    if(!owner||owner.record.status!=='structureVerified')issues.add('ownerProjectionPending');
    if(to.payload.classId!==(from.kind==='class'?from.id:from.payload.classId)||from.kind==='subclass'&&to.payload.subclassId!==from.id||from.kind==='class'&&to.payload.subclassId!==undefined)issues.add('directFeatureOwnerMismatch');
    const level=owner?.levels.get(to.id);
    if(!validLevel(level)||to.payload.levelGained!==level)issues.add('featureLevelMismatch');
   }
  }
  // Cross-era edges remain separately blocked, even when structurally sound.
  e.classLinkContract={status:issues.size?'structurePending':'structureVerified',issues:[...issues].sort(cmp),eraCompatibility:e.crossEra?'reviewRequired':'notEstablished',semanticClosure:'notEstablished',runtimeEligible:false};
  summary.checkedEdges++;summary[issues.size?'pendingEdges':'verifiedEdges']++;
  for(const issue of issues)bump(issue);
 }
 assert(summary.checkedEdges+summary.unassessedEdges===edges.length&&summary.verifiedEdges+summary.pendingEdges===summary.checkedEdges&&summary.ownerStructuresVerified+summary.ownerStructuresPending===summary.owners,'functionalTypedClassContractAccountingMismatch');
 return {summary,owners:[...owners.values()].map(v=>v.record).sort((a,b)=>cmp(a.itemId,b.itemId)),semanticClosure:'notEstablished',runtimeEligible:false};
}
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
  edges.push({fromId:item.id,relation,path,targetId:id,targetKind,status,fromEra:item.source?.rulesEra??null,targetEra:target?.source?.rulesEra??null,...(target?{resolvedItemId:target.id}:{}),...(crossEra?{crossEra:true}:{})});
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
 const mainSpellLinks=require('./functional-main-spell-links').bindMainSpellLinks(items,edge);
 const mainVariantSpellLinks=require('./functional-main-spell-links').bindMainVariantSpellLinks(items,edge);
 edges.sort((a,b)=>cmp(a.fromId,b.fromId)||cmp(a.path,b.path)||cmp(a.targetId,b.targetId));
 const classLinkContract=validateClassLinks(items,edges);
 const remainingLinkContract=require('./functional-remaining-link-contract').validateRemainingLinks(items,edges);
 require('./functional-direct-link-context').attachDirectLinkWitnesses(items,edges);
 const mainVariantLinkContract=require('./functional-main-variant-link-contract').buildMainVariantLinkContract(manifest,items);
 const crossOwnerGrantContract=require('./functional-cross-owner-grant-contract').buildCrossOwnerGrantContract(manifest,items);
 const mainAlternativeSpellLinks=require('./functional-main-alternative-spell-links').buildMainAlternativeSpellLinks(items);
 const alternativeSpellForward=require('./functional-alternative-spell-forward').buildAlternativeSpellForward(items,mainAlternativeSpellLinks,edges);
 const editionEndpointEvidence=require('./functional-edition-endpoint-evidence').buildEditionEndpointEvidence(items,edges,crossOwnerGrantContract);
 const summary={items:items.size,edges:edges.length,byStatus,byRelation,crossEra:edges.filter(e=>e.crossEra).length,unresolved:edges.filter(e=>e.status!=='resolvedIdentity').length,classLinkContract:classLinkContract.summary,remainingLinkContract:remainingLinkContract.summary,mainVariantLinkContract:mainVariantLinkContract.summary,crossOwnerGrantContract:crossOwnerGrantContract.summary,mainSpellLinks:mainSpellLinks.summary,mainVariantSpellLinks:mainVariantSpellLinks.summary,mainAlternativeSpellLinks:mainAlternativeSpellLinks.summary,alternativeSpellForward:alternativeSpellForward.summary,editionEndpointEvidence:editionEndpointEvidence.summary,unknownEraEdges:edges.filter(e=>!['2014','2024'].includes(e.fromEra)||!['2014','2024'].includes(e.targetEra)).length};
 const result={schemaVersion:'dnd-upstream-typed-dependency-report.v1',manifestFingerprint:fingerprint,commits:manifest.commits,summary,edges,classLinkContract,remainingLinkContract,mainVariantLinkContract,crossOwnerGrantContract,mainSpellLinks,mainVariantSpellLinks,mainAlternativeSpellLinks,alternativeSpellForward,editionEndpointEvidence,scope:'explicitCanonicalLinksOnly',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...result,fingerprint:digest(result)};
}
module.exports={buildTypedDependencyReport};
