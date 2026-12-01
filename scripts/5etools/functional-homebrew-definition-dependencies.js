'use strict';
// Only input-bound definition reference outputs, never executable
// endpoints. The caller must first run validateReferencePacks.
const {digest}=require('./integrated-review');
const {isRecoveredPhysicalRoot}=require('./functional-homebrew-physical-route');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=(origin,source,kind)=>JSON.stringify([origin,source,kind]);
const kinds=new Set(['itemProperty','itemType','itemMastery','language','skill','sense','legendaryGroup']);
function createDefinitionDependencyReview(plan,referenceOutputs,canonicalOutputs){
 const roots=new Map(),cache=new Map();
 for(const r of plan.rows){
  if(r.disposition!=='included'||r.rootArray!==true||!kinds.has(r.kind)||!(r.lane==='resolverEntity'||isRecoveredPhysicalRoot(r)))continue;
  const [origin,source]=JSON.parse(r.sourceId);
  if(origin!==r.origin||typeof source!=='string'||!source||origin==='homebrew'&&!r.homebrewReview)continue;
  const k=key(origin,source,r.kind),list=roots.get(k)||[];list.push(r);roots.set(k,list);
 }
 return item=>{
  const review=item.metadata?.homebrewDependencyReview;
  if(item.provenance?.origin!=='homebrew'||review?.scopeStatus!=='scopeReady'||review.runtimeEligible!==false||review.activation!=='review-required'||!Array.isArray(review.edges)||!review.edges.length||!['2014','2024'].includes(item.source?.rulesEra))return null;
  const cacheKey=JSON.stringify([item.provenance.path,item.source.rulesEra,digest(review.edges)]);
  if(cache.has(cacheKey))return cache.get(cacheKey);
  const qualifying=[];
  for(const [ordinal,e] of review.edges.entries()){
   if(e.field!=='dependencies'){cache.set(cacheKey,null);return null;}
   if(e.endpointEvidence?.status==='verifiedDirectOutputs')continue;
   if(!kinds.has(e.kind)||!['mainSelectedScope','homebrewSelectedScope'].includes(e.status)||e.origin!==(e.status==='mainSelectedScope'?'main':'homebrew')||!Number.isSafeInteger(e.selectedOccurrences)||e.selectedOccurrences<=0){cache.set(cacheKey,null);return null;}
   const counts=e.endpointEvidence?.counts;
   // Only pure definition edges: mixed or ambiguous direct outputs, scope
   // and edition mismatches stay pending; no reinterpretation of them.
   if(!counts||counts.missingOutput!==e.selectedOccurrences||counts.verified!==0||counts.ambiguousOutput!==0||counts.identityMismatch!==0||counts.editionPending!==0){cache.set(cacheKey,null);return null;}
   const selected=(roots.get(key(e.origin,e.source,e.kind))||[]).filter(r=>e.origin!=='homebrew'||r.path===e.targetPath);
   if(selected.length!==e.selectedOccurrences||new Set(selected.map(coord)).size!==selected.length){cache.set(cacheKey,null);return null;}
   const witnesses=[];
   for(const r of selected){
    const k=coord(r),ref=referenceOutputs.get(k);
    if(!ref||ref.usage!=='definitionSupport'||typeof ref.id!=='string'||typeof ref.fingerprint!=='string'||(canonicalOutputs.get(k)||[]).length){cache.set(cacheKey,null);return null;}
    // Brew definition review is bound to its selected source and era.
    if(e.origin==='homebrew'&&(r.homebrewReview.path!==r.path||r.homebrewReview.blob!==r.blob||r.homebrewReview.rulesEra!==item.source.rulesEra)){cache.set(cacheKey,null);return null;}
    witnesses.push({coordinate:k,inputFingerprint:r.valueFingerprint,referenceId:ref.id,referenceFingerprint:ref.fingerprint,packId:ref.packId});
   }
   qualifying.push({ordinal,kind:e.kind,origin:e.origin,source:e.source,...(e.targetPath?{targetPath:e.targetPath}:{}),verifiedDefinitions:witnesses.length,witnessFingerprint:digest(witnesses.sort((a,b)=>cmp(a.coordinate,b.coordinate)))});
  }
  const result=qualifying.length?{status:'definitionEndpointsVerifiedReviewPending',edges:qualifying,semanticClosure:'notEstablished',activation:'review-required',runtimeEligible:false}:null;
  cache.set(cacheKey,result);return result;
 };
}
module.exports={createDefinitionDependencyReview};
