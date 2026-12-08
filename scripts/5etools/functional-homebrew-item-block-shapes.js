'use strict';
// Bounded shape labels only: never emit raw type, rarity, names or sources.
// These observations explain a pre-existing block, not a conversion policy.
function itemTypeUidShape(e){
 const value=e.type;
 if(!Object.hasOwn(e,'type'))return 'homebrewItemTypeShapeMissing';
 if(typeof value!=='string')return 'homebrewItemTypeShapeNonString';
 if(!value.trim())return 'homebrewItemTypeShapeBlank';
 const parts=value.split('|');
 if(parts.length>2)return 'homebrewItemTypeShapeExtraSegments';
 if(parts.some(p=>!p.trim()))return 'homebrewItemTypeShapeBlankSegment';
 return parts.length===1?'homebrewItemTypeShapeUnqualified':'homebrewItemTypeShapeQualified';
}
function itemClassificationShape(e,{kind,knownType,magicEvidence,magical}){
 if(magical&&kind!=='item')return 'homebrewItemClassificationShapeMagicalNonItem';
 if(!Object.hasOwn(e,'rarity'))return 'homebrewItemClassificationShapeRarityMissing';
 if(typeof e.rarity!=='string')return 'homebrewItemClassificationShapeRarityNonString';
 if(!e.rarity.trim())return 'homebrewItemClassificationShapeRarityBlank';
 if(e.rarity==='unknown'){
  if(magicEvidence)return 'homebrewItemClassificationShapeUnknownMagicEvidence';
  if(e.mundane===false)return 'homebrewItemClassificationShapeUnknownExplicitNonMundane';
  if(!knownType)return 'homebrewItemClassificationShapeUnknownTypeUnresolved';
  return 'homebrewItemClassificationShapeUnknownOther';
 }
 return 'homebrewItemClassificationShapeOtherRarity';
}
module.exports={itemTypeUidShape,itemClassificationShape};
