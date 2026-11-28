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
 // The observed corpus adds daily spells and replaces slot-based spells.
 // Preserve the exact tagged strings, slots and all other trait data.
 if(m.mode==='addSpells'||m.mode==='replaceSpells'){
  const add=m.mode==='addSpells',field=add?'daily':'spells';
  if(!allowed(['mode',field])||!rec(m[field])||!Object.keys(m[field]).length||
    !Array.isArray(entity.spellcasting)||!entity.spellcasting.length||!rec(entity.spellcasting[0]))fail('invalidModTarget');
  const trait=JSON.parse(JSON.stringify(entity.spellcasting[0]));
  const spell=x=>typeof x==='string'&&x.length>0&&x.trim()===x&&!x.includes('<$')&&!x.includes('{{');
  const list=x=>Array.isArray(x)&&x.every(spell);
  const keyOk=k=>add?/^(?:[1-9]|[1-9][0-9])e?$/.test(k):/^[0-9]$/.test(k);
  if(trait[field]!==undefined&&!rec(trait[field]))fail('invalidModTarget');
  const group=trait[field]??{};
  for(const [k,value] of Object.entries(m[field])){
   if(!keyOk(k)||!Array.isArray(value)||!value.length)fail('invalidModTarget');
   if(add){
    if(!list(value)||own(group,k)&&!list(group[k]))fail('invalidModTarget');
    group[k]=[...(group[k]??[]),...value];
   }else{
    if(value.some(v=>!rec(v)||Object.keys(v).some(p=>!['replace','with'].includes(p))||!spell(v.replace)||!list(Array.isArray(v.with)?v.with:[v.with])))fail('invalidModTarget');
    // Upstream skips a level not present on the first spellcasting trait.
    if(!own(group,k))continue;
    if(!rec(group[k])||!list(group[k].spells))fail('invalidModTarget');
    for(const v of value){
     const arr=group[k].spells,i=arr.indexOf(v.replace);
     if(i<0)fail('missingModTarget');
     arr.splice(i,1,...(Array.isArray(v.with)?v.with:[v.with]));
     arr.sort((a,b)=>a.toLowerCase()<b.toLowerCase()?-1:a.toLowerCase()>b.toLowerCase()?1:0);
    }
   }
  }
  if(add||trait[field]!==undefined)trait[field]=group;
  entity.spellcasting=[trait,...entity.spellcasting.slice(1)];return true;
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
