'use strict';
// Renderer.item._pGetItemsFromBrew (pinned main renderer) enhances the
// combined brew.baseitem and brew.item list. Collection is not rarity.
// Only direct explicit magical rarities qualify for this review-only lane.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const rarities=new Set(['common','uncommon','rare','very rare','legendary','artifact']);
const marker='homebrewMagicalBaseItemReviewPending';
function evidence(row,raw){
 if(row?.origin!=='homebrew'||row.kind!=='baseitem'||row.disposition!=='included'||row.rootArray!==true||row.attribution!=='explicitRecord'||!row.homebrewReview||!raw||
    row.sourceId!==JSON.stringify(['homebrew',raw.source])||!rarities.has(raw.rarity)||raw.mundane===true||raw.magic===false||raw.weapon===true&&raw.armor===true||
    raw._category!==undefined&&raw._category!=='Other'||['_copy','_versions','_templates','_mod','currencyConversion'].some(k=>Object.hasOwn(raw,k))||digest(raw)!==row.valueFingerprint)return null;
 return {basis:'explicitMagicalRarityInPhysicalBaseItem',physicalKind:'baseitem',inputFingerprint:row.valueFingerprint,rarity:raw.rarity,variantBaseEligibility:'notEstablished',activation:'review-required',runtimeEligible:false};
}
function verifyMagicalBaseItem(row,item){
 const meta=item.metadata,marked=!!meta?.reviewCodes?.includes(marker),observed=meta?.homebrewMagicalBaseItemReview;
 if(row?.kind!=='baseitem'||item.kind!=='magicItem')return !marked&&observed===undefined;
 const raw=item.payload?.mechanics?.upstreamItem,expected=evidence(row,raw);
 return !!expected&&marked&&digest(observed??null)===digest(expected)&&item.payload.rarity===raw.rarity&&item.provenance?.entityKey===identity('baseitem',raw)&&item.provenance.lineage?.length===0&&
  !meta.homebrewCopyReview&&!meta.homebrewVariantReview&&!meta.variantTemplateKey&&!meta.versionOrigin&&meta.homebrewItemClassification?.basis==='explicitMagicalEvidence';
}
module.exports={evidence,verifyMagicalBaseItem,marker};
