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
// Exact schema URI observed in the pinned Brew snapshot. This is a
// tooling declaration only: never fetch the URL, execute or validate against it.
const brewSchemaUris=new Set([
 'https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json',
 'https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew/homebrew.json'
]);
// Root npm manifests belong to the pinned repository's tooling, not
// to a publication. Match only inspected paths, fields and value shapes.
// Never install dependencies, run scripts or infer ownership from metadata.
const npmManifestFields=new Map([
 ['name',v=>v==='homebrew'],['version',v=>exactText(v)&&/^\d+\.\d+\.\d+$/.test(v)],
 ['description',text],['type',v=>v==='module'],['private',v=>v===true],
 ['scripts',v=>nonemptyMap(v,text)],['repository',v=>rec(v)&&v.type==='git'&&text(v.url)],
 ['author',text],['license',text],['bugs',v=>rec(v)&&text(v.url)],['homepage',text],
 ['devDependencies',v=>nonemptyMap(v,text)]
]);
const npmLockFields=new Map([
 ['name',npmManifestFields.get('name')],['version',npmManifestFields.get('version')],
 ['lockfileVersion',v=>v===2],['requires',v=>v===true],
 ['packages',v=>rec(v)&&rec(v[''])&&v[''].name==='homebrew'&&npmManifestFields.get('version')(v[''].version)&&Object.values(v).every(rec)],
 ['dependencies',v=>nonemptyMap(v,rec)]
]);
const npmFields=new Map([['package.json',npmManifestFields],['package-lock.json',npmLockFields]]);
function isBrewNpmCandidate(r){
 return r.origin==='homebrew'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.attribution==='unattributed'&&r.disposition==='sharedSupportPending'&&r.lane==='supportValue'&&r.rootArray===false&&r.index===null&&npmFields.get(r.path)?.has(r.kind);
}
function classifyBrewNpm(r,value){
 return npmFields.get(r.path).get(r.kind)(value)?'homebrewNpmToolingSupport':null;
}
// Pinned schema-template/homebrew.json defines _test as validation-only
// references and permitted image sources, not runtime dependencies.
function isBrewTestCandidate(r){
 return r.origin==='homebrew'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.attribution==='unattributed'&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&r.kind==='_test'&&isBrewContentPath(r.path);
}
function classifyBrewTest(value){
 return rec(value)&&Object.keys(value).length>0&&Object.entries(value).every(([k,v])=>k==='references'?stringList(v)&&new Set(v).size===v.length:k==='additionalImageSources'&&stringList(v))?'homebrewTestMetadataSupport':null;
}
function isBrewSchemaCandidate(r){
 return r.origin==='homebrew'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.attribution==='unattributed'&&r.disposition==='sharedSupportPending'&&r.lane==='supportValue'&&r.rootArray===false&&r.index===null&&r.kind==='$schema'&&isBrewContentPath(r.path);
}
function isBrewSupportCandidate(r){
 return r.origin==='homebrew'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.attribution==='unattributed'&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&
  (generatedPaths.has(r.path)||r.kind==='_meta'&&isBrewContentPath(r.path));
}
// Validate the exact observed support role, never the correctness of its
// ownership, aliases, dependency targets or editorial declarations.
const mainResidualCollections=new Map([
 ['data/changelog.json','$root'],
 ['data/life.json','lifeTrinket'],
 ['data/monsterfeatures.json','monsterfeatures'],
 ['data/generated/bookref-dmscreen-index.json','data']
]);
function isMainResidualCollection(r){
 return r.origin==='main'&&r.sourceId===JSON.stringify(['main',null])&&r.attribution==='unattributed'&&r.disposition==='sourcePending'&&r.lane==='otherCollection'&&r.rootArray===true&&Number.isSafeInteger(r.index)&&r.index>=0&&mainResidualCollections.get(r.path)===r.kind;
}
function classifyMainResidualCollection(r,v){
 if(r.path==='data/life.json')return text(v)?'lifeTrinketSupport':null;
 if(!rec(v))return null;
 if(r.path==='data/changelog.json')return text(v.ver)&&text(v.date)&&typeof v.txt==='string'&&Object.entries(v).every(([k,x])=>['ver','date','txt','title','titleAlt'].includes(k)&&typeof x==='string')?'changelogTechnicalSupport':null;
 if(r.path==='data/monsterfeatures.json')return text(v.name)&&typeof v.example==='string'&&typeof v.effect==='string'&&Object.entries(v).every(([k,x])=>k==='hasNumberParam'?typeof x==='boolean':['name','example','effect','dpr','attackBonus','ac','hp'].includes(k)&&typeof x==='string')?'creatureFeatureParameterSupport':null;
 if(r.path==='data/generated/bookref-dmscreen-index.json')return Object.keys(v).length===5&&typeof v.h==='string'&&['id','b','s','p'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)?'dmScreenIndexSupport':null;
 return null;
}
const mainFileIndexes=new Map([
 ['data/bestiary/index.json','bestiary-'],
 ['data/bestiary/fluff-index.json','fluff-bestiary-'],
 ['data/class/index.json','class-'],
 ['data/class/fluff-index.json','fluff-class-'],
 ['data/spells/index.json','spells-'],
 ['data/spells/fluff-index.json','fluff-spells-']
]);
const mainLookupPaths=new Set(['data/generated/gendata-subclass-lookup.json','data/generated/gendata-spell-source-lookup.json']);
const accessKinds=new Set(['class','classVariant','subclass','feat','reward','background','optionalfeature','race']);
// Only file metadata shapes inspected in the pinned Main snapshot.
// Declaration strings are opaque: class dependencies can be filenames' stems,
// not source codes. No target resolution, source assignment or copy execution.
const mainAdditionalMetadataKinds=new Map([
 ['data/fluff-races.json',['raceFluff']],
 ['data/fluff-backgrounds.json',['backgroundFluff']],
 ['data/fluff-items.json',['itemFluff']],
 ['data/fluff-feats.json',['featFluff']],
 ['data/fluff-objects.json',['objectFluff']],
 ['data/fluff-recipes.json',['recipeFluff']],
 ['data/items-base.json',['itemType']],
 ['data/items.json',['item']],
 ['data/races.json',['race','subrace']],
 ['data/backgrounds.json',['background']],
 ['data/deities.json',['deity']],
 ['data/foundry-races.json',['raceFeature']],
 ['data/bestiary/legendarygroups.json',['legendaryGroup']],
 ['data/bestiary/template.json',['monsterTemplate']],
 ['data/decks.json',['deck']]
]);
function mainMetadataKinds(path){
 if(/^data\/bestiary\/bestiary-[a-z0-9-]+\.json$/.test(path))return new Set(['monster']);
 if(/^data\/class\/class-[a-z0-9-]+\.json$/.test(path))return new Set(['class','subclass','classFeature','subclassFeature']);
 if(/^data\/bestiary\/fluff-bestiary-[a-z0-9-]+\.json$/.test(path))return new Set(['monsterFluff']);
 if(/^data\/class\/fluff-class-[a-z0-9-]+\.json$/.test(path))return new Set(['subclassFluff']);
 if(path==='data/magicvariants.json')return new Set(['magicvariant']);
 if(mainAdditionalMetadataKinds.has(path))return new Set(mainAdditionalMetadataKinds.get(path));
 return null;
}
function classifyMainFileMetadata(r,v){
 const kinds=mainMetadataKinds(r.path);
 if(!kinds||!rec(v)||!Object.keys(v).length)return null;
 const kindMap=(m,check)=>nonemptyMap(m,(x,k)=>kinds.has(k)&&check(x));
 return Object.entries(v).every(([k,x])=>{
  if(k==='dependencies')return kindMap(x,stringList);
  if(k==='internalCopies')return stringList(x)&&x.every(kind=>kinds.has(kind));
  if(k==='otherSources')return kindMap(x,m=>nonemptyMap(m,exactText));
  return false;
 })?'mainFileMetadataSupport':null;
}
function isMainResidualSupport(r){
 if(r.origin!=='main'||r.sourceId!==JSON.stringify(['main',null])||r.attribution!=='unattributed'||r.disposition!=='sharedSupportPending'||r.rootArray!==false||r.index!==null)return false;
 return r.lane==='supportValue'&&(mainFileIndexes.has(r.path)||mainLookupPaths.has(r.path))||r.lane==='supportMetadata'&&r.kind==='_meta'&&(r.path==='data/generated/bookref-dmscreen-index.json'||mainMetadataKinds(r.path)!==null);
}
const nonemptyMap=(v,check)=>rec(v)&&Object.keys(v).length>0&&Object.entries(v).every(([k,x])=>exactText(k)&&check(x,k));
function classifyMainResidualSupport(r,v,snapshot){
 if(r.lane==='supportMetadata'&&r.kind==='_meta'&&mainMetadataKinds(r.path))return classifyMainFileMetadata(r,v);
 if(mainFileIndexes.has(r.path)){
  const prefix=mainFileIndexes.get(r.path),dir=r.path.slice(0,r.path.lastIndexOf('/')+1);
  return exactText(r.kind)&&exactText(v)&&relativePath(v)&&!v.includes('/')&&v.startsWith(prefix)&&v.endsWith('.json')&&v.length>prefix.length+5&&snapshot?.files.has(dir+v)?'mainFileIndexSupport':null;
 }
 if(r.path==='data/generated/gendata-subclass-lookup.json'){
  // source -> class -> subclass source -> subclass -> display metadata.
  // The source key and display name are evidence, not canonical identifiers.
  return exactText(r.kind)&&nonemptyMap(v,classes=>nonemptyMap(classes,subclasses=>nonemptyMap(subclasses,leaf=>rec(leaf)&&exactText(leaf.name)&&Object.entries(leaf).every(([k,x])=>k==='name'||k==='isReprinted'&&typeof x==='boolean'))))?'mainSubclassLookupSupport':null;
 }
 if(r.path==='data/generated/gendata-spell-source-lookup.json'){
  // Only the observed outer index contract is classified. Do not interpret
  // nested access conditions or grant a spell to any class or origin.
  return exactText(r.kind)&&nonemptyMap(v,spell=>nonemptyMap(spell,(bySource,kind)=>accessKinds.has(kind)&&nonemptyMap(bySource,entries=>rec(entries))))?'mainSpellAccessLookupSupport':null;
 }
 if(r.path==='data/generated/bookref-dmscreen-index.json'){
  return rec(v)&&Object.keys(v).length===3&&['name','id','section'].every(k=>nonemptyMap(v[k],(label,key)=>text(label)&&Number.isSafeInteger(Number(key))&&Number(key)>0&&String(Number(key))===key))?'dmScreenMetadataSupport':null;
 }
 return null;
}
function classifyNeutralSupport(r,value,snapshot){
 if(isBrewNpmCandidate(r))return classifyBrewNpm(r,value);
 if(isBrewTestCandidate(r))return classifyBrewTest(value);
 if(isBrewSchemaCandidate(r))return brewSchemaUris.has(value)?'homebrewSchemaDeclarationSupport':null;
 if(isMainResidualSupport(r))return classifyMainResidualSupport(r,value,snapshot);
 if(isMainResidualCollection(r))return classifyMainResidualCollection(r,value);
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
   // Pinned index has one nonempty display name with outer whitespace.
   // Preserve its exact raw string and hash; do not trim or infer identity.
   return exactText(r.kind)&&relativePath(r.kind)&&!r.kind.includes('/')&&r.kind.endsWith('.json')&&rec(value)&&Array.isArray(value.n)&&value.n.length>0&&value.n.every(text)&&stringList(value.a)&&[0,1].includes(value.e)&&Object.entries(value).every(([k,v])=>['n','a','e'].includes(k)||k==='s'&&exactText(v)||k==='p'&&Number.isSafeInteger(v)&&v>=0)?'homebrewMetadataIndexSupport':null;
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
  if(!mainCategory&&!isBrewSupportCandidate(r)&&!isBrewSchemaCandidate(r)&&!isBrewNpmCandidate(r)&&!isBrewTestCandidate(r)&&!isMainResidualCollection(r)&&!isMainResidualSupport(r))continue;
  const key=coord(r),snapshot=snapshots[r.origin],fileKey=JSON.stringify([r.origin,r.path]);
  assert(pending.has(key)&&snapshot&&snapshot.commit===plan.commits[r.origin]&&snapshot.files.get(r.path)===r.blob,'functionalNeutralSupportSnapshotMismatch');
  if(lastPath!==fileKey){json=snapshot.readJson(r.path);lastPath=fileKey;}
  const root=r.kind==='$root'&&!rec(json)?json:json?.[r.kind];
  const value=r.rootArray?root?.[r.index]:root;
  assert(value!==undefined&&digest(value)===r.valueFingerprint,'functionalNeutralSupportInputMismatch');
  const category=mainCategory??classifyNeutralSupport(r,value,snapshot);
  if(!category)continue;
  assert(r.origin==='homebrew'||rec(value)||['lifeTrinketSupport','mainFileIndexSupport'].includes(category)&&text(value),'functionalNeutralSupportInputMismatch');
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
