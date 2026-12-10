'use strict';
// Literal UID slots in explicitly recognized raw contexts, not a resolver.
// No default, selector expansion, inferred grant or alias.
const {parseUid}=require('./tag-uid-preview');
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const ptr=v=>String(v).replace(/~/g,'~0').replace(/\//g,'~1');
const kinds={spell:'spell',feat:'feat',optionalfeature:'optfeature',item:'item',race:'race',background:'background'};
function collectStructuredUidSources(value,kind,emit){
 const stats={parsed:0,unsupported:0,defaulted:0,selectors:0};
 function uid(raw,tag,path,context){
  if(typeof raw!=='string'){stats.unsupported++;return;}
  if(raw.includes('{@'))return; // inline scanner owns markup
  const parts=raw.split('|').map(s=>s.trim());
  const result=parseUid(tag,parts,{spellQualifier:tag==='spell'});
  if(result.status){stats.unsupported++;return;}
  stats.parsed++;if(result.defaulted)stats.defaulted++;
  const slots=tag==='classFeature'?[[2,'classSource'],[4,'source']]:tag==='subclassFeature'?[[2,'classSource'],[4,'subclassSource'],[6,'source']]:[[1,'source']];
  for(const [i,role] of slots){
   let code=parts[i];
   // parseUid accepts only the documented final spell #c qualifier.
   if(tag==='spell'&&result.qualifier&&i===parts.length-1)code=code?.split('#')[0];
   if(code)emit(code,path,{tag,slot:i,role,context});
  }
 }
 function list(values,tag,path,context){
  if(!Array.isArray(values)){stats.unsupported++;return;}
  values.forEach((v,i)=>{
   const at=path+'/'+i;
   if(typeof v==='string')uid(v,tag,at,context);
   else if(rec(v)&&rec(v.choose)&&Array.isArray(v.choose.from)){
    stats.selectors++;list(v.choose.from,tag,at+'/choose/from',context);
   }else if(rec(v)&&(Object.hasOwn(v,'choose')||Object.hasOwn(v,'all')))stats.selectors++;
   else stats.unsupported++;
  });
 }
 function recharge(v,path,context,attached){
  if(!rec(v)){stats.unsupported++;return;}
  for(const [type,block] of Object.entries(v)){
   const at=path+'/'+ptr(type);
   if(attached&&['ability','resourceName'].includes(type))continue;
   if((attached?['will','ritual','other']:['will','ritual','_']).includes(type))list(block,'spell',at,context);
   else if((attached?['rest','daily','limited','charges','resource']:['rest','daily','limited','resource']).includes(type)&&rec(block)){
    for(const [k,entries] of Object.entries(block))list(entries,'spell',at+'/'+ptr(k),context);
   }else stats.unsupported++;
  }
 }
 function features(raw,tag,path){
  if(!Array.isArray(raw)){stats.unsupported++;return;}
  raw.forEach((v,i)=>{
   const at=path+'/'+i;
   if(typeof v==='string')uid(v,tag,at,'featureList');
   else if(rec(v)&&typeof v[tag]==='string')uid(v[tag],tag,at+'/'+tag,'featureList');
   else stats.unsupported++;
  });
 }
 function equipment(groups,path){
  if(!Array.isArray(groups)){stats.unsupported++;return;}
  groups.forEach((g,i)=>{
   if(!rec(g)){stats.unsupported++;return;}
   for(const [option,entries] of Object.entries(g)){
    const at=path+'/'+i+'/'+ptr(option);
    if(!Array.isArray(entries)){stats.unsupported++;continue;}
    entries.forEach((v,j)=>{
     const p=at+'/'+j;
     if(typeof v==='string')uid(v,'item',p,'startingEquipment');
     else if(rec(v)&&typeof v.item==='string')uid(v.item,'item',p+'/item','startingEquipment');
     else if(!(rec(v)&&Object.keys(v).length===1&&typeof v.value==='number'))stats.selectors++;
    });
   }
  });
 }
 if(!rec(value))return stats;
 if(kind==='class'&&value.classFeatures!==undefined)features(value.classFeatures,'classFeature','/classFeatures');
 if(kind==='subclass'&&value.subclassFeatures!==undefined)features(value.subclassFeatures,'subclassFeature','/subclassFeatures');
 if(['race','subrace','background','class','subclass','feat','optionalfeature','classFeature','subclassFeature'].includes(kind)&&value.additionalSpells!==undefined){
  if(!Array.isArray(value.additionalSpells))stats.unsupported++;
  else value.additionalSpells.forEach((block,i)=>{
   if(!rec(block)){stats.unsupported++;return;}
   for(const [type,levels] of Object.entries(block)){
    if(['name','ability','resourceName'].includes(type))continue;
    const at='/additionalSpells/'+i+'/'+ptr(type);
    if(!['innate','known','prepared','expanded'].includes(type)||!rec(levels)){stats.unsupported++;continue;}
    for(const [level,v] of Object.entries(levels)){
     const p=at+'/'+ptr(level);
     if(Array.isArray(v))list(v,'spell',p,'additionalSpell');
     else recharge(v,p,'additionalSpell',false);
    }
   }
  });
 }
 if(['item','baseitem','magicvariant','itemGroup'].includes(kind)){
  for(const [field,tag] of [['baseItem','item'],['ammoType','item']])if(value[field]!==undefined)uid(value[field],tag,'/'+field,'itemReference');
  if(value.attachedSpells!==undefined){
   if(Array.isArray(value.attachedSpells))list(value.attachedSpells,'spell','/attachedSpells','attachedSpell');
   else recharge(value.attachedSpells,'/attachedSpells','attachedSpell',true);
  }
 }
 if(['background','race','subrace','class'].includes(kind)&&value.startingEquipment!==undefined){
  const raw=value.startingEquipment;
  equipment(rec(raw)&&Object.hasOwn(raw,'defaultData')?raw.defaultData:raw,rec(raw)&&Object.hasOwn(raw,'defaultData')?'/startingEquipment/defaultData':'/startingEquipment');
 }
 if(['background','race','subrace'].includes(kind)&&Array.isArray(value.feats))value.feats.forEach((g,i)=>{
  if(!rec(g)){stats.unsupported++;return;}
  for(const [k,v] of Object.entries(g))if(v===true)uid(k,'feat','/feats/'+i+'/'+ptr(k),'featGrantKey');else stats.selectors++;
 });
 if(Array.isArray(value.prerequisite))value.prerequisite.forEach((g,i)=>{
  if(!rec(g)){stats.unsupported++;return;}
  for(const [field,tag] of Object.entries(kinds))if(Object.hasOwn(g,field))list(g[field],tag,'/prerequisite/'+i+'/'+field,'prerequisite');
 });
 for(const field of ['conditionInflict','conditionImmune'])if(['spell','monster','race','subrace'].includes(kind)&&Array.isArray(value[field]))value[field].forEach((v,i)=>{
  if(typeof v==='string'&&v.includes('|'))uid(v,'condition','/'+field+'/'+i,'conditionReference');
 });
 // Explicit typed entry references only. A property named classFeature in
 // unrelated metadata does not acquire a UID interpretation.
 function entries(v,p,depth){
  if(depth>100)return;
  if(Array.isArray(v)){v.forEach((x,i)=>entries(x,p+'/'+i,depth+1));return;}
  if(!rec(v))return;
  const tag=v.type==='refClassFeature'?'classFeature':v.type==='refSubclassFeature'?'subclassFeature':v.type==='refOptionalfeature'?'optfeature':null;
  const field=tag==='optfeature'?'optionalfeature':tag;
  if(tag)uid(v[field],tag,p+'/'+field,'typedEntryReference');
  for(const [k,x] of Object.entries(v))if(typeof x==='object'&&x!==null)entries(x,p+'/'+ptr(k),depth+1);
 }
 if(value.entries!==undefined)entries(value.entries,'/entries',0);
 return stats;
}
module.exports={collectStructuredUidSources};
