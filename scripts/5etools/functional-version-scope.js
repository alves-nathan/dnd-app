'use strict';
// Exact nested version authorization. Parent/root accounting is unchanged.
const {versionSpecs}=require('./variant-lineage');
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const {subraceVersionDisplayName}=require('./origin-converter');
const {createHash}=require('node:crypto');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0;
const supported=new Set(['spell','monster','feat','optionalfeature','race','subrace']);
function describeVersionScope(r,value,sourceDecisions){
 if(r.origin!=='main'||r.lane!=='resolverEntity'||!supported.has(r.kind)||!Array.isArray(value?._versions))return [];
 const result=[];
 for(const [containerIndex,container] of value._versions.entries()){
  let specs;
  try{specs=versionSpecs(container,{functional:r.kind==='monster'});}catch(e){specs=[{implementation:null,status:e.code||'versionExpansionError'}];}
  for(const v of specs){
   const source=text(v.spec?.source)?v.spec.source:null,name=text(v.spec?.name)?v.spec.name:null,sourceId=JSON.stringify([r.origin,source]);
   const decision=sourceDecisions.get(sourceId);
   result.push({containerIndex,implementation:v.implementation,sourceId,name,disposition:r.disposition!=='included'?'parentNotIncluded':v.status||!source||!name?'identityPending':decision==='include'?'included':decision==='exclude'?'excluded':'sourcePending',specFingerprint:v.spec?digest(v.spec):null});
  }
 }
 return result;
}
function versionAuthorization(plan){
 const byRoot=new Map(plan.rows.filter(r=>r.versions?.length).map(r=>[coord(r),r]));
 return (record,location,spec)=>{
  const r=byRoot.get(coord(record));
  const v=r?.versions.find(v=>v.containerIndex===location.containerIndex&&v.implementation===location.implementation);
  return !!(r?.disposition==='included'&&v?.disposition==='included'&&v.sourceId===JSON.stringify([record.origin,spec.source])&&v.name===spec.name&&v.specFingerprint===digest(spec));
 };
}
function verifyVersionOutput(row,item){
 const v=item.metadata?.versionOrigin,p=item.provenance;
 if(!v||v.parentKey!==p.entityKey)return false;
 let key;try{key=JSON.parse(v.versionKey);}catch{return false;}
 let name=item.name;
 if(row.kind==='race'||row.kind==='subrace'){
  try{
   const m=item.payload?.mechanics;
   const entity=row.kind==='subrace'?m?.subraceRecord:m?.upstreamOrigin;
   if(item.kind!=='species'||item.metadata.upstreamKind!==row.kind||!entity||entity.source!==p.sourceCode||identity(row.kind,entity)!==v.versionKey)return false;
   const parentKey=JSON.parse(v.parentKey);
   if(!Array.isArray(parentKey)||parentKey[0]!==row.kind||parentKey[2]!==JSON.parse(row.sourceId)[1].trim().toLowerCase())return false;
   name=entity.name;
   if(row.kind==='subrace'){
    if(parentKey.length!==5||key.length!==5||parentKey[3]!==key[3]||parentKey[4]!==key[4]||identity('race',m.parent)!==m.parent.key||m.parent.key!==identity('race',{name:entity.raceName,source:entity.raceSource})||item.name!==subraceVersionDisplayName(m.parent.name,name)||m.upstreamOrigin?.name!==item.name||m.upstreamOrigin?.source!==p.sourceCode||identity('subrace',m.versionBaseSubrace,{allowUnnamedSubrace:true})!==v.parentKey)return false;
   }else if(parentKey.length!==3||key.length!==3||item.name!==name)return false;
   if(item.id!=='upstream:main:species:'+createHash('sha256').update(v.versionKey).digest('hex'))return false;
  }catch{return false;}
 }else if(!Array.isArray(key)||key.length!==3)return false;
 return Array.isArray(key)&&key[0]===row.kind&&key[1]===name.trim().toLowerCase()&&key[2]===p.sourceCode.trim().toLowerCase()&&row.disposition==='included'&&Array.isArray(row.versions)&&row.versions.some(n=>n.disposition==='included'&&n.containerIndex===v.containerIndex&&n.implementation===v.implementation&&n.sourceId===JSON.stringify([row.origin,p.sourceCode])&&n.name===name&&n.specFingerprint===v.specFingerprint);
}
module.exports={describeVersionScope,versionAuthorization,verifyVersionOutput};
