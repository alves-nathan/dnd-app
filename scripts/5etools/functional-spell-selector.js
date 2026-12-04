'use strict';
// Bounded positive predicates only. PageFilterSpells passes s.level and
// s.school directly to the filter box. This is not a full ModalFilterSpells
// emulation (source/default/exclusion/legacy policy is not established).
const {digest}=require('./integrated-review');
const modes=new Set(['innate','known','prepared','expanded']);
const schools=new Set(['A','C','D','E','V','I','N','T']);
const rec=v=>v&&typeof v==='object'&&!Array.isArray(v);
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
  else return null;
 }
 if(!Object.keys(predicates).length)return null;
 return {mode,predicates,count:mode==='choose'?(raw.count??null):null};
}
function matchBoundedSelector(raw,spell){
 const parsed=parseBoundedSelector(raw);
 if(!parsed||!Number.isSafeInteger(spell?.level)||spell.level<0||spell.level>9||!schools.has(spell.school))return null;
 return (!parsed.predicates.level||parsed.predicates.level.includes(spell.level))&&(!parsed.predicates.school||parsed.predicates.school.includes(spell.school));
}
function bindSelectorCandidates(rows,spell,owner,ownerRaw,descriptor){
 const result=[];
 for(const e of rows){
  if(e.status!=='selectorPending'||!modes.has(e.context?.additionType)||e.context?.choiceCandidate)continue;
  const parsed=parseBoundedSelector(e.raw);
  if(!parsed||matchBoundedSelector(e.raw,spell)!==true)continue;
  const block=ownerRaw?.additionalSpells?.[e.context.block],named=descriptor?.subSubclasses;
  if(!rec(block)||!(named===undefined||Array.isArray(named)&&named.length>0&&typeof block.name==='string'&&named.includes(block.name)))continue;
  result.push({path:e.path,rawFingerprint:digest(e.raw),context:e.context,selector:parsed,blockBinding:{blockFingerprint:digest(block),blockCount:ownerRaw.additionalSpells.length,descriptorCompatible:true},targetFieldFingerprint:digest({level:spell.level,school:spell.school}),ownerId:owner.id,status:'boundedPredicateMatched',candidateUniverse:'notEstablished',selectionAuthorized:false,grantAuthorized:false,runtimeEligible:false});
 }
 return result;
}
module.exports={parseBoundedSelector,matchBoundedSelector,bindSelectorCandidates};
