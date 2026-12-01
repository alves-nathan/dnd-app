'use strict';
// Exact complete canonical collection evidence, not a metadata merge.
// Never clone imported items or infer grants from an includes declaration.
const {digest}=require('./integrated-review');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const norm=s=>typeof s==='string'?s.trim().toLowerCase():'';
function createIncludeCollectionReview(plan,items){
 const roots=new Map(),outputs=new Map(),cache=new Map();
 const key=(kind,code)=>JSON.stringify([kind,norm(code)]);
 for(const r of plan.rows){
  if(r.rootArray!==true||!['resolverEntity','unscannedEntity'].includes(r.lane))continue;
  const [origin,source]=JSON.parse(r.sourceId);
  if(origin!==r.origin||!norm(source))continue;
  const k=key(r.kind,source),list=roots.get(k)||[];list.push(r);roots.set(k,list);
 }
 for(const i of items){
  const p=i.provenance,origin=p?.origin==='5etools'?'main':p?.origin==='homebrew'?'homebrew':null;
  if(!origin||i.metadata?.variantTemplateKey||i.metadata?.versionOrigin)continue;
  const k=coord({origin,path:p.path,kind:JSON.parse(p.entityKey)[0],index:p.index}),list=outputs.get(k)||[];
  list.push(i);outputs.set(k,list);
 }
 return item=>{
  const review=item.metadata?.homebrewDependencyReview,era=item.source?.rulesEra;
  if(item.provenance?.origin!=='homebrew'||review?.scopeStatus!=='scopeReady'||review.runtimeEligible!==false||review.activation!=='review-required'||!Array.isArray(review.edges)||!['2014','2024'].includes(era))return null;
  if(!review.edges.some(e=>e.field==='includes'))return null;
  const ck=JSON.stringify([item.provenance.path,era,digest(review.edges)]);
  if(cache.has(ck))return cache.get(ck);
  const fail=()=>{cache.set(ck,null);return null;};
  const collections=[];
  for(const [ordinal,e] of review.edges.entries()){
   if(!['includes','dependencies'].includes(e.field)||e.endpointEvidence?.status!=='verifiedDirectOutputs')return fail();
   if(e.field==='dependencies')continue;
   if(!['mainIncludeScope','homebrewIncludeScope'].includes(e.status)||e.origin!==(e.status==='mainIncludeScope'?'main':'homebrew')||!Number.isSafeInteger(e.selectedOccurrences)||e.selectedOccurrences<=0)return fail();
   const selected=roots.get(key(e.kind,e.source))||[];
   if(selected.length!==e.selectedOccurrences||new Set(selected.map(coord)).size!==selected.length)return fail();
   const witnesses=[],identities=new Set();
   for(const r of selected){
    const k=coord(r),list=outputs.get(k)||[];
    if(r.origin!==e.origin||r.sourceId!==JSON.stringify([e.origin,e.source])||r.disposition!=='included'||list.length!==1)return fail();
    const target=list[0],p=target.provenance;
    if(p.blob!==r.blob||p.commit!==plan.commits[r.origin]||p.sourceCode!==e.source||target.source?.rulesEra!==era||target.source?.status!=='needsReview'||identities.has(p.entityKey))return fail();
    if(r.origin==='homebrew'&&(!r.homebrewReview||r.path!==e.targetPath||r.homebrewReview.path!==r.path||r.homebrewReview.blob!==r.blob||r.homebrewReview.rulesEra!==era||target.source.id!==r.homebrewReview.sourceId))return fail();
    if(r.origin==='main'&&target.source.id!=='upstream:main:'+e.source)return fail();
    identities.add(p.entityKey);
    // Bind immutable input and identity rather than mutable review metadata.
    witnesses.push({coordinate:k,inputFingerprint:r.valueFingerprint,blob:r.blob,entityKey:p.entityKey,itemId:target.id,rulesEra:era});
   }
   collections.push({ordinal,kind:e.kind,origin:e.origin,source:e.source,...(e.targetPath?{targetPath:e.targetPath}:{}),verifiedOccurrences:witnesses.length,witnessFingerprint:digest(witnesses.sort((a,b)=>cmp(a.coordinate,b.coordinate)))});
  }
  const result={status:'includeCollectionVerifiedReviewPending',collections,mergeSemantics:'notEstablished',semanticClosure:'notEstablished',activation:'review-required',runtimeEligible:false};
  cache.set(ck,result);return result;
 };
}
module.exports={createIncludeCollectionReview};
