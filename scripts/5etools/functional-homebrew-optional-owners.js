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
function buildOptionalFeatureOwnerEvidence(items,rows){
 const byId=new Map(items.map(i=>[i.id,i])),targets=new Map(),out=new Map(),selectors=new Map();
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
     // Exact local source/file only. Cross-file, defaults and selector families
     // require additional evidence and remain outside this owner projection.
     const [name,source]=parts;
     if(source!==q.raw.source)continue;
     const target=targets.get(key(q.p,era,name,source));if(!target)continue;
     const list=out.get(target.id)||[];
     list.push({grantorId:item.id,classId:cls.id,...(sub?{subclassId:sub.id}:{}),level:item.payload.levelGained,path:at+'/optionalfeature',uid:v.optionalfeature,context:choice?'choiceReference':'structuredReference',inputFingerprint:q.row.valueFingerprint});
     out.set(target.id,list);
    }else if(['entries','options'].includes(v.type))walk(v.entries,at+'/entries',choice||v.type==='options',depth+1);
   }
  }
  walk(q.raw.entries,'/entries',false,0);
 }
 for(const [id,links] of out)out.set(id,{activation:'review-required',runtimeEligible:false,status:links.some(v=>v.context!=='selectorCandidate')?'explicitOwnerContextReview':'selectorCandidateReview',links:links.sort((a,b)=>cmp(a.grantorId,b.grantorId)||cmp(a.path,b.path))});
 return out;
}
module.exports={buildOptionalFeatureOwnerEvidence};
