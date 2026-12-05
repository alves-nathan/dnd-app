'use strict';
// A custom itemType is a reference definition, not a weapon/armor classifier.
// Only a direct, explicitly mundane generic equipment record may consume its
// name as review-only category text; no property/effect/grant interpretation.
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
function mundaneGeneric(e){
 return (e.rarity==='none'||e.mundane===true&&e.rarity===undefined)&&
  require('./equipment-converter').classify(e)==='equipment'&&e.weapon!==true&&e.armor!==true&&
  e.wondrous!==true&&e.magic!==true&&e.reqAttune!==true&&!(typeof e.reqAttune==='string'&&e.reqAttune.trim())&&
  !['_copy','_versions','_templates','_mod','currencyConversion'].some(k=>Object.hasOwn(e,k));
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
function createCustomItemTypeReview(records,rows,scope){
 const candidates=new Map();
 for(const r of records)if(r.kind==='itemType'&&nonempty(r.entity?.abbreviation)&&nonempty(r.entity?.source)){
  const k=typeKey(r.entity.abbreviation,r.entity.source),list=candidates.get(k)||[];list.push(r);candidates.set(k,list);
 }
 return (raw,row,copyEvidence,era)=>{
  const e=raw.entity,uid=explicitUid(e);
  if(!uid)return {reason:'homebrewItemTypeCustomUnqualifiedUid'};
  if(!row?.homebrewReview||copyEvidence||!['item','baseitem'].includes(raw.kind)||row.kind!==raw.kind||digest(e)!==row.valueFingerprint)return {reason:'homebrewItemTypeCustomNonDirect'};
  if(!mundaneGeneric(e))return {reason:'homebrewItemTypeCustomNonGeneric'};
  const matches=candidates.get(typeKey(...uid))||[];
  if(!matches.length)return {reason:'homebrewItemTypeCustomUnobserved'};
  if(matches.length!==1)return {reason:'homebrewItemTypeCustomAmbiguous'};
  const target=matches[0],d=rows.get(coord(target)),value=target.entity;
  if(target.origin!=='homebrew')return {reason:'homebrewItemTypeCustomMainDefinitionPending'};
  if(!shape(value)||value.abbreviation!==uid[0]||value.source!==uid[1])return {reason:'homebrewItemTypeCustomShapePending'};
  if(!bindingMatches(d,era)||d.blob!==target.blob||d.sourceId!==JSON.stringify(['homebrew',value.source])||digest(value)!==d.valueFingerprint||target.key!==identity('itemType',value))return {reason:'homebrewItemTypeCustomBindingPending'};
  const node=scope.nodes.get(row.path);
  if(!scopeMatches(row,d,node?.edges,node?.status==='scopeReady'))return {reason:'homebrewItemTypeCustomScopePending'};
  const evidence={status:'customDefinitionCategoryReview',uid:e.type,definition:{coordinate:coord(d),sourceId:d.sourceId,blob:d.blob,inputFingerprint:d.valueFingerprint,entityKey:target.key,value:JSON.parse(JSON.stringify(value))},inputFingerprint:row.valueFingerprint,classification:'genericEquipmentOnly',activation:'review-required',runtimeEligible:false};
  return {evidence,key:typeKey(...uid),value};
 };
}
function verifyCustomItemTypeOutput(row,item,rows,referenceOutputs){
 const evidence=item.metadata?.homebrewCustomItemTypeReview,code='homebrewCustomItemTypeReviewPending';
 if(!evidence)return !item.metadata?.reviewCodes?.includes(code);
 const d=evidence.definition,raw=item.payload?.mechanics?.upstreamItem,uid=explicitUid(raw),target=rows.get(d?.coordinate),value=d?.value,era=item.source?.rulesEra;
 if(!uid||!raw||!mundaneGeneric(raw)||!row?.homebrewReview||!['item','baseitem'].includes(row.kind)||digest(raw)!==row.valueFingerprint||item.metadata?.homebrewCopyReview||item.metadata?.homebrewVariantReview||item.kind!=='equipment'||item.provenance.lineage?.length!==0||!bindingMatches(target,era)||!shape(value)||value.abbreviation!==uid[0]||value.source!==uid[1]||target.sourceId!==JSON.stringify(['homebrew',value.source])||digest(value)!==target.valueFingerprint)return false;
 const review=item.metadata?.homebrewDependencyReview;
 // Same-file definitions need no file dependency declaration; cross-file
 // bindings must retain their verified scope edge.
 if(!scopeMatches(row,target,review?.edges,row.path===target.path||review?.scopeStatus==='scopeReady'))return false;
 const expected={status:'customDefinitionCategoryReview',uid:raw.type,definition:{coordinate:coord(target),sourceId:target.sourceId,blob:target.blob,inputFingerprint:target.valueFingerprint,entityKey:identity('itemType',value),value},inputFingerprint:row.valueFingerprint,classification:'genericEquipmentOnly',activation:'review-required',runtimeEligible:false};
 return digest(expected)===digest(evidence)&&item.metadata.reviewCodes?.includes(code)&&item.payload.equipmentCategory===value.name&&
  item.payload.mechanics.typeReference?.uid===raw.type&&item.payload.mechanics.typeReference?.resolved===true&&
  (!referenceOutputs||referenceOutputs.get(coord(target))?.usage==='definitionSupport');
}
module.exports={createCustomItemTypeReview,verifyCustomItemTypeOutput};
