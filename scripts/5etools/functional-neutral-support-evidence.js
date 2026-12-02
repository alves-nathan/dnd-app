'use strict';
// Source-neutral preservation of explicitly identified Main and Brew support data.
// This is not a source decision, canonical pack, or mechanical activation.
const {digest}=require('./integrated-review');
const {buildAttributionWorksheet}=require('./functional-attribution-worksheet');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
const arrayRules=new Map([
 ['data/msbcr.json',new Map([['cr','challengeRatingSupport']])],
 ['data/converter.json',new Map([['converterSample','converterSampleSupport']])],
 ['data/loot.json',new Map([['dragonMundaneItems','lootTableSupport']])]
]);
const objectRules=new Map([
 ['data/generated/gendata-tag-redirects.json',new Map(['actions.html','backgrounds.html','bestiary.html','charcreationoptions.html','classes.html','conditionsdiseases.html','cultsboons.html','feats.html','items.html','itemProperty','languages.html','objects.html','optionalfeatures.html','races.html','rewards.html','sense','skill','spells.html','trapshazards.html','variantrules.html','vehicles.html'].map(k=>[k,'tagRedirectSupport']))],
 ['data/generated/bookref-dmscreen.json',new Map([['reference','publicationReferenceSupport'],['data','publicationReferenceSupport']])],
 ['data/generated/bookref-quick.json',new Map([['reference','publicationReferenceSupport'],['data','publicationReferenceSupport']])],
 ['data/spells/sources.json',new Map(['AAG','AI','AitFR-AVT','FTD','IDRotF','LLK','PHB','SatO','SCC','TCE','XGE','BMT','XPHB','FRHoF','EFA','AU','WoW'].map(k=>[k,'spellSourceIndexSupport']))],
 ['data/magicvariants.json',new Map([['linkedLootTables','lootTableSupport']])]
]);
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const relativePath=p=>text(p)&&!p.includes(String.fromCharCode(92))&&p.split('/').every(v=>v&&v!=='.'&&v!=='..');
function isBrewContentPath(p){
 if(!relativePath(p))return false;
 const parts=p.split('/'),first=parts[0],last=parts[parts.length-1];
 return parts.length>1&&!first.startsWith('_')&&last.length>5&&last.endsWith('.json');
}
const generatedPaths=new Set(['_generated/index-sources.json','_generated/index-meta.json','_generated/index-props.json','_generated/index-timestamps.json']);
const exactText=v=>text(v)&&v.trim()===v;
const stringList=v=>Array.isArray(v)&&v.length>0&&v.every(exactText);
function isBrewSupportCandidate(r){
 return r.origin==='homebrew'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.attribution==='unattributed'&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&
  (generatedPaths.has(r.path)||r.kind==='_meta'&&isBrewContentPath(r.path));
}
// Validate the exact observed support role, never the correctness of its
// ownership, aliases, dependency targets or editorial declarations.
function classifyNeutralSupport(r,value,snapshot){
 if(isBrewSupportCandidate(r)){
  if(r.path==='_generated/index-sources.json'){
   return text(r.kind)&&r.kind.trim()===r.kind&&relativePath(value)&&snapshot?.files.has(value)?'homebrewSourceIndexSupport':null;
  }
  if(r.path==='_generated/index-timestamps.json'){
   return isBrewContentPath(r.kind)&&snapshot?.files.has(r.kind)&&rec(value)&&Object.hasOwn(value,'a')&&Object.hasOwn(value,'m')&&Object.entries(value).every(([k,v])=>['a','m','p'].includes(k)&&Number.isSafeInteger(v)&&v>=0)?'homebrewTimestampIndexSupport':null;
  }
  if(r.path==='_generated/index-props.json'){
   return exactText(r.kind)&&rec(value)&&Object.keys(value).length>0&&Object.entries(value).every(([p,dir])=>isBrewContentPath(p)&&snapshot?.files.has(p)&&exactText(dir)&&p.split('/')[0]===dir)?'homebrewPropertyIndexSupport':null;
  }
  if(r.path==='_generated/index-meta.json'){
   // Basenames in this index are not paths or source codes. Only classify
   // the observed metadata shape; never derive ownership or rules edition.
   return exactText(r.kind)&&relativePath(r.kind)&&!r.kind.includes('/')&&r.kind.endsWith('.json')&&rec(value)&&stringList(value.n)&&stringList(value.a)&&[0,1].includes(value.e)&&Object.entries(value).every(([k,v])=>['n','a','e'].includes(k)||k==='s'&&exactText(v)||k==='p'&&Number.isSafeInteger(v)&&v>=0)?'homebrewMetadataIndexSupport':null;
  }
  return rec(value)&&Array.isArray(value.sources)&&value.sources.length>0&&value.sources.every(s=>rec(s)&&text(s.json)&&s.json.trim()===s.json)?'homebrewSharedDeclarationSupport':null;
 }
 if(r.origin!=='main'||r.sourceId!==JSON.stringify(['main',null])||r.attribution!=='unattributed')return null;
 if(r.rootArray===true&&r.lane==='otherCollection'&&r.disposition==='sourcePending')return arrayRules.get(r.path)?.get(r.kind)||null;
 if(r.rootArray===false&&r.index===null&&r.lane==='supportValue'&&r.disposition==='sharedSupportPending')return objectRules.get(r.path)?.get(r.kind)||null;
 return null;
}
function buildNeutralSupportEvidence(plan,manifest,snapshots,worksheet){
 const rebuilt=buildAttributionWorksheet(plan,manifest);
 if(worksheet)assert(digest(worksheet)===digest(rebuilt),'functionalNeutralSupportWorksheetMismatch');
 const pending=new Set(rebuilt.candidates.flatMap(g=>g.rows.map(r=>r.coordinate))),records=[],byCategory={};let lastPath=null,json;
 for(const r of plan.rows){
  const mainCategory=classifyNeutralSupport(r);
  if(!mainCategory&&!isBrewSupportCandidate(r))continue;
  const key=coord(r),snapshot=snapshots[r.origin],fileKey=JSON.stringify([r.origin,r.path]);
  assert(pending.has(key)&&snapshot&&snapshot.commit===plan.commits[r.origin]&&snapshot.files.get(r.path)===r.blob,'functionalNeutralSupportSnapshotMismatch');
  if(lastPath!==fileKey){json=snapshot.readJson(r.path);lastPath=fileKey;}
  const value=r.rootArray?json?.[r.kind]?.[r.index]:json?.[r.kind];
  assert(value!==undefined&&digest(value)===r.valueFingerprint,'functionalNeutralSupportInputMismatch');
  const category=mainCategory??classifyNeutralSupport(r,value,snapshot);
  if(!category)continue;
  assert(r.origin==='homebrew'||rec(value),'functionalNeutralSupportInputMismatch');
  records.push({coordinate:key,origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,category,content:value,activation:'review-required',mechanicallyExecutable:false});
  bump(byCategory,category);
 }
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 assert(new Set(records.map(r=>r.coordinate)).size===records.length&&records.length<=pending.size,'functionalNeutralSupportCoverageMismatch');
 const summary={observedPending:pending.size,preserved:records.length,remainingUnclassifiedForNeutralSupport:pending.size-records.length,byCategory};
 const body={schemaVersion:'dnd-upstream-functional-neutral-support-evidence.v1',commits:plan.commits,inputPlan:plan.fingerprint,manifest:manifest.fingerprint,worksheet:rebuilt.fingerprint,summary,records,scope:'privateSourceNeutralEvidenceOnly',ownership:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={classifyNeutralSupport,buildNeutralSupportEvidence};
