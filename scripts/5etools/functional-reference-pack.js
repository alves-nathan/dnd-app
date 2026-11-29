'use strict';
// Separate private reference contract. Raw observations are never gameplay grants.
const {digest}=require('./integrated-review');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const assert=(ok,c)=>{if(!ok)throw Error(c);};
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const clone=v=>JSON.parse(JSON.stringify(v));
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const sourceKey=r=>JSON.stringify([r.origin,JSON.parse(r.sourceId)[1]]);
const schema='dnd-upstream-reference-pack.v1';
const consultation=new Set(['variantrule','table','tableGroup','deity']);
const definitions=new Set(['itemProperty','itemType','itemMastery','language','skill','sense','legendaryGroup']);
const mechanics=new Set(['itemGroup','action','status','disease','reward','vehicle','trap','hazard','object','psionic','charoption','facility','deck','card','cult','boon']);
const fluff=new Set(['raceFluff','backgroundFluff','classFluff','subclassFluff','featFluff','optionalfeatureFluff','spellFluff','monsterFluff','itemFluff','conditionFluff','vehicleFluff','objectFluff','trapFluff','hazardFluff','deityFluff']);
// Explicit Main collection/path pairs observed in the pinned snapshot.
// These are references, never executable loot rolls, crafting or grants.
const extraConsultation=new Map([
 ['data/recipes.json',new Set(['recipe'])],
 ['data/homecrafts.json',new Set(['crochetPattern'])],
 ['data/names.json',new Set(['name'])],
 ['data/life.json',new Set(['lifeClass','lifeBackground','lifeTrinket'])],
 ['data/languages.json',new Set(['languageScript'])],
 ['data/fluff-recipes.json',new Set(['recipeFluff'])],
 ['data/fluff-homecrafts.json',new Set(['crochetPatternFluff'])],
 ['data/fluff-bastions.json',new Set(['facilityFluff'])],
 ['data/fluff-languages.json',new Set(['languageFluff'])],
 ['data/fluff-charcreationoptions.json',new Set(['charoptionFluff'])]
]);
const extraMechanics=new Map([
 ['data/encounters.json',new Set(['encounter'])],
 ['data/makebrew-creature.json',new Set(['makebrewCreatureTrait','makebrewCreatureAction'])],
 ['data/monsterfeatures.json',new Set(['monsterfeatures'])],
 ['data/bestiary/template.json',new Set(['monsterTemplate','legendaryGroupTemplate'])],
 ['data/vehicles.json',new Set(['vehicleUpgrade'])],
 ['data/items-base.json',new Set(['itemTypeAdditionalEntries','itemEntry'])],
 ['data/loot.json',new Set(['individual','hoard','dragon','gems','artObjects','magicItems','dragonMundaneItems'])]
]);
const auxiliaryCategories=new Set(['externalVttSupport','unscannedEntity','sourceMetadata','sourceSupportValue','publicationStructure','unclassifiedCollection','cardRenderingSupport','rendererExample','encounterBuilderSupport','converterSampleSupport','challengeRatingSupport']);
const technicalCollections=new Map([
 ['data/makecards.json',new Map([['reducedItemProperty','cardRenderingSupport'],['reducedItemType','cardRenderingSupport']])],
 ['data/renderdemo.json',new Map([['renderdemo','rendererExample']])],
 ['data/encounterbuilder.json',new Map([['encounterShape','encounterBuilderSupport']])],
 ['data/converter.json',new Map([['converterSample','converterSampleSupport']])],
 ['data/msbcr.json',new Map([['cr','challengeRatingSupport']])]
]);
// The pinned class, spell and bestiary adapters use foundry.json, not
// foundry-*.json. Do not broaden this to arbitrary filenames or Brew.
const nestedFoundryPaths=new Set(['data/class/foundry.json','data/spells/foundry.json','data/bestiary/foundry.json']);
function isMainFoundry(r){return r.origin==='main'&&(nestedFoundryPaths.has(r.path)||/^data\/(?:[^/]+\/)*foundry-[^/]+\.json$/.test(r.path));}
function auxiliaryCategory(r){
 if(isMainFoundry(r))return 'externalVttSupport';
 if(r.origin==='main'&&r.rootArray===true&&r.lane==='otherCollection'&&technicalCollections.get(r.path)?.has(r.kind))return technicalCollections.get(r.path).get(r.kind);
 if(r.lane==='unscannedEntity')return 'unscannedEntity';
 if(r.lane==='supportMetadata')return 'sourceMetadata';
 if(r.lane==='supportValue')return 'sourceSupportValue';
 if(['publicationSection','publicationIndex'].includes(r.lane))return 'publicationStructure';
 return 'unclassifiedCollection';
}
function safeAuxiliaryCategory(value){return auxiliaryCategories.has(value)?value:'unclassifiedCollection';}
// Proposed bootstrap treatment only. Never auto-close or exclude an input.
function auxiliaryRole(category){
 switch(safeAuxiliaryCategory(category)){
  case 'externalVttSupport':case 'cardRenderingSupport':case 'rendererExample':case 'converterSampleSupport':return 'externalToolEvidence';
  case 'sourceMetadata':case 'sourceSupportValue':return 'sourceAndDependencyEvidence';
  case 'encounterBuilderSupport':case 'challengeRatingSupport':return 'mechanicalSupportReview';
  case 'publicationStructure':return 'publicationReview';
  case 'unscannedEntity':return 'entityClassificationReview';
  default:return 'unclassifiedReview';
 }
}
function referenceUsage(r){
 if(r.disposition!=='included')return null;
 if(r.origin==='homebrew'){
  // Only approved, explicitly attributed root records in the exact indexed
  // file may enter review packs. Mechanical canonical kinds stay pending.
  const b=r.homebrewReview;
  if(!b||b.path!==r.path||b.blob!==r.blob||b.activation!=='review-required'||b.distribution!=='blocked'||
     !['homebrew','third-party'].includes(b.classification))return null;
  if(r.kind==='_meta'&&r.lane==='supportMetadata'&&r.attribution==='uniqueIndexedFile'&&r.rootArray===false&&r.index===null&&b.fileMetadataFingerprint&&r.valueFingerprint===b.fileMetadataFingerprint)return 'auxiliaryPending';
  if(r.attribution!=='explicitRecord'||r.rootArray!==true)return null;
  if(r.lane==='resolverEntity'){
   if(definitions.has(r.kind))return 'definitionSupport';
   if(mechanics.has(r.kind))return 'mechanicalReferencePending';
   if(consultation.has(r.kind))return 'consultation';
   return null;
  }
  if(r.lane==='otherCollection'&&fluff.has(r.kind))return 'consultation';
  if(['otherCollection','unscannedEntity'].includes(r.lane))return 'auxiliaryPending';
  return null;
 }
 if(r.origin!=='main')return null;
 // Foundry records are adapter metadata, not canonical definitions or
 // mechanical grants, even if the collection has a recognized kind.
 if(isMainFoundry(r)&&['otherCollection','unscannedEntity','supportMetadata','supportValue'].includes(r.lane))return 'auxiliaryPending';
 if(r.lane==='publicationSection'&&['data','bookData','adventureData'].includes(r.kind)||r.lane==='publicationIndex'&&['book','adventure'].includes(r.kind))return 'consultation';
 if(['resolverEntity','unscannedEntity'].includes(r.lane)){
  if(definitions.has(r.kind))return 'definitionSupport';
  if(mechanics.has(r.kind))return 'mechanicalReferencePending';
  if(consultation.has(r.kind))return 'consultation';
 }
 if(r.lane==='otherCollection'&&fluff.has(r.kind)&&/(?:^|\/)fluff-[^/]+\.json$/.test(r.path))return 'consultation';
 if(r.lane==='otherCollection'&&r.rootArray===true){
  if(extraConsultation.get(r.path)?.has(r.kind))return 'consultation';
  if(extraMechanics.get(r.path)?.has(r.kind))return 'mechanicalReferencePending';
 }
 // Retain selected auxiliary input as private evidence, not consultation or
 // canonical mechanics. Unselected/shared-source records remain excluded.
 // Resolver-root kinds remain the responsibility of the canonical converters.
 if(['otherCollection','unscannedEntity','supportMetadata','supportValue','publicationSection','publicationIndex'].includes(r.lane))return 'auxiliaryPending';
 return null;
}
function titleOf(r,value){
 if(rec(value)){
  for(const k of ['name','caption','title','abbreviation','id'])if(nonempty(value[k]))return value[k].trim();
 }
 return r.kind+(r.index===null?'':' #'+(r.index+1));
}
function verifyPlan(plan){
 const {fingerprint,...body}=plan;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&digest(body)===fingerprint,'functionalReferencePlanInvalid');
}
function recordFor(r,value,commit){
 const usage=referenceUsage(r);
 assert(usage&&digest(value)===r.valueFingerprint,'functionalReferenceInputMismatch');
 const source=JSON.parse(r.sourceId);
 assert(Array.isArray(source)&&source.length===2&&source[0]===r.origin&&nonempty(source[1])&&sourceKey(r)===r.sourceId,'functionalReferenceSourceInvalid');
 assert(nonempty(r.path)&&!r.path.startsWith('/')&&!r.path.includes('\\')&&r.path.split('/').every(x=>x&&x!=='.'&&x!=='..')&&nonempty(r.kind)&&(r.rootArray===true&&Number.isSafeInteger(r.index)&&r.index>=0||usage==='auxiliaryPending'&&r.rootArray===false&&r.index===null),'functionalReferenceCoordinateInvalid');
 const provenance={origin:r.origin,commit,blob:r.blob,path:r.path,kind:r.kind,index:r.index,attribution:r.attribution??'unrecorded',inputFingerprint:r.valueFingerprint,...(r.origin==='homebrew'?{homebrewReview:clone(r.homebrewReview)}:{}),...(usage==='auxiliaryPending'?{lane:r.lane,rootArray:r.rootArray,auxiliaryCategory:auxiliaryCategory(r),auxiliaryRole:auxiliaryRole(auxiliaryCategory(r))}:{})};
 return {id:'upstream:reference:'+digest([r.sourceId,coordinate(r)]),sourceId:r.sourceId,kind:r.kind,usage,title:titleOf(r,value),provenance,content:clone(value),activation:'review-required',mechanicallyExecutable:false};
}
function packId(sourceId,usage){return 'upstream:reference-pack:'+digest([sourceId,usage]);}
function buildReferencePacks(plan,inputs){
 verifyPlan(plan);
 const expected=new Map(),seen=new Set(),groups=new Map();
 for(const r of plan.rows){
  const k=coordinate(r);assert(!expected.has(k),'functionalReferenceDuplicateCoordinate');expected.set(k,r);
 }
 for(const {descriptor:r,value} of inputs){
  const k=coordinate(r),original=expected.get(k);
  assert(original&&original.disposition==='included'&&!seen.has(k)&&digest(original)===digest(r)&&digest(value)===r.valueFingerprint,'functionalReferenceInputMismatch');seen.add(k);
  const usage=referenceUsage(r);if(!usage)continue;
  const item=recordFor(r,value,plan.commits[r.origin]),key=JSON.stringify([r.sourceId,usage]);
  const g=groups.get(key)||{sourceId:r.sourceId,usage,records:[]};g.records.push(item);groups.set(key,g);
 }
 assert(seen.size===plan.rows.filter(r=>r.disposition==='included').length,'functionalReferenceSelectionIncomplete');
 return [...groups.values()].map(g=>{
  const body={schemaVersion:schema,id:packId(g.sourceId,g.usage),sourceId:g.sourceId,usage:g.usage,commits:plan.commits,bindings:{inputPlan:plan.fingerprint,scope:plan.bindings.scope},activation:'review-required',runtimeEligible:false,records:g.records.sort((a,b)=>cmp(a.id,b.id))};
  return {...body,fingerprint:digest(body)};
 }).sort((a,b)=>cmp(a.id,b.id));
}
// Validate every output against its exact input descriptor, not merely the
// self-declared pack checksum. Reconstruct record metadata from its raw value.
function validateReferencePacks(plan,packs){
 verifyPlan(plan);
 const expected=new Map(plan.rows.filter(r=>referenceUsage(r)).map(r=>[coordinate(r),r]));
 const seen=new Set(),ids=new Set(),packIds=new Set(),outputs=new Map();
 for(const pack of packs){
  const {fingerprint,...body}=pack;
  assert(pack.schemaVersion===schema&&pack.activation==='review-required'&&pack.runtimeEligible===false&&digest(body)===fingerprint&&digest(pack.commits)===digest(plan.commits)&&pack.bindings?.inputPlan===plan.fingerprint&&pack.bindings?.scope===plan.bindings.scope&&pack.id===packId(pack.sourceId,pack.usage)&&!packIds.has(pack.id)&&Array.isArray(pack.records)&&pack.records.length>0,'functionalReferencePackInvalid');
  packIds.add(pack.id);
  for(const item of pack.records){
   const k=coordinate(item.provenance),r=expected.get(k);
   assert(r&&!seen.has(k)&&!ids.has(item.id)&&item.sourceId===pack.sourceId&&item.usage===pack.usage&&digest(item)===digest(recordFor(r,item.content,plan.commits[r.origin])),'functionalReferenceRecordInvalid');
   seen.add(k);ids.add(item.id);
   outputs.set(k,{id:item.id,packId:pack.id,fingerprint:digest(item),usage:item.usage,...(item.usage==='auxiliaryPending'?{auxiliaryCategory:item.provenance.auxiliaryCategory,auxiliaryRole:item.provenance.auxiliaryRole}:{})});
  }
 }
 assert(seen.size===expected.size,'functionalReferenceCoverageMismatch');
 return outputs;
}
// Pure offline consultation boundary. Only validated records, source and kind
// filters, no HTML interpretation, no implicit runtime or grant activation.
function createReferenceIndex(plan,packs){
 validateReferencePacks(plan,packs);
 const records=packs.flatMap(p=>p.records),byId=new Map(records.map(r=>[r.id,r]));
 const searchable=records.map(r=>({r,key:[r.title,r.kind,r.sourceId].join(' ').toLowerCase()}));
 return {
  get(id){const r=byId.get(id);return r?clone(r):null;},
  search({query='',sourceId,kind,usage,limit=50,offset=0}={}){
   assert(typeof query==='string'&&Number.isSafeInteger(limit)&&limit>=1&&limit<=200&&Number.isSafeInteger(offset)&&offset>=0,'functionalReferenceQueryInvalid');
   const q=query.trim().toLowerCase();
   const matches=searchable.filter(({r,key})=>(!sourceId||r.sourceId===sourceId)&&(!kind||r.kind===kind)&&(usage?r.usage===usage:r.usage!=='auxiliaryPending')&&(!q||key.includes(q)))
    .map(({r})=>r).sort((a,b)=>cmp(a.title.toLowerCase(),b.title.toLowerCase())||cmp(a.id,b.id));
   return {total:matches.length,results:matches.slice(offset,offset+limit).map(({id,title,sourceId,kind,usage,provenance})=>({id,title,sourceId,kind,usage,provenance:clone(provenance)}))};
  }
 };
}
module.exports={referenceUsage,buildReferencePacks,validateReferencePacks,createReferenceIndex,safeAuxiliaryCategory,auxiliaryRole};
