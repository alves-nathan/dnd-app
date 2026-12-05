'use strict';
// Bounded positive predicates only. PageFilterSpells passes s.level and
// s.school directly to the filter box. This is not a full ModalFilterSpells
// emulation (source/default/exclusion/legacy policy is not established).
const {digest}=require('./integrated-review');
const modes=new Set(['innate','known','prepared','expanded']);
const schools=new Set(['A','C','D','E','V','I','N','T']);
const rec=v=>v&&typeof v==='object'&&!Array.isArray(v);
// Restrict bare class filter labels to the standard core class publications.
// Nonstandard suffixes, variant merging and exclusion policy remain pending.
const coreClasses=new Set(['BARBARIAN','BARD','CLERIC','DRUID','FIGHTER','MONK','PALADIN','RANGER','ROGUE','SORCERER','WARLOCK','WIZARD']);
function buildClassSelectorIndex(items,edges){
 const index=new Map();
 for(const e of edges){
  if(e.relation!=='spellClass'||e.status!=='resolvedIdentity'||e.remainingLinkContract?.status!=='structureVerified')continue;
  const spell=items.get(e.fromId),target=items.get(e.resolvedItemId),raw=target?.payload?.mechanics?.upstreamClassRecord;
  if(spell?.provenance?.origin!=='5etools'||target?.kind!=='class'||target.provenance?.origin!=='5etools'||target.metadata?.versionOrigin||!['PHB','XPHB'].includes(raw?.source)||typeof raw.name!=='string'||!coreClasses.has(raw.name.toUpperCase())||raw.name!==target.name||e.fromEra!==e.targetEra||!['2014','2024'].includes(e.targetEra))continue;
  const condition=e.spellListCondition;
  if(condition?.kind!=='unconditional'&&!(condition?.kind==='publicationDefined'&&condition.unqualified===true))continue;
  const list=index.get(e.fromId)??[];
  list.push({className:raw.name.toUpperCase(),classId:target.id,source:raw.source,edgeFingerprint:digest(e),condition});
  index.set(e.fromId,list);
 }
 return index;
}
function parseBoundedSelector(raw){
 if(!rec(raw))return null;
 const keys=Object.keys(raw),mode=Object.hasOwn(raw,'all')?'all':Object.hasOwn(raw,'choose')?'choose':null;
 if(!mode||typeof raw[mode]!=='string'||keys.some(k=>k!==mode&&!(mode==='choose'&&k==='count')))return null;
 if(Object.hasOwn(raw,'count')&&(!Number.isSafeInteger(raw.count)||raw.count<1))return null;
 const predicates={};
 for(const clause of raw[mode].split('|')){
  const parts=clause.split('=');
  if(parts.length!==2)return null;
  const key=parts[0].trim().toLowerCase(),values=parts[1].split(';').map(v=>v.trim().toUpperCase());
  if(Object.hasOwn(predicates,key)||!values.length||new Set(values).size!==values.length)return null;
  if(key==='level'&&values.every(v=>/^[0-9]$/.test(v)))predicates.level=values.map(Number).sort((a,b)=>a-b);
  else if(key==='school'&&values.every(v=>schools.has(v)))predicates.school=values.sort();
  else if(key==='class'&&values.every(v=>coreClasses.has(v)))predicates.class=values.sort();
  else return null;
 }
 if(!Object.keys(predicates).length)return null;
 return {mode,predicates,count:mode==='choose'?(raw.count??null):null};
}
function matchBoundedSelector(raw,spell,classEvidence=[]){
 const parsed=parseBoundedSelector(raw);
 if(!parsed||!Number.isSafeInteger(spell?.level)||spell.level<0||spell.level>9||!schools.has(spell.school))return null;
 return (!parsed.predicates.level||parsed.predicates.level.includes(spell.level))&&(!parsed.predicates.school||parsed.predicates.school.includes(spell.school))&&(!parsed.predicates.class||classEvidence.some(e=>parsed.predicates.class.includes(e.className)));
}
function bindSelectorCandidates(rows,spell,owner,ownerRaw,descriptor,classEvidence=[]){
 const result=[];
 for(const e of rows){
  if(e.status!=='selectorPending'||!modes.has(e.context?.additionType)||e.context?.choiceCandidate)continue;
  const parsed=parseBoundedSelector(e.raw);
  if(!parsed||matchBoundedSelector(e.raw,spell,classEvidence)!==true)continue;
  const block=ownerRaw?.additionalSpells?.[e.context.block],named=descriptor?.subSubclasses;
  if(!rec(block)||!(named===undefined||Array.isArray(named)&&named.length>0&&typeof block.name==='string'&&named.includes(block.name)))continue;
  result.push({path:e.path,rawFingerprint:digest(e.raw),context:e.context,selector:parsed,blockBinding:{blockFingerprint:digest(block),blockCount:ownerRaw.additionalSpells.length,descriptorCompatible:true},targetFieldFingerprint:digest({level:spell.level,school:spell.school}),...(parsed.predicates.class?{classEvidence:classEvidence.filter(c=>parsed.predicates.class.includes(c.className))}:{}),ownerId:owner.id,status:'boundedPredicateMatched',candidateUniverse:'notEstablished',selectionAuthorized:false,grantAuthorized:false,runtimeEligible:false});
 }
 return result;
}
module.exports={parseBoundedSelector,matchBoundedSelector,bindSelectorCandidates,buildClassSelectorIndex};
