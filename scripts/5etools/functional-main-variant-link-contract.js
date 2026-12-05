'use strict';
// Main variant relationships use the physical base coordinate retained by
// conversion. Never synthesize an endpoint ID or substitute a name match.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const text=v=>typeof v==='string'&&v.trim().length>0;
const key=(...v)=>JSON.stringify(v);
const era=v=>['2014','2024'].includes(v);
function buildMainVariantLinkContract(manifest,items){
 const ledger=new Map(manifest.ledger.filter(l=>typeof l.coordinate==='string').map(l=>[l.coordinate,l]));
 const records=[],summary={variants:0,verified:0,pending:0,crossEra:0,byStatus:{}};
 for(const item of items.values()){
  const p=item.provenance,b=item.metadata?.variantBase,m=item.payload?.mechanics;
  if(p?.origin!=='5etools'||!item.metadata?.variantTemplateKey)continue;
  const template=key('main',p.path,'magicvariant',p.index),t=ledger.get(template);
  assert(t&&t.outputs.some(o=>o.id===item.id&&o.fingerprint===digest(item))&&p.commit===manifest.commits.main&&p.entityKey===item.metadata.variantTemplateKey,'functionalMainVariantLinkTemplateMismatch');
  const coordinate=b&&key('main',b.path,'baseitem',b.index),l=ledger.get(coordinate);
  let status,target;
  if(!b||b.path!=='data/items-base.json'||!Number.isSafeInteger(b.index)||b.index<0||!text(b.blob)||!text(b.name)||!text(b.source)||!m?.baseItem||m.baseItem.name!==b.name||m.baseItem.source!==b.source)status='baseDescriptorPending';
  else if(!l||l.sourceId!==key('main',b.source))status='baseLedgerPending';
  else if(l.status==='excluded'||l.status==='sourcePending'||l.status==='sharedSupportPending')status='baseScopePending';
  else{
   // Exact ledger output, not a global name lookup. A reference or
   // derived variant/version is not a direct canonical base.
   const candidates=l.outputs.map(o=>items.get(o.id)).filter(i=>i&&['equipment','weapon','armor'].includes(i.kind)&&!i.metadata?.variantTemplateKey&&!i.metadata?.versionOrigin);
   if(candidates.length!==1)status=candidates.length?'baseEndpointAmbiguous':l.referenceOutput?'baseReferenceOnly':'baseEndpointMissing';
   else{
    target=candidates[0];
    const q=target.provenance,raw=target.payload?.mechanics?.upstreamItem;
    if(target.id===item.id||q?.origin!=='5etools'||q.commit!==p.commit||q.path!==b.path||q.index!==b.index||q.blob!==b.blob||q.sourceCode!==b.source||!raw||raw.name!==b.name||raw.source!==b.source||digest(raw)!==digest(m.baseItem)||digest(q.lineage??[])!==digest(b.lineage??[]))status='baseEndpointWitnessPending';
    else if(!era(item.source?.rulesEra)||!era(target.source?.rulesEra))status='baseEditionUnknown';
    else if(item.source.rulesEra!==target.source.rulesEra){status='baseCrossEraPending';summary.crossEra++;}
    else status='baseEndpointVerified';
   }
  }
  summary.variants++;summary[status==='baseEndpointVerified'?'verified':'pending']++;
  summary.byStatus[status]=(summary.byStatus[status]||0)+1;
  records.push({variantId:item.id,variantFingerprint:digest(item),templateCoordinate:template,templateFingerprint:t.inputFingerprint,baseCoordinate:coordinate??null,baseFingerprint:l?.inputFingerprint??null,status,...(target?{endpointId:target.id,endpointFingerprint:digest(target)}:{}),semanticClosure:'notEstablished',runtimeEligible:false});
 }
 records.sort((a,b)=>cmp(a.variantId,b.variantId));
 assert(summary.variants===summary.verified+summary.pending&&records.length===summary.variants,'functionalMainVariantLinkAccountingMismatch');
 return {summary,records,scope:'mainVariantPhysicalBaseRelationshipOnly',semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={buildMainVariantLinkContract};
