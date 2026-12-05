'use strict';
// Deterministic subset of 5e.tools variableResolver and creature copy modifiers.
// Never evaluates upstream JS, arbitrary formulae or runtime-dependent stats.
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const bad=new Set(['__proto__','prototype','constructor']);
const fail=code=>{throw Object.assign(Error(code),{code});};
const abilities=new Set(['str','dex','con','int','wis','cha']);
const skills=Object.freeze({athletics:'str',acrobatics:'dex','sleight of hand':'dex',stealth:'dex',arcana:'int',history:'int',investigation:'int',nature:'int',religion:'int','animal handling':'wis',insight:'wis',medicine:'wis',perception:'wis',survival:'wis',deception:'cha',intimidation:'cha',performance:'cha',persuasion:'cha'});
const sizes=['T','S','M','L','H','G'];
// Standard CR XP table, as used by the pinned Parser.crToXpNumber.
const xpByCr=Object.freeze(Object.fromEntries([
 ['0',10],['1/8',25],['1/4',50],['1/2',100],
 ...[200,450,700,1100,1800,2300,2900,3900,5000,5900,7200,8400,10000,11500,13000,15000,18000,20000,22000,25000,33000,41000,50000,62000,75000,90000,105000,120000,135000,155000].map((xp,i)=>[String(i+1),xp])
]));
const numeric=x=>typeof x==='number'?x:typeof x==='string'&&/^[+-]?\d+$/.test(x)?Number(x):NaN;
function ability(entity,key){
 if(!abilities.has(key)||!Number.isInteger(entity[key])||entity[key]<1||entity[key]>30)fail('dynamicAbilityPending');
 return Math.floor((entity[key]-10)/2);
}
function proficiency(entity){
 const raw=rec(entity.cr)?entity.cr.cr:entity.cr;
 const n=typeof raw==='string'&&['1/8','1/4','1/2'].includes(raw)?({ '1/8':0.125,'1/4':0.25,'1/2':0.5})[raw]:numeric(raw);
 if(entity.pbNote!==undefined||!Number.isFinite(n)||n<0||n>30||n>=1&&!Number.isInteger(n)||n<1&&![0,0.125,0.25,0.5].includes(n))fail('dynamicProficiencyPending');
 return n<5?2:Math.ceil(n/4)+1;
}
function shortName(entity,title){
 if(typeof entity.name!=='string'||!entity.name.trim()||entity.name.includes('<$')||entity.name.includes('{@'))fail('dynamicNamePending');
 const named=entity.isNamedCreature===true,prefix=named?'':title?'The ':'the ';
 if(entity.shortName===true)return prefix+entity.name;
 if(entity.shortName!==undefined&&entity.shortName!==false&&entity.shortName!==null&&typeof entity.shortName!=='string')fail('dynamicNamePending');
 if(entity.shortName){
  if(entity.shortName.includes('<$')||entity.shortName.includes('{@'))fail('dynamicNamePending');
  // Upstream title-casing of multiword proper names is not approximated.
  if(named&&title&&!/^[A-Za-z]+$/.test(entity.shortName))fail('dynamicNamePending');
  return prefix+(named?(title?entity.shortName[0].toUpperCase()+entity.shortName.slice(1).toLowerCase():entity.shortName):entity.shortName.toLowerCase());
 }
 const base=entity.name.split(',')[0].replace(/(?:adult|ancient|young) \w+ (dragon|dracolich)/gi,'$1');
 return prefix+(named?base.split(' ')[0]:base.toLowerCase());
}
function sizeMultiplier(entity){
 if(!Array.isArray(entity.size)||entity.size.length!==1||!sizes.includes(entity.size[0]))fail('dynamicSizePending');
 return ({L:2,H:3,G:4})[entity.size[0]]??1;
}
function resolveToken(entity,token){
 const [mode,detail,...rest]=token.split('__');
 if(rest.length)fail('dynamicValuePending');
 if(mode==='name'&&detail===undefined&&typeof entity.name==='string'&&entity.name.trim())return entity.name;
 if(['short_name','title_short_name'].includes(mode)&&detail===undefined)return shortName(entity,mode==='title_short_name');
 if(['dc','spell_dc'].includes(mode))return String(8+ability(entity,detail)+proficiency(entity));
 if(mode==='to_hit'){const n=ability(entity,detail)+proficiency(entity);return (n>=0?'+':'')+n;}
 if(mode==='damage_mod'){const n=ability(entity,detail);return n===0?'':n>0?' + '+n:' - '+Math.abs(n);}
 if(mode==='size_mult'){
  if(detail===undefined)return String(sizeMultiplier(entity));
  if(!/^\d+(?:\.\d+)?$/.test(detail))fail('dynamicValuePending');
  const n=Math.floor(sizeMultiplier(entity)*Number(detail));if(!Number.isSafeInteger(n))fail('dynamicValuePending');return String(n);
 }
 if(mode==='damage_avg'){
  const m=/^(\d+(?:\.\d+)?)\s*([+-])\s*(str|dex|con|int|wis|cha)$/.exec(detail??'');
  if(!m)fail('dynamicValuePending');
  const n=Math.floor(Number(m[1])+(m[2]==='+'?1:-1)*ability(entity,m[3]));
  if(!Number.isSafeInteger(n))fail('dynamicValuePending');return String(n);
 }
 fail('dynamicValuePending');
}
function resolveCreatureModVariables(entity,mods){
 function walk(v){
  if(typeof v==='string'){
   const out=v.replace(/<\$([^$<>]+)\$>/g,(_,token)=>resolveToken(entity,token));
   if(out.includes('<$')||out.includes('{{'))fail('dynamicValuePending');
   return out;
  }
  if(Array.isArray(v))return v.map(walk);
  if(rec(v)){
   const out={};
   for(const [k,x] of Object.entries(v)){
    if(bad.has(k)||k.includes('<$')||k.includes('{{'))fail('unsafeProperty');
    out[k]=walk(x);
   }
   return out;
  }
  return v;
 }
 return walk(mods);
}
function applyCreatureRootOperation(entity,m){
 const allowed=keys=>Object.keys(m).every(k=>keys.includes(k));
 if(m.mode==='scalarMultXp'){
  if(!allowed(['mode','scalar','floor'])||typeof m.scalar!=='number'||!Number.isFinite(m.scalar)||m.scalar<0||
    m.floor!==undefined&&typeof m.floor!=='boolean')fail('invalidModTarget');
  const raw=entity.cr,cr=rec(raw)?raw.cr:raw;
  if(!['string','number'].includes(typeof cr)||!own(xpByCr,String(cr)))fail('invalidModTarget');
  if(rec(raw)&&own(raw,'xp')&&(!Number.isSafeInteger(raw.xp)||raw.xp<0))fail('invalidModTarget');
  // Mirror the upstream truthy XP override (zero falls back to the CR table).
  const xp=rec(raw)&&raw.xp?raw.xp:xpByCr[String(cr)];
  const value=m.floor===true?Math.floor(xp*m.scalar):xp*m.scalar;
  if(!Number.isSafeInteger(value)||value<0)fail('invalidModTarget');
  entity.cr={...(rec(raw)?raw:{cr:raw}),xp:value};
  return true;
 }
 // Apply the upstream monotonic sense upgrade, restricted to known
 // sense types and literal numeric ranges. Preserve unrelated senses.
 if(m.mode==='addSenses'){
  const types=new Set(['blindsight','darkvision','tremorsense','truesight']);
  const incoming=Array.isArray(m.senses)?m.senses:[m.senses];
  if(!allowed(['mode','senses'])||!incoming.length||
    incoming.some(s=>!rec(s)||Object.keys(s).some(k=>!['type','range'].includes(k))||!types.has(s.type)||!Number.isSafeInteger(s.range)||s.range<0)||
    entity.senses!==undefined&&(!Array.isArray(entity.senses)||entity.senses.some(s=>typeof s!=='string')))fail('invalidModTarget');
  const next=[...(entity.senses??[])];
  for(const s of incoming){
   const re=new RegExp(s.type+' (\\d+)','i');
   const i=next.findIndex(x=>re.test(x));
   const label=s.type+' '+s.range+' ft.';
   if(i<0)next.push(label);
   else if(Number(re.exec(next[i])[1])<s.range)next[i]=label;
  }
  entity.senses=next;return true;
 }
 // Expand only the explicit spell-list operations defined by the pinned
 // copyApplier. No spell identity normalization or runtime grants.
 if(['addSpells','replaceSpells','removeSpells'].includes(m.mode)){
  const add=m.mode==='addSpells',replace=m.mode==='replaceSpells';
  const flat=['constant','will','ritual'];
  const timed=['recharge','legendary','charges','rest','restLong','daily','weekly','monthly','yearly'];
  // The upstream flat removal calls filter without assigning its result.
  // Leave that ambiguous operation pending rather than silently remove or
  // claim successful removal when nothing changed.
  const fields=add?['spells',...flat,...timed]:replace?['spells','daily']:['spells',...timed];
  if(!allowed(['mode',...fields,...(add?['name']:[])])||!fields.some(f=>own(m,f))||
    !Array.isArray(entity.spellcasting)||!entity.spellcasting.length||!entity.spellcasting.every(rec))fail('invalidModTarget');
  const spell=x=>typeof x==='string'&&x.length>0&&x.trim()===x&&!x.includes('<$')&&!x.includes('{{');
  const list=x=>Array.isArray(x)&&x.every(spell);
  let index=0;
  if(own(m,'name')){
   if(!spell(m.name))fail('invalidModTarget');
   const matches=entity.spellcasting.map((t,i)=>t.name===m.name?i:-1).filter(i=>i>=0);
   if(matches.length!==1)fail('invalidModTarget');
   index=matches[0];
  }
  const trait=JSON.parse(JSON.stringify(entity.spellcasting[index]));
  const sort=a=>a.sort((x,y)=>x.toLowerCase()<y.toLowerCase()?-1:x.toLowerCase()>y.toLowerCase()?1:0);
  function replaceList(arr,ops){
   if(!list(arr)||!Array.isArray(ops)||!ops.length||ops.some(v=>!rec(v)||Object.keys(v).some(k=>!['replace','with'].includes(k))||!spell(v.replace)||!list(Array.isArray(v.with)?v.with:[v.with])))fail('invalidModTarget');
   for(const v of ops){
    const i=arr.indexOf(v.replace);if(i<0)fail('missingModTarget');
    arr.splice(i,1,...(Array.isArray(v.with)?v.with:[v.with]));sort(arr);
   }
  }
  function validLevel(v){
   return rec(v)&&Object.keys(v).length>0&&Object.keys(v).every(k=>k==='spells'?list(v[k]):['slots','lower'].includes(k)&&Number.isSafeInteger(v[k])&&v[k]>=0&&v[k]<=99);
  }
  for(const f of fields){
   if(!own(m,f))continue;
   const value=m[f];
   if(flat.includes(f)){
    if(!list(value)||!value.length||own(trait,f)&&!list(trait[f]))fail('invalidModTarget');
    trait[f]=[...(trait[f]??[]),...value];continue;
   }
   if(!rec(value)||!Object.keys(value).length||own(trait,f)&&!rec(trait[f]))fail('invalidModTarget');
   // A level-map must exist for slot-based operations in the pinned
   // implementation. Retain the historical functional skip for absent
   // replacement/removal levels, without fabricating a spellcasting map.
   if(f==='spells'&&add&&!own(trait,f))fail('invalidModTarget');
   const group=trait[f]??{};
   for(const [k,v] of Object.entries(value)){
    if(!(f==='spells'?/^[0-9]$/:/^(?:[1-9]|[1-9][0-9])e?$/).test(k))fail('invalidModTarget');
    if(f==='spells'&&add){
     if(!validLevel(v))fail('invalidModTarget');
     if(!own(group,k)){group[k]=JSON.parse(JSON.stringify(v));continue;}
     if(!rec(group[k]))fail('invalidModTarget');
     const level=group[k];
     for(const [field,incoming] of Object.entries(v)){
      if(field==='spells'){
       if(own(level,field)&&!list(level[field]))fail('invalidModTarget');
       level[field]=own(level,field)?sort([...level[field],...incoming]):[...incoming];
      }else{
       if(own(level,field)&&(!Number.isSafeInteger(level[field])||level[field]<0))fail('invalidModTarget');
       level[field]=incoming;
      }
     }
     continue;
    }
    if(replace){
     // Validate even when an absent slot level is skipped.
     if(!Array.isArray(v)||!v.length||v.some(x=>!rec(x)||Object.keys(x).some(p=>!['replace','with'].includes(p))||!spell(x.replace)||!list(Array.isArray(x.with)?x.with:[x.with])))fail('invalidModTarget');
     if(f==='spells'&&!own(group,k))continue;
     if(f==='spells'&&!rec(group[k]))fail('invalidModTarget');
     replaceList(f==='spells'?group[k].spells:group[k],v);
     continue;
    }
    if(!list(v)||!v.length)fail('invalidModTarget');
    if(add){
     if(own(group,k)&&!list(group[k]))fail('invalidModTarget');
     group[k]=[...(group[k]??[]),...v];
    }else if(f==='spells'){
     if(!own(group,k))continue;
     if(!rec(group[k]))fail('invalidModTarget');
     if(!own(group[k],'spells'))continue;
     if(!list(group[k].spells))fail('invalidModTarget');
     group[k].spells=group[k].spells.filter(s=>!v.includes(s));
    }else{
     if(!list(group[k]))fail('invalidModTarget');
     group[k]=group[k].filter(s=>!v.includes(s));
    }
   }
   if(add||own(trait,f))trait[f]=group;
  }
  entity.spellcasting=entity.spellcasting.map((t,i)=>i===index?trait:t);return true;
 }
 if(['addSaves','addSkills','addAllSaves','addAllSkills'].includes(m.mode)){
  const saves=m.mode.endsWith('Saves'),field=saves?'saves':'skills',target=saves?'save':'skill';
  if(!allowed(['mode',field]))fail('invalidModTarget');
  const mapping=m.mode.startsWith('addAll')?Object.fromEntries((saves?[...abilities]:Object.keys(skills)).map(k=>[k,m[field]])):m[field];
  if(!rec(mapping)||!Object.keys(mapping).length||entity[target]!==undefined&&!rec(entity[target]))fail('invalidModTarget');
  const previous=entity[target]??{},next={...previous};
  for(const [key,mode] of Object.entries(mapping)){
   const attr=saves?(abilities.has(key)?key:null):own(skills,key)?skills[key]:null;
   if(!attr||![1,2].includes(mode))fail('invalidModTarget');
   const value=ability(entity,attr)+mode*proficiency(entity);
   if(own(previous,key)&&!Number.isSafeInteger(numeric(previous[key])))fail('invalidModTarget');
   if(!own(previous,key)||numeric(previous[key])<value)next[key]=value>=0?'+'+value:value;
  }
  entity[target]=next;return true;
 }
 if(m.mode==='maxSize'){
  if(!allowed(['mode','max'])||!sizes.includes(m.max)||!Array.isArray(entity.size)||!entity.size.length||entity.size.some(x=>!sizes.includes(x)))fail('invalidModTarget');
  const selected=[...entity.size].sort((a,b)=>sizes.indexOf(a)-sizes.indexOf(b)).filter(x=>sizes.indexOf(x)<=sizes.indexOf(m.max));
  entity.size=selected.length?selected:[m.max];return true;
 }
 return false;
}
module.exports={resolveCreatureModVariables,applyCreatureRootOperation};
