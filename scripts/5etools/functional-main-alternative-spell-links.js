'use strict';
// Main reverse lookup is generated from additionalSpells (including selector
// and migrated results). A qualified owner is evidence, not a forward grant.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const norm=v=>v.trim().toLowerCase();
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=(...v)=>JSON.stringify(v);
const supported=new Set(['subclass','feat','optionalfeature','background','race']);
const other=new Set(['classVariant','reward','charoption']);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
// Pinned Renderer.race.getSubraceName. This is a generated lookup name,
// not a global alias or a substitution for the physical child identity.
function generatedRaceName(base,child){
 if(!child)return base;
 const m=/^(.*?)(\(.*?\))$/i.exec(base);
 return m?m[1]+'('+m[2].slice(1,-1)+'; '+child+')':base+' ('+child+')';
}
function buildMainAlternativeSpellLinks(items){
 const index=new Map(),derived=new Map(),records=[],summary={spells:0,spellsWithAlternativeAccess:0,declarations:0,ownerBound:0,ownerPending:0,semanticPending:0,byKind:{},byStatus:{}};
 for(const i of items.values()){
  if(i.provenance?.origin!=='5etools'||i.metadata?.versionOrigin)continue;
  const m=i.payload?.mechanics,p=i.provenance;
  // sourceType describes the mechanical family (invocation, fightingStyle,
  // metamagic, etc.), not the physical optionalfeature root. Use provenance.
  let physicalKind;
  try{physicalKind=JSON.parse(p.entityKey)[0];}catch{continue;}
  const kind=i.kind==='subclass'&&physicalKind==='subclass'?'subclass':i.kind==='feat'&&physicalKind==='feat'?'feat':i.kind==='feature'&&physicalKind==='optionalfeature'?'optionalfeature':i.kind==='background'&&physicalKind==='background'?'background':i.kind==='species'&&physicalKind==='race'?'race':null;
  if(!kind)continue;
  const raw=kind==='subclass'?m?.upstreamClassRecord:['feat','optionalfeature'].includes(kind)?m?.upstreamFeature:m?.upstreamOrigin;
  if(!text(raw?.name)||raw.source!==p.sourceCode)continue;
  try{if(identity(kind,raw)!==p.entityKey)continue;}catch{continue;}
  const k=kind==='subclass'?key(kind,raw.classSource,norm(raw.className),raw.source,norm(raw.shortName??raw.name)):key(kind,raw.source,norm(raw.name));
  const list=index.get(k)??[];list.push(i);index.set(k,list);
 }
 // Derived race lookup names are qualified by their explicit base descriptor.
 const parents=new Map();
 for(const i of items.values()){
  const p=i.provenance,m=i.payload?.mechanics,raw=m?.upstreamOrigin;
  if(i.kind!=='species'||p?.origin!=='5etools'||i.metadata?.versionOrigin||!raw||!text(raw.name)||raw.source!==p.sourceCode)continue;
  try{if(identity('race',raw)!==p.entityKey)continue;}catch{continue;}
  const list=parents.get(p.entityKey)??[];list.push(i);parents.set(p.entityKey,list);
 }
 for(const i of items.values()){
  const p=i.provenance,m=i.payload?.mechanics,child=m?.subraceRecord,base=m?.baseRecord,parent=m?.parent,merged=m?.upstreamOrigin;
  if(i.kind!=='species'||p?.origin!=='5etools'||i.metadata?.versionOrigin||!child||!base||!parent||!merged||child.source!==p.sourceCode||merged.source!==child.source||!text(base.name)||!text(base.source)||child.raceName!==base.name||child.raceSource!==base.source)continue;
  let baseKey;try{
   if(identity('subrace',child,{allowUnnamedSubrace:true})!==p.entityKey)continue;
   baseKey=identity('race',base);
   if(parent.key!==baseKey||parent.name!==base.name||parent.source!==base.source)continue;
  }catch{continue;}
  const list=parents.get(baseKey)??[];
  if(list.length!==1)continue;
  const b=list[0],bp=b.provenance;
  if(bp.path!==parent.path||bp.index!==parent.index||bp.blob!==parent.blob||bp.commit!==p.commit||digest(b.payload.mechanics.upstreamOrigin)!==digest(base)||!p.lineage?.includes(JSON.stringify(['main',baseKey])))continue;
  const expected=Object.hasOwn(child,'additionalSpells')?child.additionalSpells:base.additionalSpells;
  if(!Array.isArray(expected)||!expected.length||digest(expected)!==digest(merged.additionalSpells??null))continue;
  const k=key('race',child.source,norm(generatedRaceName(base.name,child.name)),base.source,norm(base.name));
  const candidates=derived.get(k)??[];candidates.push(i);derived.set(k,candidates);
 }
 for(const spell of items.values()){
  if(spell.kind!=='spell'||spell.provenance?.origin!=='5etools')continue;
  summary.spells++;
  const access=spell.payload.mechanics?.upstreamSpell?.access;
  if(!rec(access))continue;
  let count=0;
  function add(kind,path,value,status,target){
   summary.declarations++;summary.semanticPending++;count++;
   summary[target?'ownerBound':'ownerPending']++;bump(summary.byKind,supported.has(kind)||other.has(kind)?kind:'other');bump(summary.byStatus,status);
   records.push({spellId:spell.id,kind:supported.has(kind)||other.has(kind)?kind:'other',path,witnessFingerprint:digest(value),status,...(target?{ownerId:target.id,ownerFingerprint:digest(target),ownerEra:target.source?.rulesEra??null,spellEra:spell.source?.rulesEra??null}:{}),semanticClosure:'notEstablished',runtimeEligible:false});
  }
  function bind(kind,path,value,k){
   const isDerived=kind==='race'&&value!==true;
   if(isDerived&&(!rec(value)||!text(value.baseName)||!text(value.baseSource)||Object.keys(value).length!==2)){add(kind,path,value,'derivedRaceOwnerPending');return;}
   const candidates=isDerived?(derived.get(key('race',path[1],norm(path[2]),value.baseSource,norm(value.baseName)))??[]):(index.get(k)??[]);
   if(isDerived&&candidates.length!==1){add(kind,path,value,'derivedRaceOwnerPending');return;}
   if(candidates.length!==1){add(kind,path,value,candidates.length?'ownerAmbiguous':'ownerMissing');return;}
   const owner=candidates[0];
   const m=owner.payload.mechanics;
   const raw=kind==='subclass'?m.upstreamClassRecord:['feat','optionalfeature'].includes(kind)?m.upstreamFeature:m.upstreamOrigin;
   // Reverse lookup may include migrated or selector-derived spells. Require
   // retained forward additionalSpells, but do not imply a specific grant.
   if(kind==='subclass'&&(!rec(value)||!text(value.name)||norm(value.name)!==norm(raw.name))){add(kind,path,value,'ownerDescriptorPending');return;}
   if(['feat','background'].includes(kind)&&value!==true){add(kind,path,value,'lookupValuePending');return;}
   if(kind==='optionalfeature'&&(!rec(value)||!Array.isArray(value.featureType)||digest(value.featureType)!==digest(raw.featureType??null))){add(kind,path,value,'ownerDescriptorPending');return;}
   if(!Array.isArray(raw.additionalSpells)||!raw.additionalSpells.length){add(kind,path,value,'forwardDeclarationPending');return;}
   add(kind,path,value,'qualifiedOwnerBound',owner);
  }
  function walk(kind,root,depth,parts){
   if(!rec(root)||!Object.keys(root).length){add(kind,parts,root,'lookupShapePending');return;}
   for(const [part,value] of Object.entries(root)){
    const p=[...parts,part];
    if(!text(part)){add(kind,p,value,'lookupShapePending');continue;}
    if(depth>1){walk(kind,value,depth-1,p);continue;}
    const args=kind==='subclass'?[kind,p[1],norm(p[2]),p[3],norm(p[4])]:[kind,p[1],norm(p[2])];
    bind(kind,p,value,key(...args));
   }
  }
  for(const [kind,value] of Object.entries(access)){
   if(kind==='class'||kind==='classVariant')continue; // variant class lists have a dedicated contract
   if(supported.has(kind))walk(kind,value,kind==='subclass'?4:2,[kind]);
   else if(kind==='reward'||kind==='charoption'){
    if(!rec(value)||!Object.keys(value).length){add(kind,[kind],value,'lookupShapePending');continue;}
    for(const [source,group] of Object.entries(value)){
     if(!text(source)||!rec(group)||!Object.keys(group).length){add(kind,[kind,source],group,'lookupShapePending');continue;}
     for(const [name,details] of Object.entries(group))add(kind,[kind,source,name],details,text(name)&&details===true?'referenceOwnerPending':'lookupShapePending');
    }
   }
   else add(kind,[kind],value,'unsupportedAccessCategoryPending');
  }
  if(count)summary.spellsWithAlternativeAccess++;
 }
 records.sort((a,b)=>cmp(a.spellId,b.spellId)||cmp(key(...a.path),key(...b.path)));
 assert(summary.declarations===summary.ownerBound+summary.ownerPending&&summary.semanticPending===summary.declarations&&records.length===summary.declarations,'functionalMainAlternativeSpellAccountingMismatch');
 return {summary,records,scope:'reverseLookupOwnerEvidenceOnly',semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={buildMainAlternativeSpellLinks};
