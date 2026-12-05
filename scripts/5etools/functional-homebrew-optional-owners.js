'use strict';
// Explicit structured references in an emitted Brew class feature can identify
// an owner context, but never prove acquisition, selection or execution.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const {normalizeSchedule}=require('./semantic-eligibility');
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=(p,k)=>JSON.stringify(['homebrew',p.path,k,p.index]);
const key=(p,era,name,source)=>JSON.stringify([p.path,era,name,source]);
function qualified(item,kind,rows){
 const p=item?.provenance,raw=item?.payload?.mechanics?.[kind==='optionalfeature'?'upstreamFeature':'upstreamClassRecord'];
 if(p?.origin!=='homebrew'||!rec(raw)||p.lineage?.length!==0||item.source?.status!=='needsReview'||!['2014','2024'].includes(item.source.rulesEra))return null;
 const row=rows.get(coord(p,kind));
 if(row?.disposition!=='included'||!row.homebrewReview||row.blob!==p.blob||row.sourceId!==JSON.stringify(['homebrew',raw.source])||row.homebrewReview.rulesEra!==item.source.rulesEra||row.homebrewReview.sourceId!==item.source.id||raw.name!==item.name||raw.source!==p.sourceCode||digest(raw)!==row.valueFingerprint)return null;
 try{if(identity(kind,raw)!==p.entityKey)return null;}catch{return null;}
 return {p,raw,row};
}
// A finite list of literal categories can witness overlap. This is not a
// conclusion that the selector grants every member, nor a choice count.
function literalCategories(v){
 return Array.isArray(v)&&v.length>0&&v.every(c=>typeof c==='string'&&c.length>0&&c.trim()===c&&!/[{}#*|\r\n]/.test(c))&&new Set(v).size===v.length?v:null;
}
function buildOptionalFeatureOwnerEvidence(items,rows,referencePacks=[]){
 const byId=new Map(items.map(i=>[i.id,i])),targets=new Map(),out=new Map(),selectors=new Map();
 const crossFile=createCrossFileOwnerLookup(items,rows,referencePacks);
 for(const item of items){
  if(item.kind!=='feature'||!item.payload?.mechanics?.upstreamFeature)continue;
  const q=qualified(item,'optionalfeature',rows);if(!q)continue;
  const k=key(q.p,item.source.rulesEra,q.raw.name,q.raw.source);
  targets.set(k,targets.has(k)?null:item);
 }
 // Index only uniquely emitted local targets with finite literal categories.
 // A multi-category intersection is candidate evidence only.
 for(const target of targets.values()){
  if(!target)continue;
  const q=qualified(target,'optionalfeature',rows),codes=literalCategories(q.raw.featureType);
  if(!codes)continue;
  for(const code of codes){
   const k=key(q.p,target.source.rulesEra,code,q.raw.source),list=selectors.get(k)||[];
   list.push({target,codes});selectors.set(k,list);
  }
 }
 for(const owner of items){
  if(!['class','subclass'].includes(owner.kind))continue;
  const q=qualified(owner,owner.kind,rows);
  if(!q||!Array.isArray(q.raw.optionalfeatureProgression))continue;
  const cls=owner.kind==='class'?owner:byId.get(owner.payload.classId);
  if(!qualified(cls,'class',rows)||cls.kind!=='class'||cls.source.rulesEra!==owner.source.rulesEra)continue;
  for(const [ordinal,v] of q.raw.optionalfeatureProgression.entries()){
   if(!rec(v)||Object.keys(v).some(k=>!['name','featureType','progression'].includes(k)))continue;
   const codes=literalCategories(v.featureType);if(!codes)continue;
   const schedule=normalizeSchedule(v.progression);
   if(schedule.status!=='structured'||!(schedule.scope==='context'?schedule.count>0:schedule.entries.some(e=>e.count>0)))continue;
   const matched=new Map();
   for(const code of codes)for(const {target,codes:targetCodes} of selectors.get(key(q.p,owner.source.rulesEra,code,q.raw.source))||[]){
    const value=matched.get(target.id)||{target,targetCodes,matchedCodes:[]};
    value.matchedCodes.push(code);matched.set(target.id,value);
   }
   for(const {target,targetCodes,matchedCodes} of matched.values()){
    const selector=codes.length===1&&targetCodes.length===1?{field:'featureType',code:codes[0]}:{field:'featureType',declaredCodes:[...codes],targetCodes:[...targetCodes],matchedCodes,matchBasis:'literalCategoryOverlap',selectionSemantics:'notEstablished'};
    const list=out.get(target.id)||[];
    list.push({grantorId:owner.id,classId:cls.id,...(owner.kind==='subclass'?{subclassId:owner.id}:{}),path:'/optionalfeatureProgression/'+ordinal,context:'selectorCandidate',selector,schedule,inputFingerprint:q.row.valueFingerprint});
    out.set(target.id,list);
   }
  }
 }
 for(const item of items){
  const kind=item.payload?.sourceType;
  if(item.kind!=='feature'||!['classFeature','subclassFeature'].includes(kind))continue;
  const q=qualified(item,kind,rows);if(!q)continue;
  const cls=byId.get(item.payload.classId),sub=kind==='subclassFeature'?byId.get(item.payload.subclassId):null;
  const c=qualified(cls,'class',rows),s=sub?qualified(sub,'subclass',rows):null;
  if(!c||kind==='subclassFeature'&&!s||cls.kind!=='class'||sub&&(sub.kind!=='subclass'||sub.payload.classId!==cls.id))continue;
  const owner=sub??cls,era=item.source.rulesEra;
  if(owner.source.rulesEra!==era||cls.source.rulesEra!==era)continue;
  if(!owner.payload.progression?.some(g=>g.level===item.payload.levelGained&&g.featureIds.includes(item.id)))continue;
  function walk(entries,path,choice,depth){
   if(!Array.isArray(entries)||depth>32)return;
   for(const [i,v] of entries.entries()){
    if(!rec(v))continue;
    const at=path+'/'+i;
    if(v.type==='refOptionalfeature'&&Object.keys(v).every(k=>['type','optionalfeature'].includes(k))&&typeof v.optionalfeature==='string'){
     const parts=v.optionalfeature.split('|');
     if(parts.length!==2||!parts.every(x=>x&&x.trim()===x&&!/[{}#\r\n]/.test(x)))continue;
     // Local behavior is unchanged. Only exact, explicitly declared cross-file
     // dependencies with a fully bound private metadata witness are added.
     const [name,source]=parts;
     const local=source===q.raw.source?targets.get(key(q.p,era,name,source)):null;
     const cross=local?null:crossFile(item,q,name,source);
     const target=local??cross?.target;if(!target)continue;
     const list=out.get(target.id)||[];
     list.push({grantorId:item.id,classId:cls.id,...(sub?{subclassId:sub.id}:{}),level:item.payload.levelGained,path:at+'/optionalfeature',uid:v.optionalfeature,context:choice?'choiceReference':'structuredReference',inputFingerprint:q.row.valueFingerprint,...(cross?{dependencyWitness:cross.witness}:{})});
     out.set(target.id,list);
    }else if(['entries','options'].includes(v.type))walk(v.entries,at+'/entries',choice||v.type==='options',depth+1);
   }
  }
  walk(q.raw.entries,'/entries',false,0);
 }
 for(const [id,links] of out)out.set(id,{activation:'review-required',runtimeEligible:false,status:links.some(v=>v.context!=='selectorCandidate')?'explicitOwnerContextReview':'selectorCandidateReview',links:links.sort((a,b)=>cmp(a.grantorId,b.grantorId)||cmp(a.path,b.path))});
 return out;
}
// Only invoked after reference pack validation in assembly/readback; also
// rebind raw metadata and all selected target roots to the plan here.
function createCrossFileOwnerLookup(items,rows,referencePacks){
 // Local-only conversion calls have no private metadata; avoid scanning the
 // entire plan and requalifying every optional feature for a disabled lane.
 if(!referencePacks.some(p=>p.records.some(r=>r.provenance?.origin==='homebrew'&&r.provenance.kind==='_meta'&&r.usage==='auxiliaryPending'&&Array.isArray(r.content?.dependencies?.optionalfeature)&&r.content.dependencies.optionalfeature.length>0)))return ()=>null;
 const metadata=new Map(),roots=new Map(),outputs=new Map(),mainCodes=new Set(),cache=new Map();
 const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
 for(const row of rows.values()){
  const [origin,source]=JSON.parse(row.sourceId);
  if(origin==='main'&&norm(source))mainCodes.add(norm(source));
  if(origin==='main')for(const v of row.versions??[]){const [,s]=JSON.parse(v.sourceId);if(norm(s))mainCodes.add(norm(s));}
  if(origin==='homebrew'&&row.kind==='optionalfeature'&&row.rootArray===true){
   const k=norm(source),list=roots.get(k)||[];list.push(row);roots.set(k,list);
  }
 }
 for(const pack of referencePacks)for(const ref of pack.records){
  const p=ref.provenance;
  if(p?.origin!=='homebrew'||p.kind!=='_meta'||p.index!==null||ref.usage!=='auxiliaryPending')continue;
  const row=rows.get(coord(p,'_meta')),b=row?.homebrewReview;
  if(!row||row.disposition!=='included'||!b||b.path!==p.path||b.blob!==p.blob||row.valueFingerprint!==p.inputFingerprint||b.fileMetadataFingerprint!==row.valueFingerprint||digest(ref.content)!==row.valueFingerprint||ref.sourceId!==row.sourceId)continue;
  metadata.set(p.path,metadata.has(p.path)?null:{row,ref});
 }
 for(const item of items){
  const q=qualified(item,'optionalfeature',rows);if(!q||item.kind!=='feature')continue;
  const k=coord(q.p,'optionalfeature'),list=outputs.get(k)||[];list.push(item);outputs.set(k,list);
 }
 return (grantor,q,name,source)=>{
  if(source===q.raw.source||mainCodes.has(norm(source)))return null;
  const era=grantor.source.rulesEra,meta=metadata.get(q.p.path),review=grantor.metadata?.homebrewDependencyReview;
  if(!meta||meta.row.sourceId!==q.row.sourceId||meta.row.blob!==q.row.blob||meta.row.homebrewReview.sourceId!==grantor.source.id||meta.row.homebrewReview.rulesEra!==era||review?.scopeStatus!=='scopeReady'||review.activation!=='review-required'||review.runtimeEligible!==false||!Array.isArray(review.edges))return null;
  const ck=JSON.stringify([q.p.path,era,source,digest(review.edges)]);
  let bound=cache.get(ck);
  if(!cache.has(ck)){
   bound=null;
   const declarations=meta.ref.content?.dependencies?.optionalfeature;
   const edges=review.edges.filter(e=>e.field==='dependencies'&&e.kind==='optionalfeature'&&e.source===source&&e.status==='homebrewSelectedScope'&&e.origin==='homebrew'&&e.targetPath!==q.p.path&&e.endpointEvidence?.status==='verifiedDirectOutputs');
   const candidates=roots.get(norm(source))||[];
   if(Array.isArray(declarations)&&declarations.filter(v=>v===source).length===1&&edges.length===1&&candidates.length>0){
    const e=edges[0],targetByName=new Map(),witnesses=[];
    let valid=e.selectedOccurrences===candidates.length;
    for(const row of candidates){
     const k=JSON.stringify(['homebrew',row.path,row.kind,row.index]),list=outputs.get(k)||[],target=list[0],t=target&&qualified(target,'optionalfeature',rows);
     if(row.sourceId!==JSON.stringify(['homebrew',source])||row.path!==e.targetPath||row.disposition!=='included'||list.length!==1||!t||target.source.rulesEra!==era||targetByName.has(t.raw.name)){valid=false;break;}
     targetByName.set(t.raw.name,target);
     witnesses.push({coordinate:k,inputFingerprint:row.valueFingerprint,entityKey:t.p.entityKey,itemId:target.id});
    }
    if(valid)bound={targetByName,witness:{scope:'explicitCrossFileDependency',metadataReferenceId:meta.ref.id,metadataInputFingerprint:meta.row.valueFingerprint,dependencySource:source,targetPath:e.targetPath,rulesEra:era,verifiedOccurrences:witnesses.length,endpointFingerprint:digest(witnesses.sort((a,b)=>cmp(a.coordinate,b.coordinate))),semanticClosure:'notEstablished',runtimeEligible:false}};
   }
   cache.set(ck,bound);
  }
  const target=bound?.targetByName.get(name);
  return target?{target,witness:bound.witness}:null;
 };
}
function summarizeCrossFileOwners(items){
 let targets=0,links=0;
 for(const item of items){
  const n=(item.metadata?.homebrewOptionalFeatureOwnerReview?.links||[]).filter(l=>l.dependencyWitness?.scope==='explicitCrossFileDependency').length;
  if(n){targets++;links+=n;}
 }
 return {targets,links,semanticClosureEstablished:0,runtimeEligible:false};
}
module.exports={buildOptionalFeatureOwnerEvidence,summarizeCrossFileOwners};
