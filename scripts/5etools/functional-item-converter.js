'use strict';
// Expanded Main equipment and magic items. Historical pilots remain unchanged.
const {identity,normalizeIdentity}=require('./resolver');
const {safeModifierDiagnostic}=require('./functional-mod-diagnostics');
const {createFunctionalResolver,retainStructuralEvidence}=require('./functional-resolver');
const {readMainPublications,projectMainSource}=require('./functional-main-source');
const eq=require('./equipment-converter'),magic=require('./magic-item-converter');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const clone=v=>JSON.parse(JSON.stringify(v));
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const fail=code=>{throw Object.assign(Error(code),{code});};
const rarities=new Set(['common','uncommon','rare','very rare','legendary','artifact','varies','unknown','unknown (magic)']);
const mundane=e=>e.rarity==='none'||e.mundane===true&&e.rarity===undefined;
// Pinned Renderer.item.isMundane treats exact "unknown" as mundane,
// distinct from "unknown (magic)". Start with typed base records only:
// already emitted concrete items and variant identities need separate review.
const unknownMundaneBase=(r,e)=>r.kind==='baseitem'&&e.rarity==='unknown'&&
 e.wondrous!==true&&e.magic!==true&&e.mundane!==false&&e.reqAttune===undefined&&
 (e.weapon===true&&e.armor!==true&&['M','R'].includes(e.type?.split?.('|')[0])||
  e.armor===true&&e.weapon!==true&&['LA','MA','HA','S'].includes(e.type?.split?.('|')[0]));
const magical=e=>rarities.has(norm(e.rarity))||e.wondrous===true&&e.rarity!=='none';
const knownEra=e=>e==='2014'||e==='2024';
const edition=e=>e==='2014'?'classic':e==='2024'?'one':undefined;
const collectionSpecs=[['data/items-base.json','baseitem'],['data/items.json','item'],['data/magicvariants.json','magicvariant']];
const selectedKey=(path,kind,index)=>JSON.stringify([path,kind,index]);
// Existing review packs use a magicItem ID for exact rarity "unknown".
// Record a typed migration proposal without rewriting the physical ID,
// changing the pack membership or treating the proposal as an import.
function reconcileUnknownRarity(item,r,defs,commit){
 const raw=item.payload.mechanics?.upstreamItem;
 if(item.kind!=='magicItem'||raw?.rarity!=='unknown')return null;
 const review={schemaVersion:'dnd-item-kind-reconciliation.v1',basis:'upstreamMundanePredicate',rarity:'unknown',
  from:{id:item.id,kind:item.kind,canonicalKey:item.identity.canonicalKey},
  activation:'review-required',migrationAuthorized:false};
 const conflicts=['wondrous','magic'].filter(k=>raw[k]===true);
 if(raw.mundane===false)conflicts.push('mundane');
 if(raw.reqAttune!==undefined&&raw.reqAttune!==false)conflicts.push('reqAttune');
 if(conflicts.length)return {...review,status:'conflictingEvidence',conflicts};
 try{
  const candidate=eq.convertItem(r,{entity:raw,lineage:item.provenance.lineage},item.source,defs,commit,{functional:true});
  // The authoritative raw item already exists in the original payload.
  // Keep only the additional typed projection; no second emitted item.
  const {upstreamItem,...mechanics}=candidate.payload.mechanics;
  const payload={...candidate.payload,mechanics};
  return {...review,status:'proposal',target:{id:candidate.id,kind:candidate.kind,canonicalKey:candidate.identity.canonicalKey,
   payload,reviewCodes:candidate.metadata.reviewCodes}};
 }catch(err){
  return {...review,status:'projectionBlocked',code:err.code||'equipmentProjectionPending'};
 }
}
function buildFunctionalItems(snapshot,selection){
 if(!Array.isArray(selection))fail('functionalItemSelectionInvalid');
 const chosen=new Set(),sourceByCoordinate=new Map();
 for(const r of selection){
  if(!['baseitem','item','magicvariant'].includes(r.kind)||typeof r.sourceId!=='string'||!Number.isSafeInteger(r.index)||r.index<0)fail('functionalItemSelectionInvalid');
  const key=selectedKey(r.path,r.kind,r.index),source=JSON.parse(r.sourceId);
  if(chosen.has(key)||source[0]!=='main'||typeof source[1]!=='string'||!source[1])fail('functionalItemSelectionInvalid');
  chosen.add(key);sourceByCoordinate.set(key,source[1]);
 }
 const results={equipment:{commit:snapshot.commit,packs:[],counts:Object.create(null),diagnostics:[],activation:'review-required'},
  magic:{commit:snapshot.commit,packs:[],counts:Object.create(null),diagnostics:[],activation:'review-required'}};
 if(!chosen.size)return results;
 const base=snapshot.readJson('data/items-base.json'),items=snapshot.readJson('data/items.json'),variants=snapshot.readJson('data/magicvariants.json');
 const collections=[base.baseitem,items.item,variants.magicvariant];
 if(collections.some(x=>!Array.isArray(x)))fail('functionalItemIndexInvalid');
 const defs={properties:eq.definitionIndex(base.itemProperty,'abbreviation'),masteries:eq.definitionIndex(base.itemMastery,'name'),types:eq.definitionIndex(base.itemType,'abbreviation'),ammunition:eq.definitionIndex([...base.baseitem,...items.item],'name')};
 const publications=readMainPublications(snapshot),records=[],selected=[],invalid=[],seen=new Set();
 for(const [j,[path,kind]] of collectionSpecs.entries()){
  for(const [index,raw] of collections[j].entries()){
   const coordinate=selectedKey(path,kind,index),wanted=chosen.has(coordinate),e=normalizeIdentity(kind,raw);
   if(wanted){
    seen.add(coordinate);
    if(!rec(e)||e.source!==sourceByCoordinate.get(coordinate))fail('functionalItemSelectionSourceMismatch');
   }
   try{
    const key=identity(kind,e),r={id:JSON.stringify(['main',key]),key,kind,origin:'main',path,index,blob:snapshot.files.get(path),entity:e};
    records.push(r);if(wanted)selected.push(r);
   }catch(err){if(wanted)invalid.push({kind,path,index,entity:e,reason:err.code||'invalidIdentity'});}
  }
 }
 // Only the functional converter supplies the qualified base-record evidence.
 defs.armorBaseRecords=records;
 const resolver=createFunctionalResolver(snapshot,records),bases=records.filter(r=>r.kind==='baseitem'),resolvedBases=[];
 const sourceFor=(e,mode)=>projectMainSource(e.source,publications,e,(mode==='magic'?magic.pilot:eq.pilot)[e.source]);
 const mergeReview=(item,projection,extra=[])=>{
  item.metadata.sourceEditionEvidence=projection.editionEvidence;
  item.metadata.sourceClassificationEvidence=projection.classificationEvidence;
  item.metadata.reviewCodes=[...new Set([...item.metadata.reviewCodes,...projection.notes,...extra])].sort(cmp);
  return item;
 };
 const groups={equipment:new Map(),magic:new Map()},candidates=[];
 const summary=(mode,code)=>results[mode].counts[code]??=( {inputs:0,convertedRows:0,partialRows:0,blockedRows:0,outputs:0,variantCandidates:0,variantBlocked:0,blockCodes:Object.create(null)} );
 const diagnostic=(mode,r,reason,baseRecord,err)=>{
  const modifierDiagnostic=safeModifierDiagnostic(err?.modifierDiagnostic);
  const c=summary(mode,r.entity.source);bump(c.blockCodes,reason);
  results[mode].diagnostics.push({source:r.entity.source,kind:r.kind,path:r.path,index:r.index,code:reason,...(modifierDiagnostic?{modifierDiagnostic}:{}),...(baseRecord?{base:{path:baseRecord.path,index:baseRecord.index,blob:baseRecord.blob}}:{})});
 };
 const modeOf=r=>r.kind==='magicvariant'?'magic':magical(r.entity)&&!unknownMundaneBase(r,r.entity)?'magic':'equipment';
 for(const r of bases){
  try{resolvedBases.push({r,resolved:resolver.resolve(r)});}
  catch(err){resolvedBases.push({r,error:err.code||'baseResolutionPending',modifierDiagnostic:safeModifierDiagnostic(err.modifierDiagnostic)});}
 }
 for(const r of invalid){const mode=modeOf(r),c=summary(mode,r.entity.source);c.inputs++;c.blockedRows++;diagnostic(mode,r,r.reason);}
 for(const r of selected){
  let mode=modeOf(r),projected,entry={r,mode,items:[],blocked:false};
  try{
   const resolved=resolver.resolve(r),e=resolved.entity;
   if(e.source!==r.entity.source)fail('itemSourceMismatch');
   if(r.kind!=='magicvariant'){
    const unknownBase=unknownMundaneBase(r,e);
    if(mundane(e)&&magical(e))fail('itemClassificationConflict');
    if(mundane(e)||unknownBase)mode='equipment';
    else if(magical(e)&&r.kind==='item')mode='magic';
    else fail('itemClassificationPending');
    entry.mode=mode;
    projected=sourceFor(e,mode);
    const item=mode==='equipment'?eq.convertItem(r,resolved,projected.source,defs,snapshot.commit,{functional:true}):magic.convert(r,e,projected.source,defs,snapshot.commit,{lineage:resolved.lineage});
    retainStructuralEvidence(item,resolved);
    if(unknownBase)item.metadata.itemClassificationEvidence={field:'rarity',value:'unknown',basis:'upstreamMundanePredicateAndTypedBaseItem',activation:'review-required'};
    entry.items.push(mergeReview(item,projected,unknownBase?['unknownBaseRarityPending']:[]));
    if(resolved.versions?.length){entry.blocked=true;diagnostic(mode,r,'nestedVersionExpansionPending');}
   }else{
    const barding=magic.isBardingTemplate(e);
    mode=barding?'equipment':'magic';entry.mode=mode;
    projected=sourceFor(e,mode);
    if(e.inherits?.source!==e.source)fail('variantSourceMismatch');
    if(!Array.isArray(e.requires)||!e.requires.length)fail('unsupportedVariantSelector');
    e.requires.forEach(magic.validateSelector);
    if(e.excludes!==undefined)magic.validateSelector(e.excludes);
    // Use explicit edition evidence only. No date-based fallback and no
    // cross-era expansion. Unknown/conflicting pairs remain review gaps.
    const templateEra=projected.source.rulesEra,t={...e};
    if(knownEra(templateEra))t.edition=edition(templateEra);
    let matched=0;
    for(const baseEntry of resolvedBases){
     const br=baseEntry.r,b=baseEntry.resolved?.entity??br.entity;
     const baseProjection=sourceFor(b,'equipment'),baseEra=baseProjection.source.rulesEra;
     // Test selectors without conflating unknown era with a false match.
     const selectorBase={...b};delete selectorBase.edition;
     const selectorTemplate={...t};delete selectorTemplate.edition;
     if(!magic.matches(selectorBase,selectorTemplate))continue;
     if(knownEra(templateEra)&&knownEra(baseEra)&&templateEra!==baseEra)continue;
     matched++;
     const c=summary(mode,r.entity.source);c.variantCandidates++;
     try{
      if(baseEntry.error)throw Object.assign(Error(baseEntry.error),{code:baseEntry.error,modifierDiagnostic:baseEntry.modifierDiagnostic});
      if(!knownEra(templateEra)||!knownEra(baseEra))fail('variantEditionPending');
      const unknownBase=unknownMundaneBase(br,b);
      if(!mundane(b)&&!unknownBase)fail('variantBaseClassificationPending');
      const pendingExpressions=[];
      const expanded=magic.expand(b,t,{functional:true,functionalUnknownBase:unknownBase,pendingExpressions});
      if(expanded.source!==e.source)fail('variantSourceMismatch');
      const item=barding?eq.convertItem(r,{entity:expanded,lineage:resolved.lineage},projected.source,defs,snapshot.commit,{functionalBarding:true}):
        magic.convert(r,expanded,projected.source,defs,snapshot.commit,{template:e,base:b,baseIndex:br.index,baseBlob:br.blob,lineage:resolved.lineage});
      if(barding){
       item.metadata.variantTemplateKey=r.key;
       item.metadata.variantBase={name:b.name,source:b.source};
       item.payload.mechanics.variantTemplate=clone(e);
       item.payload.mechanics.baseItem=clone(b);
      }
      // Preserve exact base provenance and both copy lineages. The existing
      // stable ID remains template identity + base identity.
      item.metadata.variantBase={...item.metadata.variantBase,path:br.path,blob:br.blob,index:br.index,lineage:baseEntry.resolved.lineage};
      if(unknownBase)item.metadata.variantBase.classificationEvidence={field:'rarity',value:'unknown',basis:'upstreamMundanePredicateAndTypedBaseItem',activation:'review-required'};
      retainStructuralEvidence(item,resolved);
      if(baseEntry.resolved.versions?.length){
       item.metadata.variantBase.versionContainer=baseEntry.resolved.versions;
       entry.blocked=true;diagnostic(mode,r,'variantBaseVersionsPending',br);
      }
      const transforms=['valueExpression','weightExpression','resist','immune','vulnerable','conditionImmune'].filter(k=>Object.hasOwn(e.inherits,k));
      if(transforms.length)item.metadata.variantTransformEvidence={fields:transforms,policy:barding?'explicitMountArmorArithmetic':'literalArithmeticAndFlatDamageTypeMerge',activation:'review-required',
        ...(pendingExpressions.length?{pendingExpressions}:{})};
      entry.items.push(mergeReview(item,projected,['variantBaseDependencyPending',...(unknownBase?['unknownBaseRarityPending']:[]),...(transforms.length?['variantTransformSemanticsPending']:[]),...(pendingExpressions.length?['variantBaseValueMissingPending']:[])]));
     }catch(err){entry.blocked=true;c.variantBlocked++;diagnostic(mode,r,err.code||'variantConversionError',br,err);}
    }
    if(resolved.versions?.length){entry.blocked=true;diagnostic(mode,r,'nestedVersionExpansionPending');}
    if(!matched)fail('variantNoMatchingBase');
   }
  }catch(err){entry.blocked=true;diagnostic(entry.mode,r,err.code||'conversionError',undefined,err);}
  candidates.push(entry);
 }
 // Retain explicit disposition for selected rows outside supported root files.
 // They stay pending in the consolidated ledger, rather than invented outputs.
 const frequencies=new Map(),targetFrequencies=new Map(),reconciliations=[];
 for(const e of candidates)for(const i of e.items)frequencies.set(i.id,(frequencies.get(i.id)||0)+1);
 for(const e of candidates)for(const item of e.items){
  if(frequencies.get(item.id)!==1)continue;
  const review=reconcileUnknownRarity(item,e.r,defs,snapshot.commit);
  if(!review)continue;
  reconciliations.push({entry:e,item,review});
  if(review.target)targetFrequencies.set(review.target.id,(targetFrequencies.get(review.target.id)||0)+1);
 }
 const marked=new Set();
 for(const {entry,item,review} of reconciliations){
  if(review.target&&(frequencies.has(review.target.id)||targetFrequencies.get(review.target.id)!==1)){
   review.status='collisionReviewRequired';
   review.collision={existingOutput:frequencies.has(review.target.id),competingProposals:targetFrequencies.get(review.target.id)};
  }
  item.metadata.classificationReconciliation=review;
  const code=review.status==='collisionReviewRequired'?'itemKindCollisionReviewPending':
   review.status==='conflictingEvidence'?'itemKindEvidenceConflictPending':
   review.status==='projectionBlocked'?'itemKindProjectionPending':'itemKindMigrationPending';
  item.metadata.reviewCodes=[...new Set([...item.metadata.reviewCodes,code])].sort(cmp);
  // Keep one diagnostic per selected occurrence and reason (not per variant).
  const key=JSON.stringify([entry.r.path,entry.r.kind,entry.r.index,code]);
  if(!marked.has(key)){marked.add(key);diagnostic(entry.mode,entry.r,code);}
  entry.blocked=true;
 }
 for(const e of candidates){
  const c=summary(e.mode,e.r.entity.source);c.inputs++;
  const unique=[];
  for(const item of e.items){
   if(frequencies.get(item.id)!==1){e.blocked=true;diagnostic(e.mode,e.r,'duplicatePhysicalId');if(e.r.kind==='magicvariant')c.variantBlocked++;continue;}
   unique.push(item);
  }
  if(unique.length){c[e.blocked?'partialRows':'convertedRows']++;c.outputs+=unique.length;}
  else c.blockedRows++;
  if(unique.length){
   const group=groups[e.mode].get(e.r.entity.source)||[];group.push(...unique);groups[e.mode].set(e.r.entity.source,group);
  }
 }
 for(const mode of ['equipment','magic']){
  for(const [code,items] of [...groups[mode]].sort(([a],[b])=>cmp(a,b))){
   const source=projectMainSource(code,publications,null,(mode==='magic'?magic.pilot:eq.pilot)[code]).source;
   results[mode].packs.push({templateVersion:'dnd-combat-import.v3',contractRevision:'canonical-v3.1',id:'upstream:main:'+code+':'+(mode==='magic'?'magicItems':'equipment'),source,metadata:{stage:mode==='magic'?'a5.4':'a5.3',activation:'review-required',conversionScope:'functionalSelectedSources'},items:items.sort((a,b)=>cmp(a.id,b.id))});
  }
  for(const c of Object.values(results[mode].counts))if(c.inputs!==c.convertedRows+c.partialRows+c.blockedRows)fail('functionalItemAccountingMismatch');
 }
 return results;
}
module.exports={buildFunctionalItems};
