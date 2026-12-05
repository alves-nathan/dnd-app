'use strict';
// Functional variant expansion is intentionally a review-only projection.
const {identity,normalizeIdentity}=require('./resolver');
const {digest}=require('./integrated-review');
const magic=require('./magic-item-converter');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>JSON.parse(JSON.stringify(v));
const fail=code=>{throw Object.assign(Error(code),{code});};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const variantId=(templateKey,origin,baseKey)=>'upstream:homebrew:magicvariant:'+digest([templateKey,origin,baseKey]);
function clean(e){return rec(e)&&!['_copy','_versions','_templates','_mod','currencyConversion'].some(k=>Object.hasOwn(e,k));}
function prepareTemplate(raw,era){
 if(!clean(raw)||!['2014','2024'].includes(era)||!rec(raw.inherits)||!clean(raw.inherits))fail('homebrewVariantTemplatePending');
 const t=normalizeIdentity('magicvariant',clone(raw)),edition=era==='2014'?'classic':'one';
 if(t.inherits.source!==t.source||t.edition!==undefined&&t.edition!==edition||t.inherits.edition!==undefined&&t.inherits.edition!==edition)fail('homebrewVariantEditionPending');
 if(magic.isBardingTemplate(t))fail('homebrewVariantBardingPending');
 if(!Array.isArray(t.requires)||!t.requires.length)fail('unsupportedVariantSelector');
 t.requires.forEach(magic.validateSelector);
 if(t.excludes!==undefined)magic.validateSelector(t.excludes);
 return {...t,edition};
}
function expandPair(template,base,era){
 const t=prepareTemplate(template,era),edition=era==='2014'?'classic':'one';
 if(!clean(base)||base.rarity!=='none'||base.magic===true||base.wondrous===true||
    base.mundane===false||base.reqAttune!==undefined&&base.reqAttune!==false||
    base.edition!==undefined&&base.edition!==edition)fail('homebrewVariantBasePending');
 const b={...base,edition};
 if(!magic.matches(b,t))fail('homebrewVariantSelectorMismatch');
 const expanded=magic.expand(b,t,{functional:true});
 if(expanded.source!==t.source||!norm(expanded.name))fail('homebrewVariantIdentityPending');
 return expanded;
}
// Build once after direct equipment projection. The physical raw kind is
// part of identity: an ordinary item at the same file/index is not a base.
// Version and variant projections never masquerade as an original base.
function createVariantBaseIndex(records,items){
 const endpoints=new Map();
 for(const item of items){
  if(item.metadata?.variantTemplateKey||item.metadata?.versionOrigin||!['weapon','armor','equipment'].includes(item.kind))continue;
  const p=item.provenance,origin=p?.origin==='5etools'?'main':p?.origin==='homebrew'?'homebrew':null;
  if(!origin||typeof p.entityKey!=='string')continue;
  let identity;try{identity=JSON.parse(p.entityKey);}catch{continue;}
  if(!Array.isArray(identity)||identity[0]!=='baseitem')continue;
  const k=coord({origin,path:p.path,kind:'baseitem',index:p.index});
  if(!endpoints.has(k))endpoints.set(k,item);else endpoints.set(k,null);
 }
 return {endpoints,bases:records.filter(r=>r.kind==='baseitem')};
}
function buildVariantCandidates({raw,template,row,records,rows,frequency,scope,items,commits,baseIndex}){
 const era=row.homebrewReview.rulesEra,t=prepareTemplate(template,era),node=scope.nodes.get(row.path);
 const {endpoints,bases}=baseIndex??createVariantBaseIndex(records,items);
 const candidates=[],diagnostics=new Set();
 for(const r of bases){
  const b=r.entity,baseRow=rows.get(coord(r));
  if(baseRow?.disposition!=='included')continue;
  // Selector membership, not name matching. Unknown/cross-era endpoints
  // are never expanded. Selected Brew bases must also be authorized.
  const selectorBase={...b},selectorTemplate={...t};delete selectorBase.edition;delete selectorTemplate.edition;
  if(!magic.matches(selectorBase,selectorTemplate))continue;
  const endpoint=endpoints.get(coord(r));
  if(endpoint&&endpoint.source.rulesEra!==era)continue;
  if(r.origin==='homebrew'){
   const binding=baseRow.homebrewReview;
   if(!binding||binding.rulesEra!==era||scope.nodes.get(r.path)?.status!=='scopeReady')continue;
   if(r.path!==row.path&&!node?.edges.some(e=>e.status==='homebrewSelectedScope'&&e.kind==='baseitem'&&e.targetPath===r.path&&e.source===b.source))continue;
  }
  try{
   if(frequency.get(r.id)!==1||!endpoint||endpoint.provenance.entityKey!==r.key||endpoint.provenance.blob!==r.blob||
      endpoint.provenance.commit!==commits[r.origin]||digest(b)!==baseRow.valueFingerprint||baseRow.blob!==r.blob||
      baseRow.sourceId!==JSON.stringify([r.origin,b.source])||
      scope.mainCodes.has(norm(b.source))&&scope.brewCodes.has(norm(b.source)))fail('homebrewVariantBaseEndpointPending');
   const expanded=expandPair(template,b,era);
   candidates.push({expanded,id:variantId(raw.key,r.origin,r.key),evidence:{activation:'review-required',runtimeEligible:false,template:clone(template),
    base:{origin:r.origin,commit:commits[r.origin],path:r.path,kind:r.kind,index:r.index,blob:r.blob,key:r.key,sourceId:baseRow.sourceId,
     inputFingerprint:baseRow.valueFingerprint,endpointId:endpoint.id,raw:clone(b)},expandedFingerprint:digest(expanded)}});
  }catch(e){diagnostics.add(e.code||'homebrewVariantExpansionPending');}
 }
 return {candidates:candidates.sort((a,b)=>cmp(a.id,b.id)),diagnostics:[...diagnostics].sort(cmp)};
}
function verifyVariantOutput(row,item,rows,commits){
 const e=item.metadata?.homebrewVariantReview,b=e?.base;
 if(!e||e.activation!=='review-required'||e.runtimeEligible!==false||row.kind!=='magicvariant'||!b||b.kind!=='baseitem'||
    !['main','homebrew'].includes(b.origin)||b.commit!==commits[b.origin]||digest(e.template)!==row.valueFingerprint||
    item.metadata.variantTemplateKey!==item.provenance.entityKey||item.id!==variantId(item.provenance.entityKey,b.origin,b.key))return false;
 const r=rows.get(coord(b));
 if(r?.disposition!=='included'||r.blob!==b.blob||r.sourceId!==b.sourceId||r.valueFingerprint!==b.inputFingerprint||
    digest(b.raw)!==b.inputFingerprint||b.origin==='homebrew'&&r.homebrewReview?.rulesEra!==row.homebrewReview?.rulesEra||
    typeof b.endpointId!=='string'||!b.endpointId)return false;
 try{
  const expanded=expandPair(e.template,b.raw,row.homebrewReview.rulesEra);
  return identity('magicvariant',e.template)===item.provenance.entityKey&&identity('baseitem',b.raw)===b.key&&
    digest(expanded)===e.expandedFingerprint&&digest(item.payload.mechanics?.upstreamItem)===e.expandedFingerprint&&
    item.name===expanded.name&&item.metadata.variantBase?.name===b.raw.name&&item.metadata.variantBase?.source===b.raw.source;
 }catch{return false;}
}
module.exports={buildVariantCandidates,verifyVariantOutput,createVariantBaseIndex};
