'use strict';

// Conservative, offline staging resolver. Unsupported operations never emit a partial entity.
const { openSnapshot } = require('./inventory');
const fs = require('node:fs');
const { isDeepStrictEqual } = require('node:util');
const {resolveCreatureModVariables,applyCreatureRootOperation}=require('./functional-creature-mods');
const path = require('node:path');
const kinds = new Set(['class','subclass','classFeature','subclassFeature','race','subrace','background','feat','spell','monster','item','baseitem','itemGroup','magicvariant','optionalfeature','condition','disease','status','action','variantrule','legendaryGroup','reward','vehicle','trap','hazard','object','psionic','charoption','facility','itemProperty','itemType','itemMastery','language','skill','sense','table','tableGroup','deck','card','deity','cult','boon']);
const isRecord = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const copy = x => JSON.parse(JSON.stringify(x));
const norm = x => typeof x === 'string' ? x.trim().toLowerCase() : '';
const bad = new Set(['__proto__','prototype','constructor']);
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
function fail(code, detail) { const e = new Error(detail); e.code = code; throw e; }
// A source nested in a magic template is its publication identity, not an alias.
function normalizeIdentity(kind, entity) {
  if (kind !== 'magicvariant' || !isRecord(entity) || own(entity,'source')) return entity;
  if (!isRecord(entity.inherits) || !norm(entity.inherits.source)) return entity;
  return {...entity,source:entity.inherits.source};
}
function identity(kind, e, options = {}) {
  e = normalizeIdentity(kind,e);
  const name = norm(kind === 'subclass' ? (e.shortName ?? e.name) : (e.name ?? e.abbreviation));
  const source = norm(e.source);
  // An explicitly unnamed subrace is a real upstream record, not a named
  // variant or the race itself. Reserve the empty name slot only in functional
  // mode and only when the name property is absent (not null/blank/malformed).
  const unnamed=options.allowUnnamedSubrace===true&&kind==='subrace'&&!own(e,'name')&&!own(e,'abbreviation');
  if ((!name&&!unnamed) || !source) fail('invalidIdentity', kind + ': missing name or source');
  const parts = [kind, name, source];
  if (['subclass','classFeature','subclassFeature'].includes(kind)) parts.push(norm(e.className),norm(e.classSource));
  if (kind === 'subclassFeature') parts.push(norm(e.subclassShortName),norm(e.subclassSource));
  if (['classFeature','subclassFeature'].includes(kind)) {
    if (!Number.isInteger(Number(e.level)) || Number(e.level) < 1 || Number(e.level) > 20) fail('invalidIdentity',kind + ': invalid level');
    parts.push(String(Number(e.level)));
  }
  if (kind === 'subrace') parts.push(norm(e.raceName),norm(e.raceSource));
  if (parts.some((x,i) => !x&&!(unnamed&&i===1))) fail('invalidIdentity',kind + ': missing owner discriminator');
  return JSON.stringify(parts);
}
function mainEntityFile(p) {
  return /^data\/[^/]+\.json$/.test(p) && !/(?:^|\/)(?:fluff-|foundry-)/.test(p) ||
    /^data\/(?:class\/class-|spells\/spells-|bestiary\/bestiary-)[^/]+\.json$/.test(p) ||
    p === 'data/bestiary/legendarygroups.json';
}
function collect(main, homebrew) {
  const diagnostics = [], records = [], invalidRecords = [];
  const brewIndex = homebrew.readJson('_generated/index-sources.json');
  if (!isRecord(brewIndex)) fail('invalidIndex','homebrew source index');
  const paths = { main: [...main.files.keys()].filter(mainEntityFile),
    homebrew: [...new Set(Object.values(brewIndex))] };
  for (const [origin,snapshot] of Object.entries({main,homebrew})) {
    for (const p of paths[origin].sort()) {
      let json;
      try { json = snapshot.readJson(p); } catch (e) {
        diagnostics.push({code:'unreadableFile',origin,path:p,detail:e.message}); continue;
      }
      if (!isRecord(json)) continue;
      for (const [kind, entries] of Object.entries(json)) {
        if (!kinds.has(kind) || !Array.isArray(entries)) continue;
        for (const [index,raw] of entries.entries()) {
          const entity=normalizeIdentity(kind,raw);
          try {
            if (!isRecord(entity)) fail('invalidEntity','Expected object');
            const key = identity(kind,entity);
            records.push({id:JSON.stringify([origin,key]),key,kind,origin,path:p,index,blob:snapshot.files.get(p),entity,
              metaKeys:Object.keys(json._meta || {})});
          } catch (e) { diagnostics.push({code:e.code || 'invalidEntity',origin,path:p,kind,index,detail:e.message}); invalidRecords.push({kind,origin,path:p,index,blob:snapshot.files.get(p),entity}); }
        }
      }
    }
  }
  return {records,diagnostics,invalidRecords};
}
const preserveBase = new Set('page otherSources referenceSources srd srd52 basicRules basicRules2024 reprintedAs hasFluff hasFluffImages hasToken tokenCredit tokenCustom foundryTokenScale altArt _versions'.split(' '));
const preserveByKind = {monster:new Set('legendaryGroup environment soundClip altArt variant dragonCastingColor familiar'.split(' ')),
  item:new Set(['lootTables','tier']),itemGroup:new Set(['lootTables','tier']),baseitem:new Set(['lootTables','tier']),magicvariant:new Set(['lootTables','tier'])};
function merge(kind,base,child) {
  const out = copy(child), meta = out._copy;
  for (const [k,v] of Object.entries(base)) {
    if (bad.has(k)) fail('unsafeProperty',k);
    if (own(out,k) && out[k] === null) { delete out[k]; continue; }
    if (own(out,k)) continue;
    if ((preserveBase.has(k) || preserveByKind[kind]?.has(k)) && !(meta._preserve?.['*'] || meta._preserve?.[k])) continue;
    out[k] = copy(v);
  }
  delete out._copy;
  return out;
}
function safePath(value) {
  if (typeof value !== 'string') fail('unsupportedModPath',String(value));
  const parts = value.split('.');
  if (parts.some(p => !p || bad.has(p) || p === '*' || p === '_' || /^\d+$/.test(p))) fail('unsupportedModPath',value);
  return parts;
}
function getParent(root, parts, create) {
  let parent = root;
  for (const p of parts.slice(0,-1)) {
    if (!own(parent,p)) {
      if (!create) return null;
      parent[p] = {};
    }
    if (!isRecord(parent[p])) fail('invalidModTarget',parts.join('.'));
    parent = parent[p];
  }
  return parent;
}
const {describeModifier}=require('./functional-mod-diagnostics');
const copyEntryProps = ['action','bonus','reaction','trait','legendary','mythic','variant','spellcasting','actionHeader','bonusHeader','reactionHeader','legendaryHeader','mythicHeader'];
// A pinned creature template appends prose to a complete matched action
// sentence, retaining the entire capture (including renderer tags).
// Parse only a bounded literal-prefix/suffix grammar; never execute its regex.
function anchoredActionAppend(m,options){
  if(options.functional!==true||options.creature!==true||options.actionAppend!==true||m.tagInsensitive!==true||
    ![undefined,''].includes(m.flags)||Object.keys(m).some(k=>!['mode','replace','with','flags','tagInsensitive'].includes(k))||
    typeof m.replace!=='string'||m.replace.length>160||typeof m.with!=='string'||m.with.length>512)return null;
  const parts=/^\^\(([A-Za-z][A-Za-z ,'-]* )\.\*( [A-Za-z][A-Za-z ,'-]*)\\\.\$\)$/.exec(m.replace);
  if(!parts||!m.with.startsWith('$1 '))return null;
  const suffix=m.with.slice(2);
  const tag=/\{@creature [A-Za-z]+(?:[ '-][A-Za-z]+)*\}/g;
  if(!suffix.match(tag)||!/^[ A-Za-z0-9,.';:!?-]+$/.test(suffix.replace(tag,'X'))||!suffix.endsWith('.'))return null;
  const end=parts[2]+'.';
  return text=>{
    if(/[\r\n\u2028\u2029]/.test(text)||!text.startsWith(parts[1])||!text.endsWith(end)||text.length<parts[1].length+end.length)return text;
    // Preserve every original tag byte; reject malformed tags before append.
    for(let i=0;i<text.length;i++){
      if(!text.startsWith('{@',i))continue;
      let depth=1,j=i+2;
      for(;j<text.length&&depth;j++){if(text[j]==='{')depth++;else if(text[j]==='}')depth--;}
      if(depth)fail('unsupportedTextStructure','Unbalanced inline tag');
      i=j-1;
    }
    return text+suffix;
  };
}
// Literal replacements, plus finite grammars for functional creatures.
// Compile only validated literal tokens with fixed, locally authored operators.
function literalReplacement(m, options = {}) {
  const append=anchoredActionAppend(m,options);
  if(append)return append;
  if (typeof m.replace !== 'string' || !m.replace.trim() || m.replace.length > 160 ||
      typeof m.with !== 'string' || m.with.length > 512 || /[<>]/.test(m.with) ||
      m.with.includes('{@') ||
      ![undefined,'','i'].includes(m.flags) || (m.tagInsensitive !== undefined && m.tagInsensitive !== false) ||
      Object.keys(m).some(k=>!['mode','replace','with','flags','tagInsensitive'].includes(k)))
    fail('unsupportedTextReplacement','Nonliteral or unsupported replaceTxt');
  const flags=m.flags==='i'?'gi':'g';
  let re,replacement;
  if(!/[\\^$.*+?()[\]{}|]/.test(m.replace)&&!m.with.includes('$')){
    re=new RegExp(m.replace,flags);
    replacement=()=>m.with;
  }else if(options.functional===true&&options.creature===true){
    // Supported upstream shapes: \bword phrase\b, \bword phrase,
    // (A|B) optional literal suffix, and (^| )word with an explicit $1 prefix.
    const words=/^[A-Za-z]+(?: [A-Za-z]+)*$/;
    const boundary=/^\\b([A-Za-z]+(?: [A-Za-z]+)*)\\b$/.exec(m.replace);
    const leadingBoundary=/^\\b([A-Za-z]+(?: [A-Za-z]+)*)$/.exec(m.replace);
    const alternatives=/^\(([A-Za-z]+(?: [A-Za-z]+)*(?:\|[A-Za-z]+(?: [A-Za-z]+)*){1,7})\)( ?[A-Za-z]+(?: [A-Za-z]+)*)?$/.exec(m.replace);
    const prefix=/^\(\^\| \)([A-Za-z]+(?: [A-Za-z]+)*)$/.exec(m.replace);
    if(boundary&&!m.with.includes('$')){
      re=new RegExp('\\b'+boundary[1]+'\\b',flags);replacement=()=>m.with;
    }else if(leadingBoundary&&!m.with.includes('$')){
      // PSZ reskins intentionally match the start of inflected words.
      // Build the fixed boundary from validated ASCII words only.
      re=new RegExp('\\b'+leadingBoundary[1],flags);replacement=()=>m.with;
    }else if(alternatives&&!m.with.includes('$')&&alternatives[1].split('|').every(x=>words.test(x))){
      re=new RegExp('(?:'+alternatives[1].split('|').join('|')+')'+(alternatives[2]??''),flags);replacement=()=>m.with;
    }else if(prefix&&m.with.startsWith('$1')&&!m.with.slice(2).includes('$')){
      re=new RegExp('(^| )'+prefix[1],flags);replacement=(_,space)=>space+m.with.slice(2);
    }
  }
  if(!re)fail('unsupportedTextReplacement','Nonliteral or unsupported replaceTxt');
  // Preserve complete inline tags, including nested tags. Fail closed on unbalanced tags.
  return text => {
    let result='', start=0, i=0;
    while(i<text.length){
      if(!text.startsWith('{@',i)){i++;continue;}
      result+=text.slice(start,i).replace(re,replacement);
      let depth=1,j=i+2;
      for(;j<text.length&&depth;j++){
        if(text[j]==='{')depth++;
        else if(text[j]==='}')depth--;
      }
      if(depth)fail('unsupportedTextStructure','Unbalanced inline tag');
      result+=text.slice(i,j);start=j;i=j;
    }
    return result+text.slice(start).replace(re,replacement);
  };
}
function replaceText(entity, parts, m, options = {}) {
  const replace=literalReplacement(m,{...options,actionAppend:parts.length===1&&parts[0]==='action'});
  const parent=getParent(entity,parts,false),key=parts.at(-1);
  if(!parent||!own(parent,key))return;
  if(!Array.isArray(parent[key]))fail('invalidModTarget',parts.join('.'));
  // The pinned copyApplier uses a default walker (no key blocklist)
  // inside each selected entry field. Enable this only for functional
  // creatures. Preserve outer action names and renderer tags. Reject
  // changes to structural discriminators rather than emit corrupted JSON.
  const recursive=options.functional===true&&options.creature===true;
  const structural=new Set(['type','id','path','source','style','colStyles']);
  function walk(v,depth=0){
    if(depth>100)fail('unsupportedTextStructure','Nested entry depth exceeds limit');
    if(typeof v==='string')return replace(v);
    if(Array.isArray(v))return v.map(x=>walk(x,depth+1));
    if(recursive&&isRecord(v)){
      const out={};
      for(const [k,x] of Object.entries(v)){
        if(bad.has(k))fail('unsafeProperty',k);
        const next=walk(x,depth+1);
        if(structural.has(k)&&!isDeepStrictEqual(next,x))fail('unsupportedTextStructure','Structural discriminator replacement');
        out[k]=next;
      }
      return out;
    }
    // Historical strict path remains unchanged for structured nested entries.
    if(isRecord(v)){
      function changes(x){
        if(typeof x==='string')return replace(x)!==x;
        if(Array.isArray(x))return x.some(changes);
        return isRecord(x)&&Object.values(x).some(changes);
      }
      if(changes(v))fail('unsupportedTextStructure','Nested entry requires walker semantics');
    }
    return v;
  }
  parent[key]=parent[key].map(v=>{
    if(typeof v==='string')return replace(v);
    if(!isRecord(v))fail('unsupportedTextStructure','Unsupported entry');
    const out=copy(v);
    for(const field of ['entries','headerEntries','footerEntries'])if(own(out,field)){
      if(!Array.isArray(out[field]))fail('unsupportedTextStructure','Expected entry array');
      out[field]=walk(out[field]);
    }
    return out;
  });
}
// Additional opt-in operations. Do not evaluate upstream code or regexes.
function applyFunctionalOperation(entity,prop,parts,m){
  const allowed=keys=>Object.keys(m).every(k=>keys.includes(k));
  const read=path=>{
    const parent=getParent(entity,path,false),key=path.at(-1);
    return {parent,key,value:parent&&own(parent,key)?parent[key]:undefined};
  };
  // Pinned class reskins replace a class filter in table column labels.
  // Accept only this bounded grammar, not user/upstream regular expressions.
  if(m.mode==='replaceTxt'&&prop==='classTableGroups'&&own(m,'props')){
    const old=typeof m.replace==='string'&&m.replace.length<=160?m.replace.match(/^\\bclass=([A-Za-z]+(?: [A-Za-z]+)*)\\b$/):null;
    const next=typeof m.with==='string'&&m.with.length<=160?m.with.match(/^class=([A-Za-z]+(?: [A-Za-z]+)*)$/):null;
    if(!old||!next||m.flags!=='i'||m.tagInsensitive!==true||
      !Array.isArray(m.props)||m.props.length!==1||m.props[0]!=='colLabels'||
      !allowed(['mode','replace','with','flags','tagInsensitive','props']))fail('unsupportedTextReplacement',prop);
    const {value}=read(parts);
    if(value===undefined||value===null)return true;
    if(!Array.isArray(value)||value.some(t=>!isRecord(t)||own(t,'colLabels')&&(!Array.isArray(t.colLabels)||t.colLabels.some(x=>typeof x!=='string'))))fail('invalidModTarget',prop);
    // The captured name consists exclusively of ASCII words and spaces.
    // Build the fixed boundary pattern ourselves; use literal replacement.
    const re=new RegExp('\\bclass='+old[1]+'\\b','gi');
    for(const t of value)if(own(t,'colLabels'))t.colLabels=t.colLabels.map(label=>label.replace(re,()=>m.with));
    return true;
  }
  if(m.mode==='prefixSuffixStringProp'){
    if(prop==='*'||!allowed(['mode','prop','prefix','suffix'])||
      (m.prop!==undefined&&typeof m.prop!=='string')||
      [m.prefix,m.suffix].some(v=>v!==undefined&&typeof v!=='string'))fail('invalidModTarget',prop);
    const path=[...(parts||[]),...(m.prop===undefined?[]:safePath(m.prop))];
    if(!path.length)fail('unsupportedModPath',prop);
    const {parent,key,value}=read(path);
    if(typeof value==='string')parent[key]=(m.prefix||'')+value+(m.suffix||'');
    return true;
  }
  if(!['replaceName','scalarAddHit','scalarAddDc'].includes(m.mode))return false;
  if(prop==='_')fail('unsupportedModPath',prop);
  let transform;
  if(m.mode==='replaceName')transform=literalReplacement({...m,mode:'replaceTxt'});
  else{
    if(!Number.isSafeInteger(m.scalar)||!allowed(['mode','scalar']))fail('invalidModTarget',prop);
    const pattern=m.mode==='scalarAddHit'?/\{@hit ([-+]?\d+)\}/g:/\{@dc (\d+)(?:\|[^}]+)?\}/g;
    const tag=m.mode==='scalarAddHit'?'hit':'dc';
    transform=text=>text.replace(pattern,(_,number)=>{
      const n=Number(number)+m.scalar;
      if(!Number.isSafeInteger(n))fail('invalidModTarget',prop);
      return '{@'+tag+' '+n+'}';
    });
  }
  function walk(v){
    if(typeof v==='string')return transform(v);
    if(Array.isArray(v))return v.map(walk);
    if(isRecord(v)){
      const out={};
      for(const [k,x] of Object.entries(v)){
        if(bad.has(k))fail('unsafeProperty',k);
        out[k]=walk(x);
      }
      return out;
    }
    return v;
  }
  for(const path of prop==='*'?copyEntryProps.map(k=>[k]):[parts]){
    const {parent,key,value}=read(path);
    if(value===undefined||value===null)continue;
    if(!Array.isArray(value))fail('invalidModTarget',prop);
    if(m.mode==='replaceName')parent[key]=value.map(entry=>isRecord(entry)&&typeof entry.name==='string'?{...entry,name:transform(entry.name)}:entry);
    else parent[key]=walk(value);
  }
  return true;
}
function applyMods(entity, mods, options = {}) {
  if (!isRecord(mods)) fail('unsupportedMod','Expected modification object');
  // Upstream resolves all modifier variables against the merged pre-mod state.
  if(options.functional&&options.creature&&JSON.stringify(mods).includes('<$'))mods=resolveCreatureModVariables(entity,mods);
  // Upstream applies named paths first, then root operations, then entry wildcard.
  const rank = p => p === '*' ? 2 : p === '_' ? 1 : 0;
  let activeModifier;
  try{
  for (const [prop, ops] of Object.entries(mods).sort(([a],[b])=>rank(a)-rank(b))) {
    if(options.functional&&(options.creature||options.item))activeModifier=describeModifier(entity,prop,Array.isArray(ops)?ops[0]:ops);
    const parts = prop === '_' || prop === '*' ? null : safePath(prop);
    for (const m of Array.isArray(ops) ? ops : [ops]) {
      if(options.functional&&(options.creature||options.item))activeModifier=describeModifier(entity,prop,m);
      if (m === 'remove') {
        if (!parts) fail('unsupportedModPath',prop);
        const parent = getParent(entity,parts,false);
        if (parent) delete parent[parts.at(-1)];
        continue;
      }
      if (!isRecord(m) || typeof m.mode !== 'string') fail('unsupportedMod',prop);
      if (JSON.stringify(m).includes('<$')) fail('unsupportedDynamicMod',prop);
      if(options.functional&&options.creature&&prop==='_'&&applyCreatureRootOperation(entity,m))continue;
      if(options.functional&&applyFunctionalOperation(entity,prop,parts,m))continue;
      if(prop==='*'){
        if(m.mode!=='replaceTxt')fail('unsupportedModPath',prop);
        // Pinned creature reskin selects only outer entry names (props:["name"]).
        // The preceding ordinary wildcard may change prose; this operation
        // must not repeat it or change entity identity or nested names.
        if(options.functional===true&&options.creature===true&&own(m,'props')){
          if(!Array.isArray(m.props)||m.props.length!==1||m.props[0]!=='name'||
            typeof m.replace!=='string'||typeof m.with!=='string'||!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.replace)||
            !/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.with)||m.flags!==undefined||m.tagInsensitive!==undefined)
            fail('unsupportedTextReplacement',prop);
          const {props,...literal}=m,replace=literalReplacement(literal,options);
          for(const field of copyEntryProps){
            if(!own(entity,field))continue;
            if(!Array.isArray(entity[field]))fail('invalidModTarget',prop);
            entity[field]=entity[field].map(entry=>{
              if(typeof entry==='string')return entry;
              if(!isRecord(entry))fail('unsupportedTextStructure',prop);
              if(!own(entry,'name'))return entry;
              if(typeof entry.name!=='string')fail('unsupportedTextStructure',prop);
              return {...entry,name:replace(entry.name)};
            });
          }
          continue;
        }
        // Validate even if no entry properties exist.
        literalReplacement(m,options);
        for(const field of copyEntryProps)replaceText(entity,[field],m,options);
        continue;
      }
      if(prop==='_'&&(m.mode!=='setProp'||typeof m.prop!=='string'))fail('unsupportedModPath',prop);
      if(m.mode==='replaceTxt'){
        // Pinned concrete-item reskin: selected root strings and table captions,
        // not rows, nested entries, outer names or renderer tags.
        if(options.functional===true&&options.item===true&&prop==='entries'&&own(m,'props')){
          if(!Array.isArray(m.props)||m.props.length!==2||m.props[0]!==null||m.props[1]!=='caption'||
            typeof m.replace!=='string'||typeof m.with!=='string'||!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.replace)||
            !/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.with)||m.flags!==undefined||m.tagInsensitive!==undefined)
            fail('unsupportedTextReplacement',prop);
          const {props,...literal}=m,replace=literalReplacement(literal,options);
          if(!own(entity,'entries'))continue;
          if(!Array.isArray(entity.entries))fail('invalidModTarget',prop);
          entity.entries=entity.entries.map(entry=>{
            if(typeof entry==='string')return replace(entry);
            if(!isRecord(entry))fail('unsupportedTextStructure',prop);
            if(!own(entry,'caption'))return entry;
            if(entry.type!=='table'||typeof entry.caption!=='string')fail('unsupportedTextStructure',prop);
            return {...entry,caption:replace(entry.caption)};
          });
          continue;
        }
        replaceText(entity,parts,m,options);continue;
      }
      const fullPath = m.mode === 'setProp' && m.prop !== undefined ? [...(parts||[]),...safePath(m.prop)] : parts;
      const parent = getParent(entity,fullPath,['appendArr','prependArr','appendIfNotExistsArr','setProp','replaceOrAppendArr','appendStr'].includes(m.mode));
      if (!parent) fail('invalidModTarget',prop);
      const key = fullPath.at(-1);
      if (m.mode === 'setProp') {
        if (!own(m,'value')) fail('invalidModTarget',prop);
        parent[key] = copy(m.value);
        continue;
      }
      if(m.mode==='appendStr'){
        const current=own(parent,key)?parent[key]:undefined;
        if(typeof m.str!=='string'||(m.joiner!==undefined&&typeof m.joiner!=='string')||
          (current!==undefined&&typeof current!=='string')||Object.keys(m).some(k=>!['mode','str','joiner'].includes(k)))fail('invalidModTarget',prop);
        parent[key]=current?current+(m.joiner||'')+m.str:m.str;continue;
      }
      if(m.mode==='scalarAddProp'||m.mode==='scalarMultProp'){
        const target=own(parent,key)?parent[key]:undefined;
        // Missing optional save/skill maps are an upstream no-op, not an
        // instruction to synthesize proficiency. Validate the operation first.
        const optionalBonusMap=options.functional===true&&options.creature===true&&parts.length===1&&['save','skill'].includes(key)&&target===undefined&&!own(parent,key);
        if((!optionalBonusMap&&!isRecord(target))||!(options.functional&&m.mode==='scalarMultProp'&&m.floor===true?typeof m.scalar==='number'&&Number.isFinite(m.scalar):Number.isSafeInteger(m.scalar))||
          (m.floor!==undefined&&typeof m.floor!=='boolean')||Object.keys(m).some(k=>!['mode','prop','scalar','floor'].includes(k)))fail('invalidModTarget',prop);
        if(typeof m.prop!=='string'||(m.prop!=='*'&&safePath(m.prop).length!==1))fail('unsupportedModSelector',prop);
        if(optionalBonusMap){
          if(m.prop!=='*')fail('invalidModTarget',prop);
          continue;
        }
        const keys=m.prop==='*'?Object.keys(target):[m.prop],updates=[];
        for(const k of keys){
          if(bad.has(k)||!own(target,k))fail('invalidModTarget',prop);
          const v=target[k],n=typeof v==='string'&&/^[+-]?\d+$/.test(v)?Number(v):v;
          if(!Number.isSafeInteger(n))fail('invalidModTarget',prop);
          let out=m.mode==='scalarAddProp'?n+m.scalar:n*m.scalar;
          if(options.functional&&m.mode==='scalarMultProp'&&m.floor===true)out=Math.floor(out);
          if(!Number.isSafeInteger(out))fail('invalidModTarget',prop);
          updates.push([k,typeof v==='string'?(out>=0?'+':'')+out:out]);
        }
        for(const [k,v] of updates)target[k]=v;
        continue;
      }
      const arr = own(parent,key) ? parent[key] : undefined;
      const items = own(m,'items') ? (Array.isArray(m.items) ? copy(m.items) : [copy(m.items)]) : null;
      const name = x => isRecord(x) ? x.name : x;
      if (m.mode==='renameArr'&&options.functional===true&&options.creature===true&&parts.length===1&&['trait','action','reaction','bonus'].includes(prop)){
        // Upstream renameArr finds the first exact name, in declaration order.
        // Change only the entry name, never the prose, tags or entity identity.
        const renames=Array.isArray(m.renames)?m.renames:[m.renames];
        const label=v=>typeof v==='string'&&v.trim().length>0&&!v.includes('<$')&&!v.includes('{{');
        if(!Array.isArray(arr)||!renames.length||Object.keys(m).some(k=>!['mode','renames'].includes(k))||
          renames.some(r=>!isRecord(r)||Object.keys(r).some(k=>!['rename','with'].includes(k))||!label(r.rename)||!label(r.with)))fail('invalidModTarget',prop);
        const next=copy(arr);
        for(const r of renames){
          const target=next.find(x=>isRecord(x)&&x.name===r.rename);
          if(!target)fail('missingModTarget',prop);
          target.name=r.with;
        }
        parent[key]=next;
      } else if (['appendArr','prependArr','appendIfNotExistsArr'].includes(m.mode)) {
        if (!items || (arr !== undefined && !Array.isArray(arr))) fail('invalidModTarget',prop);
        const old = arr || [];
        parent[key] = m.mode === 'prependArr' ? [...items,...old] :
          [...old,...(m.mode === 'appendIfNotExistsArr' ? items.filter(it => !old.some(x => isDeepStrictEqual(it,x))) : items)];
      } else if (m.mode === 'insertArr') {
        if (!items || !Array.isArray(arr) || !Number.isInteger(m.index) || m.index < -1 || m.index > arr.length) fail('invalidModTarget',prop);
        arr.splice(m.index === -1 ? arr.length : m.index,0,...items);
      } else if (m.mode === 'replaceArr' || m.mode === 'replaceOrAppendArr') {
        if (!items || (!Array.isArray(arr) && !(arr === undefined && m.mode === 'replaceOrAppendArr'))) fail('invalidModTarget',prop);
        // Functional concrete items use an anchored literal prefix to select
        // the first entry. Do not compile or execute an upstream regex.
        const prefix=options.functional===true&&options.item===true&&prop==='entries'&&m.mode==='replaceArr'&&
          isRecord(m.replace)&&Object.keys(m.replace).length===1&&typeof m.replace.regex==='string'&&
          m.replace.regex.length<=160&&/^\^[A-Za-z]+(?: [A-Za-z]+)*,$/.test(m.replace.regex)&&
          typeof m.items==='string'&&Object.keys(m).every(k=>['mode','replace','items'].includes(k))?
          m.replace.regex.slice(1):null;
        if (!prefix&&!(typeof m.replace === 'string' || (isRecord(m.replace) && Number.isInteger(m.replace.index) && !own(m.replace,'regex')))) fail('unsupportedModSelector',prop);
        const index = prefix?(arr||[]).findIndex(x=>typeof name(x)==='string'&&name(x).startsWith(prefix)):
          typeof m.replace === 'string' ? (arr || []).findIndex(x => name(x) === m.replace) : m.replace.index;
        if (index >= 0 && index < (arr || []).length) arr.splice(index,1,...items);
        else if (m.mode === 'replaceOrAppendArr') parent[key] = [...(arr || []),...items];
        else fail('missingModTarget',prop);
      } else if (m.mode === 'removeArr') {
        if (!Array.isArray(arr) || (own(m,'names') === own(m,'items'))) fail('invalidModTarget',prop);
        const byName = own(m,'names');
        const targets = byName ? (Array.isArray(m.names) ? m.names : [m.names]) : items;
        for (const target of targets) {
          if (typeof target !== 'string' && (byName || typeof target !== 'number')) fail('unsupportedModSelector',prop);
          const index = arr.findIndex(x => byName ? isRecord(x) && x.name === target : x === target);
          if (index >= 0) arr.splice(index,1);
          else if (!(byName && m.force === true)) fail('missingModTarget',prop);
        }
      } else fail('unsupportedModMode',m.mode + ':' + prop);
    }
  }
  }catch(err){
    if(activeModifier&&err&&typeof err==='object'&&!err.modifierDiagnostic)err.modifierDiagnostic=activeModifier;
    throw err;
  }
  return entity;
}
function makeResolver(records, options = {}) {
  const index = new Map(), memo = new Map();
  for (const r of records) {
    const matches = index.get(r.id) || []; matches.push(r); index.set(r.id,matches);
  }
  function lookup(origin,kind,target) {
    const key = identity(kind,target,options);
    const local = index.get(JSON.stringify([origin,key])) || [];
    const matches = local.length || origin === 'main' ? local : index.get(JSON.stringify(['main',key])) || [];
    if (matches.length !== 1) fail(matches.length ? 'ambiguousReference' : 'missingReference',key);
    return matches[0];
  }
  function resolve(r, stack = new Set()) {
    if ((index.get(r.id) || []).length !== 1) fail('ambiguousIdentity',r.id);
    if (stack.has(r.id)) fail('copyCycle',r.id);
    if (stack.size >= 100) fail('copyDepthExceeded',r.id);
    if (memo.has(r.id)) return copy(memo.get(r.id));
    let entity = copy(normalizeIdentity(r.kind,r.entity)), lineage = [], templateLineage = [], versions;
    // Functional mode separates an explicit version container from its base.
    // Historical audit and pilots keep their original strict behavior.
    if (options.separateVersions && own(entity,'_versions')) {
      if (!Array.isArray(entity._versions)) fail('invalidVersionContainer',r.id);
      versions = copy(entity._versions);
      delete entity._versions;
    }
    if (entity._copy) {
      const meta = entity._copy;
      if (!isRecord(meta)) fail('invalidCopy',r.id);
      const allowed=['name','source','className','classSource','shortName','subclassShortName','subclassSource','raceName','raceSource','level','_preserve','_mod'];
      if(typeof options.resolveTemplate==='function')allowed.push('_templates');
      if (Object.keys(meta).some(k => !allowed.includes(k))) fail('unsupportedCopyMetadata',r.id);
      const base = lookup(r.origin,r.kind,meta);
      const nextStack=new Set([...stack,r.id]);
      const parent = resolve(base,nextStack);
      if(options.separateVersions&&parent.versions?.length&&(meta._preserve?.['*']||meta._preserve?._versions))fail('inheritedVersionContainerPending',r.id);
      if(own(meta,'_templates')){
        const result=options.resolveTemplate({...r,entity},{lookup,resolve:target=>resolve(target,nextStack)});
        entity=result.entity;
        lineage=result.baseLineage;
        templateLineage=[...(parent.templateLineage||[]),...result.templateLineage];
      }else{
        entity = merge(r.kind,parent.entity,entity);
        if (meta._mod) applyMods(entity,meta._mod,{functional:options.functionalMods===true,creature:r.kind==='monster',item:r.kind==='item'});
        lineage = [base.id,...parent.lineage];
        templateLineage=parent.templateLineage||[];
      }
    }
    if (entity._mod || entity._templates || entity._versions) fail('unsupportedVariantOrTemplate',r.id);
    if (r.kind==='magicvariant' && norm(entity.inherits?.source) && norm(entity.source)!==norm(entity.inherits.source)) fail('variantSourceMismatch',r.id);
    if (identity(r.kind,entity,options) !== r.key) fail('identityChangedByMod',r.id);
    const value = {entity,lineage,...(versions===undefined?{}:{versions}),...(templateLineage.length?{templateLineage}:{})};
    memo.set(r.id,copy(value));
    return value;
  }
  function featureTarget(kind, uid) {
    if (typeof uid !== 'string') fail('invalidFeatureUid',kind);
    const p = uid.split('|').map(x => x.trim());
    if (kind === 'classFeature' && p.length >= 4 && p.length <= 6) return {name:p[0],className:p[1],classSource:p[2] || 'PHB',level:Number(p[3]),source:p[4] || p[2] || 'PHB'};
    if (kind === 'subclassFeature' && p.length >= 6 && p.length <= 8) return {name:p[0],className:p[1],classSource:p[2] || 'PHB',subclassShortName:p[3],subclassSource:p[4] || 'PHB',level:Number(p[5]),source:p[6] || p[4] || 'PHB'};
    fail('invalidFeatureUid',uid);
  }
  function references(r, entity) {
    const result = [];
    if (r.kind === 'subclass') result.push({relation:'classOwner',target:lookup(r.origin,'class',{name:entity.className,source:entity.classSource}).id});
    for (const [field,kind] of [['classFeatures','classFeature'],['subclassFeatures','subclassFeature']]) {
      if (entity[field] === undefined) continue;
      if (!Array.isArray(entity[field])) fail('invalidFeatureList',field);
      for (const ref of entity[field]) {
        const uid = typeof ref === 'string' ? ref : ref?.[kind];
        const target = lookup(r.origin,kind,featureTarget(kind,uid));
        result.push({relation:kind,target:target.id});
      }
    }
    return result;
  }
  return {resolve,lookup,references,featureTarget};
}
function audit(main,homebrew,collection=collect(main,homebrew)) {
  const {records} = collection, diagnostics = [...collection.diagnostics];
  const resolver = makeResolver(records);
  const counts = Object.create(null), bySource = Object.create(null), entities = [];
  const issues = Object.create(null);
  const totals = () => ({total:0,resolvedSubset:0,blocked:0});
  const bump = (obj,key) => obj[key] = (obj[key] || 0) + 1;
  const sourceFor = r => {
    const key = r.origin + ':' + r.entity.source;
    return bySource[key] ||= { ...totals(), kinds:Object.create(null), editions:Object.create(null), variants:0, reprints:0, inlineTags:Object.create(null), deferredMeta:Object.create(null) };
  };
  const valid = new Map(), blocked = new Set();
  const addBlocked = (r,code,detail) => {
    blocked.add(r.id);
    diagnostics.push({code,id:r.id,origin:r.origin,path:r.path,index:r.index,detail});
  };
  const observed = e => ({
    edition: typeof e.edition === 'string' ? e.edition : 'unspecified',
    variants: Array.isArray(e._versions) ? e._versions.length : 0,
    reprints: Array.isArray(e.reprintedAs) ? e.reprintedAs.length : 0
  });
  for (const r of records) {
    const c = sourceFor(r);
    const o = observed(r.entity);
    c.variants += o.variants; c.reprints += o.reprints;
    bump(c.editions,o.edition);
    for (const key of r.metaKeys || []) if (key !== 'internalCopies') bump(c.deferredMeta,key);
    try {
      const resolved = resolver.resolve(r);
      const refs = resolver.references(r,resolved.entity);
      // Tags are inventoried, not treated as resolved references.
      for (const m of JSON.stringify(resolved.entity).matchAll(/\{@([A-Za-z][A-Za-z0-9]*)\s/g)) bump(c.inlineTags,m[1]);
      valid.set(r.id,{r,resolved,refs});
    } catch(e) { addBlocked(r,e.code || 'resolutionError',e.message); }
  }
  // A resolved structure cannot depend on a structurally blocked record.
  // Propagate using reverse adjacency, including copy lineage.
  const reverse = new Map();
  for (const [id,{resolved,refs}] of valid) {
    for (const dep of new Set([...resolved.lineage,...refs.map(x => x.target)])) {
      const consumers = reverse.get(dep) || []; consumers.push(id); reverse.set(dep,consumers);
    }
  }
  const queue = [...blocked];
  for (let i=0;i<queue.length;i++) {
    const dep = queue[i];
    for (const id of reverse.get(dep) || []) {
      if (blocked.has(id)) continue;
      addBlocked(valid.get(id).r,'blockedDependency',dep); queue.push(id);
    }
  }
  for (const r of records) {
    const c = counts[r.origin + ':' + r.kind] ||= totals();
    const b = sourceFor(r), k = b.kinds[r.kind] ||= totals();
    for (const counter of [c,b,k]) {
      counter.total++;
      counter[blocked.has(r.id) ? 'blocked' : 'resolvedSubset']++;
    }
    if (blocked.has(r.id)) continue;
    const {resolved,refs} = valid.get(r.id);
    entities.push({id:r.id,kind:r.kind,origin:r.origin,path:r.path,index:r.index,blob:r.blob,
      source:r.entity.source,lineage:resolved.lineage,references:refs,status:'review-required'});
  }
  for (const d of diagnostics) bump(issues,d.code);
  return {schemaVersion:'dnd-upstream-resolution-audit.v2',commits:{main:main.commit,homebrew:homebrew.commit},
    counts,bySource,issueCounts:issues,entities,diagnostics,activation:'review-required',
    scope:'structural-subset-only; variants, inline tags, external metadata and mechanical mapping not validated'};
}
module.exports = {identity,normalizeIdentity,collect,makeResolver,applyMods,audit,mainEntityFile,isResolverKind:kind=>kinds.has(kind)};
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 3 && args.length !== 5) throw new Error('Usage: node resolver.js MAIN_DIR BREW_DIR OUT_JSON [MAIN_REF BREW_REF]');
    const [main,brew,out,mref,bref] = args;
    const result = audit(openSnapshot(main,mref),openSnapshot(brew,bref));
    fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});
    fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({out,counts:result.counts,diagnostics:result.diagnostics.length}));
    if(result.diagnostics.length) process.exitCode = 2;
  } catch(e) { console.error(e.message); process.exitCode = 1; }
}
)){
      // PSZ reskins intentionally match the start of inflected words.
      // Build the fixed boundary from validated ASCII words only.
      re=new RegExp('\\b'+leadingBoundary[1],flags);replacement=()=>m.with;
    }else if(alternatives&&!m.with.includes('$')&&alternatives[1].split('|').every(x=>words.test(x))){
      re=new RegExp('(?:'+alternatives[1].split('|').join('|')+')'+(alternatives[2]??''),flags);replacement=()=>m.with;
    }else if(prefix&&m.with.startsWith('$1')&&!m.with.slice(2).includes('$')){
      re=new RegExp('(^| )'+prefix[1],flags);replacement=(_,space)=>space+m.with.slice(2);
    }
  }
  if(!re)fail('unsupportedTextReplacement','Nonliteral or unsupported replaceTxt');
  // Preserve complete inline tags, including nested tags. Fail closed on unbalanced tags.
  return text => {
    let result='', start=0, i=0;
    while(i<text.length){
      if(!text.startsWith('{@',i)){i++;continue;}
      result+=text.slice(start,i).replace(re,replacement);
      let depth=1,j=i+2;
      for(;j<text.length&&depth;j++){
        if(text[j]==='{')depth++;
        else if(text[j]==='}')depth--;
      }
      if(depth)fail('unsupportedTextStructure','Unbalanced inline tag');
      result+=text.slice(i,j);start=j;i=j;
    }
    return result+text.slice(start).replace(re,replacement);
  };
}
function replaceText(entity, parts, m, options = {}) {
  const replace=literalReplacement(m,{...options,actionAppend:parts.length===1&&parts[0]==='action'});
  const parent=getParent(entity,parts,false),key=parts.at(-1);
  if(!parent||!own(parent,key))return;
  if(!Array.isArray(parent[key]))fail('invalidModTarget',parts.join('.'));
  // The pinned copyApplier uses a default walker (no key blocklist)
  // inside each selected entry field. Enable this only for functional
  // creatures. Preserve outer action names and renderer tags. Reject
  // changes to structural discriminators rather than emit corrupted JSON.
  const recursive=options.functional===true&&options.creature===true;
  const structural=new Set(['type','id','path','source','style','colStyles']);
  function walk(v,depth=0){
    if(depth>100)fail('unsupportedTextStructure','Nested entry depth exceeds limit');
    if(typeof v==='string')return replace(v);
    if(Array.isArray(v))return v.map(x=>walk(x,depth+1));
    if(recursive&&isRecord(v)){
      const out={};
      for(const [k,x] of Object.entries(v)){
        if(bad.has(k))fail('unsafeProperty',k);
        const next=walk(x,depth+1);
        if(structural.has(k)&&!isDeepStrictEqual(next,x))fail('unsupportedTextStructure','Structural discriminator replacement');
        out[k]=next;
      }
      return out;
    }
    // Historical strict path remains unchanged for structured nested entries.
    if(isRecord(v)){
      function changes(x){
        if(typeof x==='string')return replace(x)!==x;
        if(Array.isArray(x))return x.some(changes);
        return isRecord(x)&&Object.values(x).some(changes);
      }
      if(changes(v))fail('unsupportedTextStructure','Nested entry requires walker semantics');
    }
    return v;
  }
  parent[key]=parent[key].map(v=>{
    if(typeof v==='string')return replace(v);
    if(!isRecord(v))fail('unsupportedTextStructure','Unsupported entry');
    const out=copy(v);
    for(const field of ['entries','headerEntries','footerEntries'])if(own(out,field)){
      if(!Array.isArray(out[field]))fail('unsupportedTextStructure','Expected entry array');
      out[field]=walk(out[field]);
    }
    return out;
  });
}
// Additional opt-in operations. Do not evaluate upstream code or regexes.
function applyFunctionalOperation(entity,prop,parts,m){
  const allowed=keys=>Object.keys(m).every(k=>keys.includes(k));
  const read=path=>{
    const parent=getParent(entity,path,false),key=path.at(-1);
    return {parent,key,value:parent&&own(parent,key)?parent[key]:undefined};
  };
  // Pinned class reskins replace a class filter in table column labels.
  // Accept only this bounded grammar, not user/upstream regular expressions.
  if(m.mode==='replaceTxt'&&prop==='classTableGroups'&&own(m,'props')){
    const old=typeof m.replace==='string'&&m.replace.length<=160?m.replace.match(/^\\bclass=([A-Za-z]+(?: [A-Za-z]+)*)\\b$/):null;
    const next=typeof m.with==='string'&&m.with.length<=160?m.with.match(/^class=([A-Za-z]+(?: [A-Za-z]+)*)$/):null;
    if(!old||!next||m.flags!=='i'||m.tagInsensitive!==true||
      !Array.isArray(m.props)||m.props.length!==1||m.props[0]!=='colLabels'||
      !allowed(['mode','replace','with','flags','tagInsensitive','props']))fail('unsupportedTextReplacement',prop);
    const {value}=read(parts);
    if(value===undefined||value===null)return true;
    if(!Array.isArray(value)||value.some(t=>!isRecord(t)||own(t,'colLabels')&&(!Array.isArray(t.colLabels)||t.colLabels.some(x=>typeof x!=='string'))))fail('invalidModTarget',prop);
    // The captured name consists exclusively of ASCII words and spaces.
    // Build the fixed boundary pattern ourselves; use literal replacement.
    const re=new RegExp('\\bclass='+old[1]+'\\b','gi');
    for(const t of value)if(own(t,'colLabels'))t.colLabels=t.colLabels.map(label=>label.replace(re,()=>m.with));
    return true;
  }
  if(m.mode==='prefixSuffixStringProp'){
    if(prop==='*'||!allowed(['mode','prop','prefix','suffix'])||
      (m.prop!==undefined&&typeof m.prop!=='string')||
      [m.prefix,m.suffix].some(v=>v!==undefined&&typeof v!=='string'))fail('invalidModTarget',prop);
    const path=[...(parts||[]),...(m.prop===undefined?[]:safePath(m.prop))];
    if(!path.length)fail('unsupportedModPath',prop);
    const {parent,key,value}=read(path);
    if(typeof value==='string')parent[key]=(m.prefix||'')+value+(m.suffix||'');
    return true;
  }
  if(!['replaceName','scalarAddHit','scalarAddDc'].includes(m.mode))return false;
  if(prop==='_')fail('unsupportedModPath',prop);
  let transform;
  if(m.mode==='replaceName')transform=literalReplacement({...m,mode:'replaceTxt'});
  else{
    if(!Number.isSafeInteger(m.scalar)||!allowed(['mode','scalar']))fail('invalidModTarget',prop);
    const pattern=m.mode==='scalarAddHit'?/\{@hit ([-+]?\d+)\}/g:/\{@dc (\d+)(?:\|[^}]+)?\}/g;
    const tag=m.mode==='scalarAddHit'?'hit':'dc';
    transform=text=>text.replace(pattern,(_,number)=>{
      const n=Number(number)+m.scalar;
      if(!Number.isSafeInteger(n))fail('invalidModTarget',prop);
      return '{@'+tag+' '+n+'}';
    });
  }
  function walk(v){
    if(typeof v==='string')return transform(v);
    if(Array.isArray(v))return v.map(walk);
    if(isRecord(v)){
      const out={};
      for(const [k,x] of Object.entries(v)){
        if(bad.has(k))fail('unsafeProperty',k);
        out[k]=walk(x);
      }
      return out;
    }
    return v;
  }
  for(const path of prop==='*'?copyEntryProps.map(k=>[k]):[parts]){
    const {parent,key,value}=read(path);
    if(value===undefined||value===null)continue;
    if(!Array.isArray(value))fail('invalidModTarget',prop);
    if(m.mode==='replaceName')parent[key]=value.map(entry=>isRecord(entry)&&typeof entry.name==='string'?{...entry,name:transform(entry.name)}:entry);
    else parent[key]=walk(value);
  }
  return true;
}
function applyMods(entity, mods, options = {}) {
  if (!isRecord(mods)) fail('unsupportedMod','Expected modification object');
  // Upstream resolves all modifier variables against the merged pre-mod state.
  if(options.functional&&options.creature&&JSON.stringify(mods).includes('<$'))mods=resolveCreatureModVariables(entity,mods);
  // Upstream applies named paths first, then root operations, then entry wildcard.
  const rank = p => p === '*' ? 2 : p === '_' ? 1 : 0;
  let activeModifier;
  try{
  for (const [prop, ops] of Object.entries(mods).sort(([a],[b])=>rank(a)-rank(b))) {
    if(options.functional&&(options.creature||options.item))activeModifier=describeModifier(entity,prop,Array.isArray(ops)?ops[0]:ops);
    const parts = prop === '_' || prop === '*' ? null : safePath(prop);
    for (const m of Array.isArray(ops) ? ops : [ops]) {
      if(options.functional&&(options.creature||options.item))activeModifier=describeModifier(entity,prop,m);
      if (m === 'remove') {
        if (!parts) fail('unsupportedModPath',prop);
        const parent = getParent(entity,parts,false);
        if (parent) delete parent[parts.at(-1)];
        continue;
      }
      if (!isRecord(m) || typeof m.mode !== 'string') fail('unsupportedMod',prop);
      if (JSON.stringify(m).includes('<$')) fail('unsupportedDynamicMod',prop);
      if(options.functional&&options.creature&&prop==='_'&&applyCreatureRootOperation(entity,m))continue;
      if(options.functional&&applyFunctionalOperation(entity,prop,parts,m))continue;
      if(prop==='*'){
        if(m.mode!=='replaceTxt')fail('unsupportedModPath',prop);
        // Pinned creature reskin selects only outer entry names (props:["name"]).
        // The preceding ordinary wildcard may change prose; this operation
        // must not repeat it or change entity identity or nested names.
        if(options.functional===true&&options.creature===true&&own(m,'props')){
          if(!Array.isArray(m.props)||m.props.length!==1||m.props[0]!=='name'||
            typeof m.replace!=='string'||typeof m.with!=='string'||!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.replace)||
            !/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.with)||m.flags!==undefined||m.tagInsensitive!==undefined)
            fail('unsupportedTextReplacement',prop);
          const {props,...literal}=m,replace=literalReplacement(literal,options);
          for(const field of copyEntryProps){
            if(!own(entity,field))continue;
            if(!Array.isArray(entity[field]))fail('invalidModTarget',prop);
            entity[field]=entity[field].map(entry=>{
              if(typeof entry==='string')return entry;
              if(!isRecord(entry))fail('unsupportedTextStructure',prop);
              if(!own(entry,'name'))return entry;
              if(typeof entry.name!=='string')fail('unsupportedTextStructure',prop);
              return {...entry,name:replace(entry.name)};
            });
          }
          continue;
        }
        // Validate even if no entry properties exist.
        literalReplacement(m,options);
        for(const field of copyEntryProps)replaceText(entity,[field],m,options);
        continue;
      }
      if(prop==='_'&&(m.mode!=='setProp'||typeof m.prop!=='string'))fail('unsupportedModPath',prop);
      if(m.mode==='replaceTxt'){
        // Pinned concrete-item reskin: selected root strings and table captions,
        // not rows, nested entries, outer names or renderer tags.
        if(options.functional===true&&options.item===true&&prop==='entries'&&own(m,'props')){
          if(!Array.isArray(m.props)||m.props.length!==2||m.props[0]!==null||m.props[1]!=='caption'||
            typeof m.replace!=='string'||typeof m.with!=='string'||!/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.replace)||
            !/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(m.with)||m.flags!==undefined||m.tagInsensitive!==undefined)
            fail('unsupportedTextReplacement',prop);
          const {props,...literal}=m,replace=literalReplacement(literal,options);
          if(!own(entity,'entries'))continue;
          if(!Array.isArray(entity.entries))fail('invalidModTarget',prop);
          entity.entries=entity.entries.map(entry=>{
            if(typeof entry==='string')return replace(entry);
            if(!isRecord(entry))fail('unsupportedTextStructure',prop);
            if(!own(entry,'caption'))return entry;
            if(entry.type!=='table'||typeof entry.caption!=='string')fail('unsupportedTextStructure',prop);
            return {...entry,caption:replace(entry.caption)};
          });
          continue;
        }
        replaceText(entity,parts,m,options);continue;
      }
      const fullPath = m.mode === 'setProp' && m.prop !== undefined ? [...(parts||[]),...safePath(m.prop)] : parts;
      const parent = getParent(entity,fullPath,['appendArr','prependArr','appendIfNotExistsArr','setProp','replaceOrAppendArr','appendStr'].includes(m.mode));
      if (!parent) fail('invalidModTarget',prop);
      const key = fullPath.at(-1);
      if (m.mode === 'setProp') {
        if (!own(m,'value')) fail('invalidModTarget',prop);
        parent[key] = copy(m.value);
        continue;
      }
      if(m.mode==='appendStr'){
        const current=own(parent,key)?parent[key]:undefined;
        if(typeof m.str!=='string'||(m.joiner!==undefined&&typeof m.joiner!=='string')||
          (current!==undefined&&typeof current!=='string')||Object.keys(m).some(k=>!['mode','str','joiner'].includes(k)))fail('invalidModTarget',prop);
        parent[key]=current?current+(m.joiner||'')+m.str:m.str;continue;
      }
      if(m.mode==='scalarAddProp'||m.mode==='scalarMultProp'){
        const target=own(parent,key)?parent[key]:undefined;
        // Missing optional save/skill maps are an upstream no-op, not an
        // instruction to synthesize proficiency. Validate the operation first.
        const optionalBonusMap=options.functional===true&&options.creature===true&&parts.length===1&&['save','skill'].includes(key)&&target===undefined&&!own(parent,key);
        if((!optionalBonusMap&&!isRecord(target))||!(options.functional&&m.mode==='scalarMultProp'&&m.floor===true?typeof m.scalar==='number'&&Number.isFinite(m.scalar):Number.isSafeInteger(m.scalar))||
          (m.floor!==undefined&&typeof m.floor!=='boolean')||Object.keys(m).some(k=>!['mode','prop','scalar','floor'].includes(k)))fail('invalidModTarget',prop);
        if(typeof m.prop!=='string'||(m.prop!=='*'&&safePath(m.prop).length!==1))fail('unsupportedModSelector',prop);
        if(optionalBonusMap){
          if(m.prop!=='*')fail('invalidModTarget',prop);
          continue;
        }
        const keys=m.prop==='*'?Object.keys(target):[m.prop],updates=[];
        for(const k of keys){
          if(bad.has(k)||!own(target,k))fail('invalidModTarget',prop);
          const v=target[k],n=typeof v==='string'&&/^[+-]?\d+$/.test(v)?Number(v):v;
          if(!Number.isSafeInteger(n))fail('invalidModTarget',prop);
          let out=m.mode==='scalarAddProp'?n+m.scalar:n*m.scalar;
          if(options.functional&&m.mode==='scalarMultProp'&&m.floor===true)out=Math.floor(out);
          if(!Number.isSafeInteger(out))fail('invalidModTarget',prop);
          updates.push([k,typeof v==='string'?(out>=0?'+':'')+out:out]);
        }
        for(const [k,v] of updates)target[k]=v;
        continue;
      }
      const arr = own(parent,key) ? parent[key] : undefined;
      const items = own(m,'items') ? (Array.isArray(m.items) ? copy(m.items) : [copy(m.items)]) : null;
      const name = x => isRecord(x) ? x.name : x;
      if (m.mode==='renameArr'&&options.functional===true&&options.creature===true&&parts.length===1&&['trait','action','reaction','bonus'].includes(prop)){
        // Upstream renameArr finds the first exact name, in declaration order.
        // Change only the entry name, never the prose, tags or entity identity.
        const renames=Array.isArray(m.renames)?m.renames:[m.renames];
        const label=v=>typeof v==='string'&&v.trim().length>0&&!v.includes('<$')&&!v.includes('{{');
        if(!Array.isArray(arr)||!renames.length||Object.keys(m).some(k=>!['mode','renames'].includes(k))||
          renames.some(r=>!isRecord(r)||Object.keys(r).some(k=>!['rename','with'].includes(k))||!label(r.rename)||!label(r.with)))fail('invalidModTarget',prop);
        const next=copy(arr);
        for(const r of renames){
          const target=next.find(x=>isRecord(x)&&x.name===r.rename);
          if(!target)fail('missingModTarget',prop);
          target.name=r.with;
        }
        parent[key]=next;
      } else if (['appendArr','prependArr','appendIfNotExistsArr'].includes(m.mode)) {
        if (!items || (arr !== undefined && !Array.isArray(arr))) fail('invalidModTarget',prop);
        const old = arr || [];
        parent[key] = m.mode === 'prependArr' ? [...items,...old] :
          [...old,...(m.mode === 'appendIfNotExistsArr' ? items.filter(it => !old.some(x => isDeepStrictEqual(it,x))) : items)];
      } else if (m.mode === 'insertArr') {
        if (!items || !Array.isArray(arr) || !Number.isInteger(m.index) || m.index < -1 || m.index > arr.length) fail('invalidModTarget',prop);
        arr.splice(m.index === -1 ? arr.length : m.index,0,...items);
      } else if (m.mode === 'replaceArr' || m.mode === 'replaceOrAppendArr') {
        if (!items || (!Array.isArray(arr) && !(arr === undefined && m.mode === 'replaceOrAppendArr'))) fail('invalidModTarget',prop);
        // Functional concrete items use an anchored literal prefix to select
        // the first entry. Do not compile or execute an upstream regex.
        const prefix=options.functional===true&&options.item===true&&prop==='entries'&&m.mode==='replaceArr'&&
          isRecord(m.replace)&&Object.keys(m.replace).length===1&&typeof m.replace.regex==='string'&&
          m.replace.regex.length<=160&&/^\^[A-Za-z]+(?: [A-Za-z]+)*,$/.test(m.replace.regex)&&
          typeof m.items==='string'&&Object.keys(m).every(k=>['mode','replace','items'].includes(k))?
          m.replace.regex.slice(1):null;
        if (!prefix&&!(typeof m.replace === 'string' || (isRecord(m.replace) && Number.isInteger(m.replace.index) && !own(m.replace,'regex')))) fail('unsupportedModSelector',prop);
        const index = prefix?(arr||[]).findIndex(x=>typeof name(x)==='string'&&name(x).startsWith(prefix)):
          typeof m.replace === 'string' ? (arr || []).findIndex(x => name(x) === m.replace) : m.replace.index;
        if (index >= 0 && index < (arr || []).length) arr.splice(index,1,...items);
        else if (m.mode === 'replaceOrAppendArr') parent[key] = [...(arr || []),...items];
        else fail('missingModTarget',prop);
      } else if (m.mode === 'removeArr') {
        if (!Array.isArray(arr) || (own(m,'names') === own(m,'items'))) fail('invalidModTarget',prop);
        const byName = own(m,'names');
        const targets = byName ? (Array.isArray(m.names) ? m.names : [m.names]) : items;
        for (const target of targets) {
          if (typeof target !== 'string' && (byName || typeof target !== 'number')) fail('unsupportedModSelector',prop);
          const index = arr.findIndex(x => byName ? isRecord(x) && x.name === target : x === target);
          if (index >= 0) arr.splice(index,1);
          else if (!(byName && m.force === true)) fail('missingModTarget',prop);
        }
      } else fail('unsupportedModMode',m.mode + ':' + prop);
    }
  }
  }catch(err){
    if(activeModifier&&err&&typeof err==='object'&&!err.modifierDiagnostic)err.modifierDiagnostic=activeModifier;
    throw err;
  }
  return entity;
}
function makeResolver(records, options = {}) {
  const index = new Map(), memo = new Map();
  for (const r of records) {
    const matches = index.get(r.id) || []; matches.push(r); index.set(r.id,matches);
  }
  function lookup(origin,kind,target) {
    const key = identity(kind,target,options);
    const local = index.get(JSON.stringify([origin,key])) || [];
    const matches = local.length || origin === 'main' ? local : index.get(JSON.stringify(['main',key])) || [];
    if (matches.length !== 1) fail(matches.length ? 'ambiguousReference' : 'missingReference',key);
    return matches[0];
  }
  function resolve(r, stack = new Set()) {
    if ((index.get(r.id) || []).length !== 1) fail('ambiguousIdentity',r.id);
    if (stack.has(r.id)) fail('copyCycle',r.id);
    if (stack.size >= 100) fail('copyDepthExceeded',r.id);
    if (memo.has(r.id)) return copy(memo.get(r.id));
    let entity = copy(normalizeIdentity(r.kind,r.entity)), lineage = [], templateLineage = [], versions;
    // Functional mode separates an explicit version container from its base.
    // Historical audit and pilots keep their original strict behavior.
    if (options.separateVersions && own(entity,'_versions')) {
      if (!Array.isArray(entity._versions)) fail('invalidVersionContainer',r.id);
      versions = copy(entity._versions);
      delete entity._versions;
    }
    if (entity._copy) {
      const meta = entity._copy;
      if (!isRecord(meta)) fail('invalidCopy',r.id);
      const allowed=['name','source','className','classSource','shortName','subclassShortName','subclassSource','raceName','raceSource','level','_preserve','_mod'];
      if(typeof options.resolveTemplate==='function')allowed.push('_templates');
      if (Object.keys(meta).some(k => !allowed.includes(k))) fail('unsupportedCopyMetadata',r.id);
      const base = lookup(r.origin,r.kind,meta);
      const nextStack=new Set([...stack,r.id]);
      const parent = resolve(base,nextStack);
      if(options.separateVersions&&parent.versions?.length&&(meta._preserve?.['*']||meta._preserve?._versions))fail('inheritedVersionContainerPending',r.id);
      if(own(meta,'_templates')){
        const result=options.resolveTemplate({...r,entity},{lookup,resolve:target=>resolve(target,nextStack)});
        entity=result.entity;
        lineage=result.baseLineage;
        templateLineage=[...(parent.templateLineage||[]),...result.templateLineage];
      }else{
        entity = merge(r.kind,parent.entity,entity);
        if (meta._mod) applyMods(entity,meta._mod,{functional:options.functionalMods===true,creature:r.kind==='monster',item:r.kind==='item'});
        lineage = [base.id,...parent.lineage];
        templateLineage=parent.templateLineage||[];
      }
    }
    if (entity._mod || entity._templates || entity._versions) fail('unsupportedVariantOrTemplate',r.id);
    if (r.kind==='magicvariant' && norm(entity.inherits?.source) && norm(entity.source)!==norm(entity.inherits.source)) fail('variantSourceMismatch',r.id);
    if (identity(r.kind,entity,options) !== r.key) fail('identityChangedByMod',r.id);
    const value = {entity,lineage,...(versions===undefined?{}:{versions}),...(templateLineage.length?{templateLineage}:{})};
    memo.set(r.id,copy(value));
    return value;
  }
  function featureTarget(kind, uid) {
    if (typeof uid !== 'string') fail('invalidFeatureUid',kind);
    const p = uid.split('|').map(x => x.trim());
    if (kind === 'classFeature' && p.length >= 4 && p.length <= 6) return {name:p[0],className:p[1],classSource:p[2] || 'PHB',level:Number(p[3]),source:p[4] || p[2] || 'PHB'};
    if (kind === 'subclassFeature' && p.length >= 6 && p.length <= 8) return {name:p[0],className:p[1],classSource:p[2] || 'PHB',subclassShortName:p[3],subclassSource:p[4] || 'PHB',level:Number(p[5]),source:p[6] || p[4] || 'PHB'};
    fail('invalidFeatureUid',uid);
  }
  function references(r, entity) {
    const result = [];
    if (r.kind === 'subclass') result.push({relation:'classOwner',target:lookup(r.origin,'class',{name:entity.className,source:entity.classSource}).id});
    for (const [field,kind] of [['classFeatures','classFeature'],['subclassFeatures','subclassFeature']]) {
      if (entity[field] === undefined) continue;
      if (!Array.isArray(entity[field])) fail('invalidFeatureList',field);
      for (const ref of entity[field]) {
        const uid = typeof ref === 'string' ? ref : ref?.[kind];
        const target = lookup(r.origin,kind,featureTarget(kind,uid));
        result.push({relation:kind,target:target.id});
      }
    }
    return result;
  }
  return {resolve,lookup,references,featureTarget};
}
function audit(main,homebrew,collection=collect(main,homebrew)) {
  const {records} = collection, diagnostics = [...collection.diagnostics];
  const resolver = makeResolver(records);
  const counts = Object.create(null), bySource = Object.create(null), entities = [];
  const issues = Object.create(null);
  const totals = () => ({total:0,resolvedSubset:0,blocked:0});
  const bump = (obj,key) => obj[key] = (obj[key] || 0) + 1;
  const sourceFor = r => {
    const key = r.origin + ':' + r.entity.source;
    return bySource[key] ||= { ...totals(), kinds:Object.create(null), editions:Object.create(null), variants:0, reprints:0, inlineTags:Object.create(null), deferredMeta:Object.create(null) };
  };
  const valid = new Map(), blocked = new Set();
  const addBlocked = (r,code,detail) => {
    blocked.add(r.id);
    diagnostics.push({code,id:r.id,origin:r.origin,path:r.path,index:r.index,detail});
  };
  const observed = e => ({
    edition: typeof e.edition === 'string' ? e.edition : 'unspecified',
    variants: Array.isArray(e._versions) ? e._versions.length : 0,
    reprints: Array.isArray(e.reprintedAs) ? e.reprintedAs.length : 0
  });
  for (const r of records) {
    const c = sourceFor(r);
    const o = observed(r.entity);
    c.variants += o.variants; c.reprints += o.reprints;
    bump(c.editions,o.edition);
    for (const key of r.metaKeys || []) if (key !== 'internalCopies') bump(c.deferredMeta,key);
    try {
      const resolved = resolver.resolve(r);
      const refs = resolver.references(r,resolved.entity);
      // Tags are inventoried, not treated as resolved references.
      for (const m of JSON.stringify(resolved.entity).matchAll(/\{@([A-Za-z][A-Za-z0-9]*)\s/g)) bump(c.inlineTags,m[1]);
      valid.set(r.id,{r,resolved,refs});
    } catch(e) { addBlocked(r,e.code || 'resolutionError',e.message); }
  }
  // A resolved structure cannot depend on a structurally blocked record.
  // Propagate using reverse adjacency, including copy lineage.
  const reverse = new Map();
  for (const [id,{resolved,refs}] of valid) {
    for (const dep of new Set([...resolved.lineage,...refs.map(x => x.target)])) {
      const consumers = reverse.get(dep) || []; consumers.push(id); reverse.set(dep,consumers);
    }
  }
  const queue = [...blocked];
  for (let i=0;i<queue.length;i++) {
    const dep = queue[i];
    for (const id of reverse.get(dep) || []) {
      if (blocked.has(id)) continue;
      addBlocked(valid.get(id).r,'blockedDependency',dep); queue.push(id);
    }
  }
  for (const r of records) {
    const c = counts[r.origin + ':' + r.kind] ||= totals();
    const b = sourceFor(r), k = b.kinds[r.kind] ||= totals();
    for (const counter of [c,b,k]) {
      counter.total++;
      counter[blocked.has(r.id) ? 'blocked' : 'resolvedSubset']++;
    }
    if (blocked.has(r.id)) continue;
    const {resolved,refs} = valid.get(r.id);
    entities.push({id:r.id,kind:r.kind,origin:r.origin,path:r.path,index:r.index,blob:r.blob,
      source:r.entity.source,lineage:resolved.lineage,references:refs,status:'review-required'});
  }
  for (const d of diagnostics) bump(issues,d.code);
  return {schemaVersion:'dnd-upstream-resolution-audit.v2',commits:{main:main.commit,homebrew:homebrew.commit},
    counts,bySource,issueCounts:issues,entities,diagnostics,activation:'review-required',
    scope:'structural-subset-only; variants, inline tags, external metadata and mechanical mapping not validated'};
}
module.exports = {identity,normalizeIdentity,collect,makeResolver,applyMods,audit,mainEntityFile,isResolverKind:kind=>kinds.has(kind)};
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 3 && args.length !== 5) throw new Error('Usage: node resolver.js MAIN_DIR BREW_DIR OUT_JSON [MAIN_REF BREW_REF]');
    const [main,brew,out,mref,bref] = args;
    const result = audit(openSnapshot(main,mref),openSnapshot(brew,bref));
    fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});
    fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({out,counts:result.counts,diagnostics:result.diagnostics.length}));
    if(result.diagnostics.length) process.exitCode = 2;
  } catch(e) { console.error(e.message); process.exitCode = 1; }
}
