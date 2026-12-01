'use strict';
// Explicit structured references in an emitted Brew class feature can identify
// an owner context, but never prove acquisition, selection or execution.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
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
function buildOptionalFeatureOwnerEvidence(items,rows){
 const byId=new Map(items.map(i=>[i.id,i])),targets=new Map(),out=new Map();
 for(const item of items){
  if(item.kind!=='feature'||!item.payload?.mechanics?.upstreamFeature)continue;
  const q=qualified(item,'optionalfeature',rows);if(!q)continue;
  const k=key(q.p,item.source.rulesEra,q.raw.name,q.raw.source);
  targets.set(k,targets.has(k)?null:item);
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
 for(const [id,links] of out)out.set(id,{activation:'review-required',runtimeEligible:false,status:'explicitOwnerContextReview',links:links.sort((a,b)=>cmp(a.grantorId,b.grantorId)||cmp(a.path,b.path))});
 return out;
}
module.exports={buildOptionalFeatureOwnerEvidence};
