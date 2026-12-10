'use strict';
// A custom itemType is a reference definition, not a weapon/armor classifier.
// A direct explicitly mundane record or a tightly bound ordinary item with
// literal unknown rarity may consume the name as review-only category text.
// No property/effect/grant interpretation or variant-base expansion.
const {digest}=require('./integrated-review');
const {referenceUsage}=require('./functional-reference-pack');
const {identity}=require('./resolver');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const norm=v=>nonempty(v)?v.trim().toLowerCase():'';
const typeKey=(abbreviation,source)=>JSON.stringify([norm(abbreviation),norm(source)]);
function explicitUid(e){
 if(typeof e?.type!=='string')return null;
 const p=e.type.split('|');
 return p.length===2&&p.every(nonempty)?p.map(v=>v.trim()):null;
}
function generic(e){
 return require('./equipment-converter').classify(e)==='equipment'&&e.weapon!==true&&e.armor!==true&&
  e.wondrous!==true&&e.magic!==true&&e.reqAttune!==true&&!(typeof e.reqAttune==='string'&&e.reqAttune.trim())&&
  !['_copy','_versions','_templates','_mod','currencyConversion'].some(k=>Object.hasOwn(e,k));
}
function mundaneGeneric(e){
 return (e.rarity==='none'||e.mundane===true&&e.rarity===undefined)&&generic(e);
}
// The pinned renderer treats literal unknown as mundane for display. Require
// a qualified, same-file/source type witness and retain the unknown rarity.
// This exception never establishes a baseitem or infers weapon/armor semantics.
function unknownGeneric(e,row){
 return e?.rarity==='unknown'&&e.mundane!==false&&generic(e)&&!!explicitUid(e)&&
  row?.origin==='homebrew'&&row.kind==='item'&&row.rootArray===true&&row.attribution==='explicitRecord'&&row.disposition==='included'&&
  row.sourceId===JSON.stringify(['homebrew',e.source])&&(e.reqAttune===undefined||e.reqAttune===false)&&
  !['baseItem','ac','weaponCategory','dmg1','dmg2','dmgType','property','mastery','range','poison','poisonTypes'].some(k=>Object.hasOwn(e,k));
}
function shape(e){return e&&nonempty(e.abbreviation)&&nonempty(e.source)&&nonempty(e.name)&&!['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k));}
function bindingMatches(r,era){
 const b=r?.homebrewReview;
 return r?.origin==='homebrew'&&r.kind==='itemType'&&r.disposition==='included'&&r.rootArray===true&&
  b?.path===r.path&&b.blob===r.blob&&b.rulesEra===era&&referenceUsage(r)==='definitionSupport';
}
function scopeMatches(consumer,provider,edges,ready){
 if(!ready)return false;
 if(consumer.path===provider.path)return true;
 return Array.isArray(edges)&&edges.some(e=>e.field==='dependencies'&&e.kind==='itemType'&&e.origin==='homebrew'&&e.status==='homebrewSelectedScope'&&e.targetPath===provider.path&&e.source===JSON.parse(provider.sourceId)[1]);
}
// Pinned renderer _addType explicitly creates a legacy PHB alias. Do not
// reproduce its load-order behavior: only a unique physical abbreviation
// across the entire input plan may qualify, with same-file/source binding.
function legacyAbbreviation(e){
 return typeof e?.type==='string'&&e.type.trim()===e.type&&e.type.length>0&&!e.type.includes('|')?e.type:null;
}
function indexLegacyTypeDefinitions(rows,snapshots){
 const index=new Map();let lastKey,lastDoc;
 for(const r of rows.values()){
  if(r.kind!=='itemType'||r.rootArray!==true)continue;
  const snapshot=snapshots[r.origin],k=JSON.stringify([r.origin,r.path]);
  if(!snapshot||snapshot.files.get(r.path)!==r.blob)throw Error('functionalLegacyItemTypeSnapshotMismatch');
  if(k!==lastKey){lastKey=k;lastDoc=snapshot.readJson(r.path);}
  const v=lastDoc?.itemType?.[r.index];
  if(v===undefined||digest(v)!==r.valueFingerprint)throw Error('functionalLegacyItemTypeSnapshotMismatch');
  if(!nonempty(v?.abbreviation))continue;
  const key=norm(v.abbreviation),list=index.get(key)||[];list.push({row:r,value:v});index.set(key,list);
 }
 return index;
}
function legacyMatches(index,raw,row,target){
 const abbreviation=legacyAbbreviation(raw),matches=index?.get(norm(abbreviation))??[];
 return !!abbreviation&&matches.length===1&&coord(matches[0].row)===coord(target)&&
  matches[0].value.abbreviation===abbreviation&&matches[0].value.source===raw.source&&row.path===target.path&&row.sourceId===target.sourceId;
}
function createCustomItemTypeReview(records,rows,scope,snapshots){
 const candidates=new Map();
 for(const r of records)if(r.kind==='itemType'&&nonempty(r.entity?.abbreviation)&&nonempty(r.entity?.source)){
  const k=typeKey(r.entity.abbreviation,r.entity.source),list=candidates.get(k)||[];list.push(r);candidates.set(k,list);
 }
 let legacyIndex;
 return (raw,row,copyEvidence,era)=>{
  const e=raw.entity,explicit=explicitUid(e),legacy=!explicit&&era==='2014'&&legacyAbbreviation(e);
  if(!explicit&&!legacy)return {reason:'homebrewItemTypeCustomUnqualifiedUid'};
  const uid=explicit??[legacy,e.source];
  if(!row?.homebrewReview||copyEvidence||!['item','baseitem'].includes(raw.kind)||row.kind!==raw.kind||digest(e)!==row.valueFingerprint)return {reason:'homebrewItemTypeCustomNonDirect'};
  const unknown=unknownGeneric(e,row);
  if(!mundaneGeneric(e)&&!unknown)return {reason:'homebrewItemTypeCustomNonGeneric'};
  if(legacy){
   if(!snapshots)return {reason:'homebrewItemTypeCustomUnqualifiedUid'};
   legacyIndex??=indexLegacyTypeDefinitions(rows,snapshots);
   const matches=legacyIndex.get(norm(legacy))??[];
   if(matches.length!==1)return {reason:'homebrewItemTypeCustomUnqualifiedUid'};
   const d=matches[0].row;
   if(!legacyMatches(legacyIndex,e,row,d))return {reason:'homebrewItemTypeCustomUnqualifiedUid'};
  }
  const matches=candidates.get(typeKey(...uid))||[];
  if(!matches.length)return {reason:'homebrewItemTypeCustomUnobserved'};
  if(matches.length!==1)return {reason:'homebrewItemTypeCustomAmbiguous'};
  const target=matches[0],d=rows.get(coord(target)),value=target.entity;
  if(target.origin!=='homebrew')return {reason:'homebrewItemTypeCustomMainDefinitionPending'};
  if(!shape(value)||value.abbreviation!==uid[0]||value.source!==uid[1])return {reason:'homebrewItemTypeCustomShapePending'};
  if(!bindingMatches(d,era)||d.blob!==target.blob||d.sourceId!==JSON.stringify(['homebrew',value.source])||digest(value)!==d.valueFingerprint||target.key!==identity('itemType',value))return {reason:'homebrewItemTypeCustomBindingPending'};
  if(legacy&&!legacyMatches(legacyIndex,e,row,d))return {reason:'homebrewItemTypeCustomUnqualifiedUid'};
  if(unknown&&(row.path!==d.path||row.sourceId!==d.sourceId||d.blob!==row.blob))return {reason:'homebrewItemTypeCustomUnknownScopePending'};
  const node=scope.nodes.get(row.path);
  if(!scopeMatches(row,d,node?.edges,node?.status==='scopeReady'))return {reason:'homebrewItemTypeCustomScopePending'};
  const evidence={status:'customDefinitionCategoryReview',uid:e.type,definition:{coordinate:coord(d),sourceId:d.sourceId,blob:d.blob,inputFingerprint:d.valueFingerprint,entityKey:target.key,value:JSON.parse(JSON.stringify(value))},inputFingerprint:row.valueFingerprint,classification:'genericEquipmentOnly',activation:'review-required',runtimeEligible:false,...(legacy?{uidBasis:'uniqueSameFileLegacyAbbreviation'}:{}),...(unknown?{rarityBasis:'literalUnknownWithBoundCustomType'}:{})};
  return {evidence,key:legacy?typeKey(uid[0],'PHB'):typeKey(...uid),value};
 };
}
function verifyCustomItemTypeOutput(row,item,rows,referenceOutputs,legacyIndex){
 const evidence=item.metadata?.homebrewCustomItemTypeReview,code='homebrewCustomItemTypeReviewPending';
 if(!evidence)return !item.metadata?.reviewCodes?.includes(code);
 const d=evidence.definition,raw=item.payload?.mechanics?.upstreamItem,target=rows.get(d?.coordinate),value=d?.value,era=item.source?.rulesEra;
 const explicit=explicitUid(raw),legacy=!explicit&&era==='2014'&&legacyAbbreviation(raw),uid=explicit??(legacy?[legacy,raw.source]:null);
 const unknown=unknownGeneric(raw,row);
 if(!uid||!raw||(!mundaneGeneric(raw)&&!unknown)||!row?.homebrewReview||!['item','baseitem'].includes(row.kind)||digest(raw)!==row.valueFingerprint||item.metadata?.homebrewCopyReview||item.metadata?.homebrewVariantReview||item.kind!=='equipment'||item.provenance.lineage?.length!==0||!bindingMatches(target,era)||!shape(value)||value.abbreviation!==uid[0]||value.source!==uid[1]||target.sourceId!==JSON.stringify(['homebrew',value.source])||digest(value)!==target.valueFingerprint)return false;
 if(legacy&&(row.path!==target.path||row.sourceId!==target.sourceId||legacyIndex&&!legacyMatches(legacyIndex,raw,row,target)))return false;
 if(unknown&&(row.path!==target.path||row.sourceId!==target.sourceId||row.blob!==target.blob||item.metadata?.homebrewItemClassification?.basis!=='typedUnknownMundaneReview'||!item.metadata?.reviewCodes?.includes('unknownItemRarityPending')))return false;
 const review=item.metadata?.homebrewDependencyReview;
 // Same-file definitions need no file dependency declaration; cross-file
 // bindings must retain their verified scope edge.
 if(!scopeMatches(row,target,review?.edges,row.path===target.path||review?.scopeStatus==='scopeReady'))return false;
 const expected={status:'customDefinitionCategoryReview',uid:raw.type,definition:{coordinate:coord(target),sourceId:target.sourceId,blob:target.blob,inputFingerprint:target.valueFingerprint,entityKey:identity('itemType',value),value},inputFingerprint:row.valueFingerprint,classification:'genericEquipmentOnly',activation:'review-required',runtimeEligible:false,...(legacy?{uidBasis:'uniqueSameFileLegacyAbbreviation'}:{}),...(unknown?{rarityBasis:'literalUnknownWithBoundCustomType'}:{})};
 return digest(expected)===digest(evidence)&&item.metadata.reviewCodes?.includes(code)&&item.payload.equipmentCategory===value.name&&
  item.payload.mechanics.typeReference?.uid===raw.type&&item.payload.mechanics.typeReference?.resolved===true&&
  (!referenceOutputs||referenceOutputs.get(coord(target))?.usage==='definitionSupport');
}
module.exports={createCustomItemTypeReview,verifyCustomItemTypeOutput,indexLegacyTypeDefinitions};
