'use strict';
// Local declaration evidence, not purchasing-power semantics or official cost.
const {digest}=require('./integrated-review');
const {classify}=require('./equipment-converter');
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.length>0&&v.trim()===v;
const code='homebrewCustomCurrencyReviewPending';
function currencyEvidence(raw,row,meta,rows){
 if(!rec(raw)||!text(raw.currencyConversion)||!row?.homebrewReview||!['item','baseitem'].includes(row.kind)||digest(raw)!==row.valueFingerprint||
    ['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))||classify(raw)!=='equipment'||
    !rec(meta)||!Array.isArray(meta.sources)||meta.sources.length!==1||meta.sources[0]?.json!==raw.source||
    !rec(meta.currencyConversions)||!Object.hasOwn(meta.currencyConversions,raw.currencyConversion))return null;
 const table=meta.currencyConversions[raw.currencyConversion],coordinate=JSON.stringify(['homebrew',row.path,'_meta',null]),m=rows.get(coordinate);
 if(!Array.isArray(table)||!table.length||!table.every(e=>rec(e)&&text(e.coin)&&typeof e.mult==='number'&&Number.isFinite(e.mult)&&e.mult>0&&Object.keys(e).every(k=>['coin','mult','isFallback'].includes(k))&&(!Object.hasOwn(e,'isFallback')||typeof e.isFallback==='boolean'))||
    new Set(table.map(e=>e.coin.toLowerCase())).size!==table.length||table.filter(e=>e.isFallback===true).length>1||
    !m||m.origin!=='homebrew'||m.kind!=='_meta'||m.rootArray!==false||m.lane!=='supportMetadata'||m.attribution!=='uniqueIndexedFile'||m.disposition!=='included'||m.sourceId!==row.sourceId||m.blob!==row.blob||m.valueFingerprint!==digest(meta)||row.homebrewReview.fileMetadataFingerprint!==m.valueFingerprint||digest(m.homebrewReview??null)!==digest(row.homebrewReview))return null;
 return {status:'localCurrencyDefinitionReview',currencyId:raw.currencyConversion,table:JSON.parse(JSON.stringify(table)),metadata:{coordinate,inputFingerprint:m.valueFingerprint,value:JSON.parse(JSON.stringify(meta))},inputFingerprint:row.valueFingerprint,costConversionAuthorized:false,activation:'review-required',runtimeEligible:false};
}
function verifyCurrencyOutput(row,item,rows,referenceOutputs){
 const raw=item.payload?.mechanics?.upstreamItem,e=item.metadata?.homebrewCustomCurrencyReview,marked=!!item.metadata?.reviewCodes?.includes(code);
 if(!e)return !marked&&!Object.hasOwn(raw??{},'currencyConversion');
 const expected=currencyEvidence(raw,row,e.metadata?.value,rows);
 return !!expected&&digest(expected)===digest(e)&&['equipment','magicItem'].includes(item.kind)&&item.provenance.lineage?.length===0&&!item.metadata?.homebrewCopyReview&&!item.metadata?.variantTemplateKey&&marked&&!Object.hasOwn(item.payload,'cost')&&!item.payload.mechanics?.baseEquipment&&(!referenceOutputs||referenceOutputs.get(e.metadata.coordinate)?.usage==='auxiliaryPending');
}
module.exports={currencyEvidence,verifyCurrencyOutput,code};
