'use strict';
// Functional variant expansion is intentionally a review-only projection.
const {identity,normalizeIdentity}=require('./resolver');
const {digest}=require('./integrated-review');
const magic=require('./magic-item-converter');
const {unknownMundaneBase}=require('./functional-item-base-classification');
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
// Existing rarity-none lane is unchanged. New lanes require an exact
// physical, non-derived emitted mundane endpoint, checked separately below.
function classifyBase(base,t){
 if(base.rarity==='none')return 'explicitNone';
 if(base.rarity===undefined&&base.mundane===true)return 'explicitMundane';
 if(unknownMundaneBase({kind:'baseitem'},base)&&['none','common','uncommon','rare','very rare','legendary','artifact','varies','unknown (magic)'].includes(t.inherits.rarity))return 'typedUnknownMundane';
 return null;
}
function verifyNewBaseEndpoint(base,endpoint,basis){
 if(basis==='explicitNone')return true;
 const p=endpoint?.provenance,m=endpoint?.metadata;
 const kind=base.weapon===true?'weapon':base.armor===true?'armor':'equipment';
 return !!endpoint&&endpoint.kind===kind&&p?.lineage?.length===0&&!m?.homebrewCopyReview&&!m?.variantTemplateKey&&!m?.versionOrigin&&digest(endpoint.payload?.mechanics?.upstreamItem??null)===digest(base);
}
// Missing operands are not zero. Keep the exact template and independently
// reconstruct each deferred field. Values are CP integers; weight may use
// the bounded decimal arithmetic supported by magic.expand.
const pendingCodes={value:'homebrewVariantBaseValueMissingPending',weight:'homebrewVariantBaseWeightMissingPending'};
const payloadFields={value:'cost',weight:'weight'};
function pendingBaseExpressions(base,t){
 const h=t.inherits,pending=[];
 for(const field of ['value','weight']){
  const expression=h[field+'Expression'];
  if(Object.hasOwn(base,field)||Object.hasOwn(h,field)||Object.hasOwn(h,field+'Mult')||typeof expression!=='string')continue;
  const m=/^\[\[baseItem\.(value|weight)\]\]\s*([+*])\s*(\d+(?:\.\d+)?)$/.exec(expression);
  if(!m||m[1]!==field)continue;
  const n=Number(m[3]);
  if(!Number.isFinite(n)||n<=0||n>Number.MAX_SAFE_INTEGER||field==='value'&&!/^[1-9]\d*$/.test(m[3]))continue;
  pending.push({field,expression,missingOperand:'baseItem.'+field,status:'review-required'});
 }
 return pending;
}
// Fixed vocabulary only; no source data, expressions, names or IDs.
const transformCategories=new Set(['valueOperandMissing','weightOperandMissing','valueOperandInvalid','weightOperandInvalid','valueExpressionUnsupported','weightExpressionUnsupported','valueInheritanceConflict','weightInheritanceConflict','legacyMultiplier','damageMerge','conditionMerge','other']);
function transformShape(base,t){
 const h=t.inherits,shapes=[];
 for(const field of ['value','weight']){
  const expression=h[field+'Expression'];
  if(Object.hasOwn(h,field+'Mult'))shapes.push('legacyMultiplier');
  if(!Object.hasOwn(h,field+'Expression'))continue;
  if(Object.hasOwn(h,field))shapes.push(field+'InheritanceConflict');
  const m=typeof expression==='string'&&/^\[\[baseItem\.(value|weight)\]\]\s*([+*])\s*(\d+(?:\.\d+)?)$/.exec(expression);
  if(magic.constantVariantExpression(field,expression)!==undefined)continue;
  if(!m||m[1]!==field)shapes.push(field+'ExpressionUnsupported');
  else if(!Object.hasOwn(base,field))shapes.push(field+'OperandMissing');
  else if(typeof base[field]!=='number'||!Number.isFinite(base[field])||base[field]<0)shapes.push(field+'OperandInvalid');
 }
 if(['resist','immune','vulnerable'].some(k=>Object.hasOwn(h,k)))shapes.push('damageMerge');
 if(Object.hasOwn(h,'conditionImmune'))shapes.push('conditionMerge');
 return [...new Set(shapes.length?shapes:['other'])];
}
function publicTransformCounts(counts){
 const out={};
 for(const [k,n] of Object.entries(counts??{}))if(transformCategories.has(k)&&Number.isSafeInteger(n)&&n>0)out[k]=n;
 return out;
}
function verifyVariantBaseEndpoint(base,endpoint,evidence){
 if(endpoint?.payload?.damageMode==='unresolved')return false;
 return verifyNewBaseEndpoint(base,endpoint,evidence.pendingExpressions?.length?'missingValueDirectBase':evidence.base.classificationEvidence??'explicitNone');
}
function expandPair(template,base,era){
 const t=prepareTemplate(template,era),edition=era==='2014'?'classic':'one';
 const basis=clean(base)?classifyBase(base,t):null;
 if(!basis||base.magic===true||base.wondrous===true||base.weapon===true&&base.armor===true||
    base.mundane===false||base.reqAttune!==undefined&&base.reqAttune!==false||
    base.edition!==undefined&&base.edition!==edition)fail('homebrewVariantBasePending');
 const b={...base,edition};
 if(!magic.matches(b,t))fail('homebrewVariantSelectorMismatch');
 const pendingExpressions=pendingBaseExpressions(base,t);
 const expansionTemplate=pendingExpressions.length?{...t,inherits:{...t.inherits}}:t;
 for(const p of pendingExpressions)delete expansionTemplate.inherits[p.field+'Expression'];
 const expanded=magic.expand(b,expansionTemplate,{functional:true,functionalUnknownBase:basis==='typedUnknownMundane',functionalConstantExpression:true});
 if(expanded.source!==t.source||!norm(expanded.name)||pendingExpressions.some(p=>Object.hasOwn(expanded,p.field)))fail('homebrewVariantIdentityPending');
 return {expanded,pendingExpressions};
}
// Build once after direct equipment projection. The physical raw kind is
// part of identity: an ordinary item at the same file/index is not a base.
// Version and variant projections never masquerade as an original base.
function createVariantBaseIndex(records,items){
 const endpoints=new Map();
 for(const item of items){
  if(item.metadata?.variantTemplateKey||item.metadata?.versionOrigin||item.metadata?.homebrewCustomCurrencyReview||item.payload?.damageMode==='unresolved'||!['weapon','armor','equipment'].includes(item.kind))continue;
  const p=item.provenance,origin=p?.origin==='5etools'?'main':p?.origin==='homebrew'?'homebrew':null;
  if(!origin||typeof p.entityKey!=='string')continue;
  let identity;try{identity=JSON.parse(p.entityKey);}catch{continue;}
  if(!Array.isArray(identity)||identity[0]!=='baseitem')continue;
  const k=coord({origin,path:p.path,kind:'baseitem',index:p.index});
  if(!endpoints.has(k))endpoints.set(k,item);else endpoints.set(k,null);
 }
 return {endpoints,bases:records.filter(r=>r.kind==='baseitem')};
}
// Finite, aggregate-only witnesses of why a selected template has no
// expansion. These labels never qualify a base or authorize a projection.
const variantBlockShapes=Object.freeze({
 noSelectedMatch:'homebrewVariantBlockNoSelectedSelectorMatch',
 edition:'homebrewVariantBlockEndpointEditionMismatch',
 unbound:'homebrewVariantBlockBaseReviewMissing',
 bindingEra:'homebrewVariantBlockBaseReviewEditionMismatch',
 scope:'homebrewVariantBlockBaseScopePending',
 dependency:'homebrewVariantBlockBaseDependencyUndeclared',
 identity:'homebrewVariantBlockBaseIdentityAmbiguous',
 endpoint:'homebrewVariantBlockBaseEndpointMissing',
 evidence:'homebrewVariantBlockBaseEndpointEvidenceMismatch',
 classification:'homebrewVariantBlockBaseClassificationPending',
 transform:'homebrewVariantBlockTransformPending',
 expansion:'homebrewVariantBlockExpansionPending',
 projection:'homebrewVariantBlockCandidateProjectionPending'
});
function buildVariantCandidates({raw,template,row,records,rows,frequency,scope,items,commits,baseIndex}){
 const era=row.homebrewReview.rulesEra,t=prepareTemplate(template,era),node=scope.nodes.get(row.path);
 const {endpoints,bases}=baseIndex??createVariantBaseIndex(records,items);
 const candidates=[],diagnostics=new Set(),transformDiagnostics={},blockShapes=new Set();
 let selectedMatches=0;
 const observe=key=>blockShapes.add(variantBlockShapes[key]);
 for(const r of bases){
  const b=r.entity,baseRow=rows.get(coord(r));
  if(baseRow?.disposition!=='included')continue;
  // Selector membership, not name matching. Unknown/cross-era endpoints
  // are never expanded. Selected Brew bases must also be authorized.
  const selectorBase={...b},selectorTemplate={...t};delete selectorBase.edition;delete selectorTemplate.edition;
  if(!magic.matches(selectorBase,selectorTemplate))continue;
  selectedMatches++;
  const endpoint=endpoints.get(coord(r));
  if(endpoint&&endpoint.source.rulesEra!==era){observe('edition');continue;}
  if(r.origin==='homebrew'){
   const binding=baseRow.homebrewReview;
   if(!binding){observe('unbound');continue;}
   if(binding.rulesEra!==era){observe('bindingEra');continue;}
   if(scope.nodes.get(r.path)?.status!=='scopeReady'){observe('scope');continue;}
   if(r.path!==row.path&&!node?.edges.some(e=>e.status==='homebrewSelectedScope'&&e.kind==='baseitem'&&e.targetPath===r.path&&e.source===b.source)){observe('dependency');continue;}
  }
  try{
   if(frequency.get(r.id)!==1){observe('identity');fail('homebrewVariantBaseEndpointPending');}
   if(!endpoint){observe('endpoint');fail('homebrewVariantBaseEndpointPending');}
   if(endpoint.provenance.entityKey!==r.key||endpoint.provenance.blob!==r.blob||
      endpoint.provenance.commit!==commits[r.origin]||digest(b)!==baseRow.valueFingerprint||baseRow.blob!==r.blob||
      baseRow.sourceId!==JSON.stringify([r.origin,b.source])||
      scope.mainCodes.has(norm(b.source))&&scope.brewCodes.has(norm(b.source))){observe('evidence');fail('homebrewVariantBaseEndpointPending');}
   const basis=classifyBase(b,t);
   if(basis&&basis!=='explicitNone'&&!verifyNewBaseEndpoint(b,endpoint,basis)){observe('evidence');fail('homebrewVariantBaseEndpointPending');}
   const {expanded,pendingExpressions}=expandPair(template,b,era);
   if(pendingExpressions.length&&!verifyNewBaseEndpoint(b,endpoint,'missingValueDirectBase')){observe('evidence');fail('homebrewVariantBaseEndpointPending');}
   candidates.push({expanded,id:variantId(raw.key,r.origin,r.key),evidence:{activation:'review-required',runtimeEligible:false,template:clone(template),
    base:{origin:r.origin,commit:commits[r.origin],path:r.path,kind:r.kind,index:r.index,blob:r.blob,key:r.key,sourceId:baseRow.sourceId,
     inputFingerprint:baseRow.valueFingerprint,endpointId:endpoint.id,raw:clone(b),...(basis!=='explicitNone'?{classificationEvidence:basis}:{})},expandedFingerprint:digest(expanded),...(pendingExpressions.length?{pendingExpressions}:{})}});
  }catch(e){
   diagnostics.add(e.code||'homebrewVariantExpansionPending');
   if(e.code==='unsupportedVariantTransform'){observe('transform');for(const k of transformShape(b,t))transformDiagnostics[k]=(transformDiagnostics[k]||0)+1;}
   else if(e.code==='homebrewVariantBasePending')observe('classification');
   else if(e.code!=='homebrewVariantBaseEndpointPending')observe('expansion');
  }
 }
 if(!selectedMatches)observe('noSelectedMatch');
 return {candidates:candidates.sort((a,b)=>cmp(a.id,b.id)),diagnostics:[...diagnostics].sort(cmp),transformDiagnostics:publicTransformCounts(transformDiagnostics),blockShapes:[...blockShapes].sort(cmp)};
}
// Expansion removes base publication annotations before applying inherits.
// Only the literal template declaration may be retained. Never reinterpret
// it as a reprint, alias, or precedence decision for the generated item.
function variantPublicationEvidence(row,variant,expanded){
 if(row?.kind!=='magicvariant'||!row.homebrewReview||!variant||digest(variant.template)!==row.valueFingerprint||
    !rec(variant.template.inherits)||digest(expanded)!==variant.expandedFingerprint)fail('homebrewVariantPublicationBindingPending');
 const observed={},inherits=variant.template.inherits;
 for(const field of ['reprintedAs','additionalSources','otherSources']){
  const declared=Object.hasOwn(inherits,field),present=Object.hasOwn(expanded,field);
  if(declared!==present||declared&&(!Array.isArray(inherits[field])||digest(inherits[field])!==digest(expanded[field])))fail('homebrewVariantPublicationBindingPending');
  if(declared&&inherits[field].length)observed[field]=clone(inherits[field]);
 }
 return Object.keys(observed).length?{status:'publicationRelationshipPending',observed,basis:'literalVariantInheritance',inputFingerprint:row.valueFingerprint,expandedFingerprint:variant.expandedFingerprint,activation:'review-required',runtimeEligible:false}:null;
}
function verifyVariantPublicationOutput(row,item){
 const evidence=item.metadata?.homebrewItemPublicationReview,expanded=item.payload?.mechanics?.upstreamItem,variant=item.metadata?.homebrewVariantReview;
 // Most variants have no editorial fields. The existing expansion verifier
 // covers their complete contents; here require absence of the new evidence.
 if(!variant||!rec(expanded)||!rec(variant.template?.inherits))return false;
 const fields=['reprintedAs','additionalSources','otherSources'];
 const marked=item.metadata.reviewCodes?.includes('homebrewItemPublicationRelationshipPending')===true;
 if(!fields.some(f=>Object.hasOwn(expanded,f)||Object.hasOwn(variant.template.inherits,f)))return evidence===undefined&&!marked;
 let expected;try{expected=variantPublicationEvidence(row,variant,expanded);}catch{return false;}
 return digest(evidence??null)===digest(expected)&&marked===!!expected&&(!expected||
  item.provenance.lineage?.length===0&&item.precedence.relation==='unresolved'&&item.precedence.supersedes.length===0&&item.precedence.reprints.length===0&&item.precedence.coexistsWith.length===0);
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
  const basis=classifyBase(b.raw,prepareTemplate(e.template,row.homebrewReview.rulesEra));
  if(!basis||(basis==='explicitNone'?b.classificationEvidence!==undefined:b.classificationEvidence!==basis))return false;
  const {expanded,pendingExpressions}=expandPair(e.template,b.raw,row.homebrewReview.rulesEra);
  if(pendingExpressions.length?digest(e.pendingExpressions??null)!==digest(pendingExpressions):e.pendingExpressions!==undefined)return false;
  for(const field of ['value','weight']){
   const pending=pendingExpressions.some(p=>p.field===field),marked=!!item.metadata.reviewCodes?.includes(pendingCodes[field]);
   if(pending!==marked||pending&&Object.hasOwn(item.payload,payloadFields[field]))return false;
   const constant=magic.constantVariantExpression(field,e.template.inherits[field+'Expression']);
   if(constant!==undefined){
    if(expanded[field]!==constant)return false;
    // Exact denomination, including explicit zero, rather than a default.
    const expected=field==='weight'?constant:constant%100===0?{amount:constant/100,unit:'GP'}:constant%10===0?{amount:constant/10,unit:'SP'}:{amount:constant,unit:'CP'};
    if(digest(item.payload[payloadFields[field]]??null)!==digest(expected))return false;
   }
  }
  return verifyVariantPublicationOutput(row,item)&&identity('magicvariant',e.template)===item.provenance.entityKey&&identity('baseitem',b.raw)===b.key&&
    digest(expanded)===e.expandedFingerprint&&digest(item.payload.mechanics?.upstreamItem)===e.expandedFingerprint&&
    item.name===expanded.name&&item.metadata.variantBase?.name===b.raw.name&&item.metadata.variantBase?.source===b.raw.source;
 }catch{return false;}
}
module.exports={buildVariantCandidates,verifyVariantOutput,createVariantBaseIndex,verifyNewBaseEndpoint,verifyVariantBaseEndpoint,pendingCodes,payloadFields,publicTransformCounts,variantBlockShapes,variantPublicationEvidence,verifyVariantPublicationOutput};
