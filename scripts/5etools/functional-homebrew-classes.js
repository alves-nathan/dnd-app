'use strict';
// Build a closed, qualified review graph before spells consume class IDs.
// Owner/feature cycles are legitimate; missing endpoints propagate failure.
const {projectClass}=require('./class-converter');
const {identity,makeResolver}=require('./resolver');
const {physicalCandidateId}=require('./homebrew-policy');
const {sourceProjection,packFor}=require('./homebrew-pilot');
const {digest}=require('./integrated-review');
const {createReferenceIndex}=require('./reference-index');
const {createQualifiedReviewIndex}=require('./functional-homebrew-dependencies');
const {endpointCause,closureCauses,shapeCode,featureUidShape,featureOwnerShape}=require('./functional-homebrew-class-block-causes');
const crossOwner=require('./functional-homebrew-cross-owner-grants');
const kinds=new Set(['class','subclass','classFeature','subclassFeature']);
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const clone=v=>JSON.parse(JSON.stringify(v));
const fail=code=>{throw Object.assign(Error(code),{code});};
function canonicalKey(kind,e){
 const parts=[kind,norm(kind==='subclass'?e.shortName??e.name:e.name)];
 if(kind!=='class')parts.push(norm(e.className));
 if(kind==='subclassFeature')parts.push(norm(e.subclassShortName));
 if(kind.endsWith('Feature'))parts.push(String(Number(e.level)));
 return JSON.stringify(parts);
}
function classPublicationEvidence(e,row){
 const observed={};
 for(const field of ['reprintedAs','additionalSources','otherSources']){
  if(!Object.hasOwn(e,field))continue;
  if(!Array.isArray(e[field]))fail('homebrewClassPublicationStructurePending');
  if(e[field].length)observed[field]=clone(e[field]);
 }
 return Object.keys(observed).length?{status:'publicationRelationshipPending',observed,inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false}:null;
}
function verifyClassPublicationOutput(row,item){
 const raw=item.payload?.mechanics?.upstreamClassRecord;
 if(!raw||digest(raw)!==row.valueFingerprint||item.provenance.lineage?.length!==0)return false;
 let expected;try{expected=classPublicationEvidence(raw,row);}catch{return false;}
 if(digest(expected)!==digest(item.metadata?.homebrewClassPublicationReview??null))return false;
 return !expected||item.metadata.reviewCodes?.includes('homebrewClassPublicationRelationshipPending')&&item.precedence.relation==='unresolved'&&item.precedence.supersedes.length===0&&item.precedence.reprints.length===0&&item.precedence.coexistsWith.length===0;
}
function buildHomebrewClassGraph({eligible,records,byCoordinate,frequency,mainKeys,manifest,scope,mainItems,commit,validate}){
 const nodes=new Map(),diagnostics=[],ordered=eligible.filter(r=>kinds.has(r.kind)).sort((a,b)=>cmp(coord(a),coord(b)));
 const block=(row,code)=>diagnostics.push({row,code});
 if(!ordered.length)return {nodes:[],diagnostics};
 const featureTarget=makeResolver([]).featureTarget;
 for(const row of ordered){
  try{
   const raw=byCoordinate.get(coord(row)),b=row.homebrewReview,code=JSON.parse(row.sourceId)[1],file=manifest.files.get(row.path);
   if(!raw||frequency.get(raw.id)!==1||mainKeys.has(raw.key)||raw.blob!==row.blob||raw.entity.source!==code||digest(raw.entity)!==row.valueFingerprint)fail('homebrewClassIdentityPending');
   const d=file?.declarations.find(v=>v.index===b.declarationIndex&&v.code===code);
   if(!d||file.blob!==row.blob||b.path!==row.path||b.blob!==row.blob||file.metaIssues.length||scope.nodes.get(row.path)?.status!=='scopeReady')fail('homebrewClassSourceBindingPending');
   const e=raw.entity;
   if(['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k)))fail('homebrewClassStructuralReviewPending');
   const publication=classPublicationEvidence(e,row);
   if(!['2014','2024'].includes(b.rulesEra)||e.edition!==undefined&&e.edition!==(b.rulesEra==='2014'?'classic':'one'))fail('homebrewClassEditionPending');
   const source=sourceProjection({id:b.sourceId,code,classification:b.classification,rulesEra:b.rulesEra,precedenceScope:'homebrew-source:'+b.sourceId,publication:{precision:'unknown',date:null,year:null,evidence:'publication-not-established'},review:{usagePolicy:'localReviewOnly'}},d.metadata);
   const notes=new Set(['effectSemanticsPending','classRuntimeIntegrationPending','precedencePending','homebrewLocalReviewOnly','distributionBlocked','homebrewClassGraphReviewPending']);
   if(publication)notes.add('homebrewClassPublicationRelationshipPending');
   const kind=raw.kind.endsWith('Feature')?'feature':raw.kind,payload={mechanics:{upstreamClassRecord:clone(e)}};
   if(raw.kind==='class')Object.assign(payload,projectClass(e,notes));
   if(kind==='feature'){
    if(!Array.isArray(e.entries)||!Number.isInteger(Number(e.level))||Number(e.level)<1||Number(e.level)>20)fail('homebrewClassFeatureStructurePending');
    payload.sourceType=raw.kind;payload.levelGained=Number(e.level);
    notes.add('featureGrantSemanticsPending');
   }
   for(const [field,note] of [['startingEquipment','startingEquipmentResolutionPending'],['multiclassing','multiclassPolicyPending'],['classTableGroups','resourceTableSemanticsPending'],['subclassTableGroups','resourceTableSemanticsPending'],['optionalfeatureProgression','selectionProgressionPending'],['additionalSpells','spellGrantChoicesPending'],['classSpells','classSpellListReviewPending'],['includeSubclassesFrom','classAliasPolicyPending'],['reskinOf','classAliasPolicyPending']])if(Object.hasOwn(e,field))notes.add(note);
   if(raw.kind==='subclass'&&(e.casterProgression||e.spellcastingAbility||e.subclassTableGroups))notes.add('subclassSpellcastingPending');
   const item={id:physicalCandidateId(raw),kind,name:e.name,source:{...source,...(e.page===undefined?{}:{page:String(e.page)})},
    identity:{canonicalKey:canonicalKey(raw.kind,e),precedenceScope:source.precedenceScope},
    precedence:{relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'homebrewEditorialReviewPending'},
    provenance:{origin:'homebrew',repository:'TheGiddyLimit/homebrew',commit,blob:row.blob,path:row.path,entityKey:raw.key,index:row.index,sourceCode:code,resolverVersion:'19A.3c.7',lineage:[]},
    payload,metadata:{reviewCodes:[...notes].sort(cmp),upstreamReprintedAs:[],homebrewReview:b,...(publication?{homebrewClassPublicationReview:publication}:{}),
     homebrewPolicy:{sourceId:b.sourceId,sourceFingerprint:b.sourceFingerprint,classification:b.classification,classificationProvisional:false,distribution:'blocked',activation:'review-required'}}};
   nodes.set(item.id,{row,raw,item,deps:new Set()});
  }catch(e){block(row,e.code||'homebrewClassProjectionPending');}
 }
 const provisional=[...mainItems,...[...nodes.values()].map(n=>n.item)],index=createReferenceIndex(records,provisional);
 const mainIds=new Set(mainItems.map(i=>i.id));
 const removed=new Map(),dependencies=new Map([...nodes].map(([id,node])=>[id,node.deps]));
 const remove=(node,code,detail,shape)=>{
  nodes.delete(node.item.id);block(node.row,code);
  removed.set(node.item.id,{row:node.row,code,detail,shape});
 };
 function failShape(code,shape){throw Object.assign(Error(code),{code,classBlockShape:shape});}
 // Resolve ambiguity counts only on failed lookup; never select a duplicate.
 function ambiguityShape(kind,target){
  let key;try{key=identity(kind,target);}catch{return shapeCode('AmbiguousOther');}
  const ns=scope.brewCodes.has(norm(target.source))?'homebrew':'main';
  const physical=records.filter(r=>r.origin===ns&&r.key===key).length;
  const projected=provisional.filter(i=>i.provenance.entityKey===key&&i.provenance.origin===(ns==='main'?'5etools':'homebrew')&&!i.metadata?.variantTemplateKey).length;
  return shapeCode(physical>1?'AmbiguousPhysicalIdentity':projected>1?'AmbiguousProjectedIdentity':'AmbiguousOther');
 }
 function endpoint(node,kind,target){
  const local=createQualifiedReviewIndex(records,provisional,scope,node.row.path,node.item.source.rulesEra,index);
  const result=local.lookup('homebrew',[kind],target);
  const item=index.byId.get(result.targetId);
  if(result.status!=='resolvedIdentity'||!item||item.source.rulesEra!==node.item.source.rulesEra){
   const status=result.status==='resolvedIdentity'&&item&&item.source.rulesEra!==node.item.source.rulesEra?'dependencyEditionPending':result.status;
   throw Object.assign(Error('homebrewClassEndpointPending'),{code:'homebrewClassEndpointPending',classEndpointCause:endpointCause(kind,status),
    ...(status==='ambiguousIdentity'?{classBlockShape:ambiguityShape(kind,target)}:{})});
  }
  node.deps.add(item.id);return item;
 }
 // Resolve feature ownership first so the progression pass can verify it.
 for(const node of [...nodes.values()]){
  const {raw,item}=node,e=raw.entity;
  try{
   if(raw.kind!=='class'){
    const owner=endpoint(node,'class',{name:e.className,source:e.classSource});
    item.payload.classId=owner.id;
   }
   if(raw.kind==='subclassFeature'){
    const owner=endpoint(node,'subclass',{name:e.subclassShortName,shortName:e.subclassShortName,source:e.subclassSource,className:e.className,classSource:e.classSource});
    item.payload.subclassId=owner.id;
   }
  }catch(e){remove(node,e.code||'homebrewClassOwnerPending',e.classEndpointCause,e.classBlockShape);}
 }
 for(const node of [...nodes.values()]){
  const {raw,item}=node,e=raw.entity;
  try{
   if(raw.kind==='subclassFeature'){
    const owner=index.byId.get(item.payload.subclassId);
    if(owner?.payload.classId!==item.payload.classId)fail('homebrewClassOwnerMismatch');
   }
   if(item.kind==='feature')continue;
   const field=raw.kind==='class'?'classFeatures':'subclassFeatures',targetKind=raw.kind==='class'?'classFeature':'subclassFeature';
   if(!Array.isArray(e[field]))fail('homebrewClassFeatureListPending');
   const seen=new Set(),levels=new Map(),links=[],retained=[];
   for(const value of e[field]){
    const uid=typeof value==='string'?value:value?.[targetKind];
    let t;try{t=featureTarget(targetKind,uid);}catch(e){failShape(e.code||'invalidFeatureUid',featureUidShape(targetKind,uid));}
    let target;try{target=endpoint(node,targetKind,t);}catch(e){
     if(e.classEndpointCause===endpointCause(targetKind,'unsupportedExpression')||e.classEndpointCause===endpointCause(targetKind,'sourceRequired'))e.classBlockShape=featureUidShape(targetKind,uid);
     throw e;
    }
    const level=Number(t.level);
    if(target.kind!=='feature'||target.payload.levelGained!==level||
       target.payload.classId!==(raw.kind==='class'?item.id:item.payload.classId))failShape('homebrewClassFeatureOwnerMismatch',featureOwnerShape(item,target,null,level));
    if(raw.kind==='subclass'&&target.payload.subclassId!==item.id){
     const original=index.byId.get(target.payload.subclassId),grant=crossOwner.candidate(item,original,target,value,level);
     if(!grant)failShape('homebrewClassFeatureOwnerMismatch',featureOwnerShape(item,target,original,level));
     node.deps.add(original.id);retained.push(grant);continue;
    }
    links.push({uid,featureId:target.id,level,raw:clone(value)});
    if(!seen.has(target.id)){
     seen.add(target.id);const at=levels.get(level)||[];at.push(target.id);levels.set(level,at);
    }
   }
   item.payload.featureIds=[...seen];item.payload.progression=[...levels].sort((a,b)=>a[0]-b[0]).map(([level,featureIds])=>({level,featureIds}));
   item.payload.mechanics.featureGrantReferences=links;
   if(retained.length){
    item.payload.mechanics.explicitCrossOwnerFeatureGrantReferences=retained;
    item.metadata.reviewCodes=[...new Set([...item.metadata.reviewCodes,crossOwner.marker])].sort(cmp);
   }
  }catch(e){remove(node,e.code||'homebrewClassProgressionPending',e.classEndpointCause,e.classBlockShape);}
 }
 // Original owners may sort after the recipient. Check their actual direct
 // progression only after all nodes have projected it; closure still removes
 // any dependent of a subsequently rejected node.
 for(const node of [...nodes.values()]){
  const i=node.item,grants=i.payload.mechanics.explicitCrossOwnerFeatureGrantReferences;
  if(grants&&!crossOwner.verifyHomebrewSubclassGrantProjection(i,index.byId))remove(node,'homebrewClassFeatureOwnerMismatch',undefined,shapeCode('OriginalProgressionPending'));
 }
 // Validate the typed projection before exposing any class endpoint. Local
 // owner links are checked above, and joint staging rechecks the whole graph.
 // All typed class graph edges are collected during owner/progression resolution.
 // Retain unrelated-condition context only if a later projection adds other
 // typed fields; current projection contains no such fields. Joint staging
 // still validates the complete graph and cross-pack references.
 const externalById=new Map(provisional.map(i=>[i.id,{id:i.id,kind:i.kind,...(i.kind==='condition'?{conditionId:i.payload.conditionId}:{})}]));
 for(const node of [...nodes.values()]){
  try{if(validate(packFor(node.item),{externalItems:[...node.deps].filter(id=>id!==node.item.id).map(id=>externalById.get(id)).filter(Boolean)}).ok!==true)fail('homebrewClassStagingPending');}
  catch(e){remove(node,e.code||'homebrewClassStagingPending');}
 }
 const reverse=new Map(),queue=[];
 for(const [id,n] of nodes){
  for(const dep of n.deps){const list=reverse.get(dep)||[];list.push(id);reverse.set(dep,list);}
  if([...n.deps].some(dep=>!nodes.has(dep)&&!mainIds.has(dep)))queue.push(id);
 }
 for(let i=0;i<queue.length;i++){
  const n=nodes.get(queue[i]);if(!n)continue;
  remove(n,'homebrewClassGraphNotClosed');for(const id of reverse.get(queue[i])||[])if(nodes.has(id))queue.push(id);
 }
 const causes=closureCauses(removed,dependencies);
 for(const [id,r] of removed){
  // Primary failure codes and blocked counts remain unchanged. Direct
  // endpoint failures and transitive graph failures receive secondary labels.
  if(r.code==='homebrewClassEndpointPending'||r.code==='homebrewClassGraphNotClosed'){
   for(const code of [...(causes.get(id)||new Set(['homebrewClassClosureRootOther']))].sort(cmp))
    diagnostics.push({row:r.row,code,blocked:false});
  }else if(r.shape)diagnostics.push({row:r.row,code:r.shape,blocked:false});
 }
 return {nodes:[...nodes.values()].sort((a,b)=>cmp(coord(a.row),coord(b.row))),diagnostics};
}
function classGraphReview(item,edges){
 const links=edges.filter(e=>!e.category||e.category==='reference'||e.category==='malformed').map(e=>({path:e.path,status:e.status,...(e.relation?{relation:e.relation}:{}),...(e.tag?{tag:e.tag}:{}),...(e.status==='resolvedIdentity'&&e.targetId?{targetId:e.targetId}:{}),activation:'review-required'}));
 item.metadata.homebrewClassGraphReview={activation:'review-required',runtimeEligible:false,links};
 return ['homebrewClassGraphReviewPending',...(item.payload.mechanics.explicitCrossOwnerFeatureGrantReferences?[crossOwner.marker]:[]),...(item.metadata.homebrewClassPublicationReview?['homebrewClassPublicationRelationshipPending']:[]),...(links.some(e=>e.status!=='resolvedIdentity')?['homebrewClassReferencePending']:[])];
}
module.exports={classKinds:kinds,buildHomebrewClassGraph,classGraphReview,verifyClassPublicationOutput};
