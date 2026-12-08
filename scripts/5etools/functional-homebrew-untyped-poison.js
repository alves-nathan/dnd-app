'use strict';
// Reuse the existing Main literal poison projection, not a guessed UID.
// Only direct ordinary item roots qualify; baseitem/variant eligibility is
// intentionally unchanged.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const {explicitUntypedPoison,classify}=require('./equipment-converter');
const marker='homebrewUntypedPoisonReviewPending';
function evidence(row,raw){
 if(row?.origin!=='homebrew'||row.kind!=='item'||row.disposition!=='included'||row.rootArray!==true||row.attribution!=='explicitRecord'||!row.homebrewReview||
    !raw||!explicitUntypedPoison(raw)||classify(raw)!=='equipment'||raw.mundane===false||raw.magic===true||raw.wondrous===true||raw.reqAttune!==undefined&&raw.reqAttune!==false||
    ['_copy','_versions','_templates','_mod','currencyConversion','baseItem','ac','weaponCategory','dmg1','dmg2','dmgType'].some(k=>Object.hasOwn(raw,k))||
    row.sourceId!==JSON.stringify(['homebrew',raw.source])||digest(raw)!==row.valueFingerprint)return null;
 return {basis:'explicitPoisonDeclarationWithoutType',inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false};
}
function verifyUntypedPoisonOutput(row,item){
 const m=item.metadata,p=item.payload,raw=p?.mechanics?.upstreamItem,observed=m?.homebrewUntypedPoisonReview,marked=m?.reviewCodes?.includes(marker)===true;
 const candidate=item.kind==='equipment'&&(p?.mechanics?.classificationEvidence?.field==='poison'||raw?.poison===true&&!Object.hasOwn(raw,'type'));
 if(!candidate&&!marked&&observed===undefined)return true;
 const expected=evidence(row,raw);
 return !!expected&&marked&&digest(observed??null)===digest(expected)&&item.kind==='equipment'&&p.equipmentCategory==='Poison'&&
    digest(p.mechanics.classificationEvidence??null)===digest({field:'poison',status:'review-required',poisonTypes:raw.poisonTypes})&&
    !Object.hasOwn(p.mechanics,'typeReference')&&item.provenance.entityKey===identity('item',raw)&&item.provenance.lineage?.length===0&&
    !m.homebrewCopyReview&&!m.homebrewVariantReview&&!m.variantTemplateKey&&!m.versionOrigin&&m.homebrewItemClassification?.basis==='explicitMundane'&&
    m.reviewCodes.includes('poisonMechanicsPending')&&m.reviewCodes.includes('equipmentTypeNotDeclaredPending');
}
module.exports={evidence,verifyUntypedPoisonOutput,marker};
