'use strict';
// Only a local, explicitly attributed, bound metadata definition can
// describe a custom school. Never install the upstream global lookup.
const {digest}=require('./integrated-review');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0;
const standard=new Set(['A','C','D','E','V','I','N','T','ABJURATION','CONJURATION','DIVINATION','ENCHANTMENT','EVOCATION','ILLUSION','NECROMANCY','TRANSMUTATION']);
const customCode=v=>text(v)&&!standard.has(v.toUpperCase())&&/^[A-Za-z0-9_-]+$/.test(v);
const code='homebrewSpellCustomSchoolReviewPending';
function schoolEvidence(raw,row,meta,rows){
 if(!customCode(raw?.school)||!row?.homebrewReview||row.kind!=='spell'||digest(raw)!==row.valueFingerprint||
    !rec(meta)||!Array.isArray(meta.sources)||meta.sources.length!==1||meta.sources[0]?.json!==raw.source||
    !rec(meta.spellSchools)||!Object.hasOwn(meta.spellSchools,raw.school))return null;
 const def=meta.spellSchools[raw.school],m=rows.get(coord({origin:'homebrew',path:row.path,kind:'_meta',index:null})),b=row.homebrewReview;
 if(!rec(def)||!text(def.full)||!text(def.short)||standard.has(def.full.toUpperCase())||
    !m||m.origin!=='homebrew'||m.kind!=='_meta'||m.rootArray!==false||m.lane!=='supportMetadata'||m.attribution!=='uniqueIndexedFile'||m.disposition!=='included'||m.sourceId!==row.sourceId||m.blob!==row.blob||m.valueFingerprint!==digest(meta)||b.fileMetadataFingerprint!==m.valueFingerprint||digest(m.homebrewReview??null)!==digest(b))return null;
 return {status:'localCustomSchoolDefinitionReview',code:raw.school,definition:JSON.parse(JSON.stringify(def)),metadata:{coordinate:coord(m),inputFingerprint:m.valueFingerprint,value:JSON.parse(JSON.stringify(meta))},inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false};
}
function verifyCustomSchoolOutput(row,item,rows,referenceOutputs){
 const raw=item.payload?.mechanics?.upstreamSpellRecord,e=item.metadata?.homebrewSpellCustomSchoolReview,marked=!!item.metadata?.reviewCodes?.includes(code);
 if(!e)return !marked&&!customCode(raw?.school);
 const expected=schoolEvidence(raw,row,e.metadata?.value,rows);
 return !!expected&&digest(expected)===digest(e)&&item.kind==='spell'&&item.provenance.lineage?.length===0&&!item.metadata?.homebrewCopyReview&&marked&&!Object.hasOwn(item.payload,'school')&&
  (!referenceOutputs||referenceOutputs.get(e.metadata.coordinate)?.usage==='auxiliaryPending');
}
module.exports={schoolEvidence,verifyCustomSchoolOutput,code};
