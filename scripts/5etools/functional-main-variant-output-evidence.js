'use strict';
// Compact private index of variant outputs after pack/ledger readback.
// A matching output is review evidence, not mechanical approval.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const key=(...x)=>JSON.stringify(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const coordinate=r=>key(r.origin,r.path,r.kind,r.index);
const hash=(n,s)=>[n,s].map(x=>encodeURIComponent(x.toLowerCase()).toLowerCase()).join('_');
function buildVariantOutputIndex(plan,manifest,packs){
 assert(manifest.bindings.inputPlan===plan.fingerprint,'functionalVariantOutputBindingMismatch');
 const rows=new Map(plan.rows.map(r=>[coordinate(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),records=[],seen=new Set();
 for(const pack of packs)for(const item of pack.items){
  const p=item.provenance,b=item.metadata?.variantBase;
  if(p?.origin!=='5etools'||p.path!=='data/magicvariants.json'||!b)continue;
  const template=key('main',p.path,'magicvariant',p.index),base=key('main','data/items-base.json','baseitem',b.index);
  const tr=rows.get(template),br=rows.get(base),l=ledger.get(template),bl=ledger.get(base),o=l?.outputs.find(x=>x.id===item.id);
  const raw=item.payload?.mechanics?.upstreamItem,rawBase=item.payload?.mechanics?.baseItem;
  assert(tr&&br&&l&&bl&&tr.blob===p.blob&&br.blob===b.blob&&b.path==='data/items-base.json'&&p.commit===plan.commits.main&&l.inputFingerprint===tr.valueFingerprint&&bl.inputFingerprint===br.valueFingerprint&&o&&o.packId===pack.id&&o.fingerprint===digest(item)&&['convertedReview','partialReview'].includes(l.status)&&!seen.has(item.id),'functionalVariantOutputBindingMismatch');
  seen.add(item.id);
  // The converter may retain a variant projection whose identity fields
  // are not comparable. Preserve its existence but do not match by name alone.
  if(!['magicItem','equipment'].includes(item.kind)||!text(item.name)||!text(p.sourceCode)||JSON.stringify(['main',p.sourceCode])!==tr.sourceId||item.source?.id!=='upstream:main:'+p.sourceCode||item.source?.status!=='needsReview'||item.metadata.variantTemplateKey!==p.entityKey||!text(b.name)||!text(b.source)||JSON.stringify(['main',b.source])!==br.sourceId||raw?.name!==item.name||raw?.source!==p.sourceCode||rawBase?.name!==b.name||rawBase?.source!==b.source)continue;
  records.push({template,base,templateFingerprint:tr.valueFingerprint,baseFingerprint:br.valueFingerprint,hash:hash(item.name,p.sourceCode),name:item.name,source:p.sourceCode,baseName:b.name,baseSource:b.source,id:o.id,packId:o.packId,outputFingerprint:o.fingerprint,ledgerStatus:l.status});
 }
 records.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const body={bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},records,reviewOnly:true};
 return {...body,fingerprint:digest(body)};
}
function bindVariantOutputs(plan,manifest,index){
 if(!index)return null;
 const {fingerprint,...body}=index;
 assert(index.bindings?.inputPlan===plan.fingerprint&&index.bindings?.manifest===manifest.fingerprint&&index.reviewOnly===true&&digest(body)===fingerprint,'functionalVariantOutputBindingMismatch');
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),pairs=new Map(),ids=new Set();
 for(const r of index.records){
  const t=ledger.get(r.template),b=ledger.get(r.base),o=t?.outputs.find(x=>x.id===r.id);
  assert(t&&b&&t.inputFingerprint===r.templateFingerprint&&b.inputFingerprint===r.baseFingerprint&&t.status===r.ledgerStatus&&o&&o.packId===r.packId&&o.fingerprint===r.outputFingerprint&&!ids.has(r.id),'functionalVariantOutputBindingMismatch');
  ids.add(r.id);
  const k=key(r.template,r.base,r.hash),list=pairs.get(k)||[];list.push(r);pairs.set(k,list);
 }
 return (pair,targetHash)=>(pairs.get(key(pair.template.coordinate,pair.base.coordinate,targetHash))||[]).filter(r=>r.baseName===pair.baseName&&r.baseSource===pair.baseSource&&r.name===pair.name&&r.source===pair.source);
}
module.exports={buildVariantOutputIndex,bindVariantOutputs};
