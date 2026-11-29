'use strict';
// Scope-level dependency closure, not a metadata merge or copy execution.
const {createReferenceIndex}=require('./reference-index');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const key=(kind,code)=>JSON.stringify([kind,norm(code)]);
function buildDependencyScope(manifest,records,rows){
 const byKind=new Map(),mainCodes=new Set(),brewCodes=new Set(manifest.indexed.keys());
 const push=(map,k,v)=>{const list=map.get(k)||[];list.push(v);map.set(k,list);};
 for(const r of records){
  const code=norm(r.entity.source);
  if(r.origin==='main')mainCodes.add(code);
  else brewCodes.add(code);
  push(byKind,key(r.kind,code),r);
 }
 const approved=new Map();
 for(const r of rows.values())if(r.origin==='homebrew'&&r.disposition==='included'&&r.homebrewReview){
  const code=norm(JSON.parse(r.sourceId)[1]),b=r.homebrewReview;
  if(b.path===r.path&&b.blob===r.blob)approved.set(JSON.stringify([code,r.path]),b);
 }
 const nodes=new Map(),reverse=new Map();
 for(const f of manifest.files.values()){
  if(!f.declarations.some(d=>approved.has(JSON.stringify([norm(d.code),f.path]))))continue;
  nodes.set(f.path,{path:f.path,edges:[],targets:new Set(),status:'scopeReady',reasons:[]});
 }
 const block=(n,reason)=>{n.status='scopePending';if(!n.reasons.includes(reason))n.reasons.push(reason);};
 for(const n of nodes.values()){
  const f=manifest.files.get(n.path);
  if(f.metaIssues.length)block(n,'homebrewDependencyMetadataPending');
  for(const d of f.dependencies){
   const code=norm(d.code),edge={field:d.field,kind:d.kind,source:d.code,status:'scopePending'};
   n.edges.push(edge);
   if(d.field!=='dependencies'){block(n,'homebrewMetadataMergePending');continue;}
   if(mainCodes.has(code)&&brewCodes.has(code)){block(n,'homebrewDependencyNamespaceCollision');continue;}
   const candidates=byKind.get(key(d.kind,code))||[];
   const selected=candidates.filter(r=>{
    const row=rows.get(coord(r));
    return row?.disposition==='included'&&row.blob===r.blob&&(r.origin==='main'||row.homebrewReview&&approved.has(JSON.stringify([code,r.path])));
   });
   if(!selected.length){block(n,'homebrewDependencySourcePending');continue;}
   if(mainCodes.has(code)){
    edge.status='mainSelectedScope';edge.origin='main';edge.selectedOccurrences=selected.length;continue;
   }
   const idx=manifest.indexed.get(code)||[],target=idx.length===1?idx[0].path:null;
   if(!target||!nodes.has(target)||!approved.has(JSON.stringify([code,target]))||selected.some(r=>r.path!==target||r.origin!=='homebrew')){
    block(n,'homebrewDependencySourcePending');continue;
   }
   edge.status='homebrewSelectedScope';edge.origin='homebrew';edge.targetPath=target;edge.selectedOccurrences=selected.length;
   if(target!==n.path)n.targets.add(target);
  }
  for(const target of n.targets)push(reverse,target,n.path);
 }
 // Kahn dependency-first traversal. Cycles and their consumers stay pending.
 const remaining=new Map([...nodes].map(([p,n])=>[p,n.targets.size])),queue=[...remaining].filter(([,v])=>v===0).map(([p])=>p).sort(cmp);
 for(let i=0;i<queue.length;i++){
  const p=queue[i],n=nodes.get(p);
  for(const consumer of reverse.get(p)||[]){
   const c=nodes.get(consumer);
   if(n.status!=='scopeReady')block(c,'homebrewDependencyTransitivePending');
   const v=remaining.get(consumer)-1;remaining.set(consumer,v);if(v===0)queue.push(consumer);
  }
 }
 for(const [p,v] of remaining)if(v>0)block(nodes.get(p),'homebrewDependencyCycleOrDependent');
 return {nodes,mainCodes,brewCodes};
}
// Refine review evidence only against emitted endpoints. Cross-file Brew
// links require a declared dependency for the exact kind and source.
function createQualifiedReviewIndex(records,items,scope,fromPath,fromEra,prebuilt){
 const index=prebuilt??createReferenceIndex(records,items),node=scope.nodes.get(fromPath);
 return {byId:index.byId,lookup(origin,kinds,target){
  if(origin!=='homebrew')return index.lookup(origin,kinds,target);
  const code=norm(target?.source);
  if(code&&scope.mainCodes.has(code)&&scope.brewCodes.has(code))return {status:'namespaceCollisionPending'};
  const local=index.lookup('homebrew',kinds,target);
  if(local.status==='missingUpstreamIdentity'){
   if(scope.brewCodes.has(code))return local;
   return index.lookup('main',kinds,target);
  }
  if(local.status!=='resolvedIdentity')return local;
  const item=index.byId.get(local.targetId),p=item?.provenance;
  if(!p||p.origin!=='homebrew')return {status:'provenanceMismatch'};
  const kind=JSON.parse(p.entityKey)[0];
  if(p.path!==fromPath&&!(node?.status==='scopeReady'&&node.edges.some(e=>e.status==='homebrewSelectedScope'&&e.targetPath===p.path&&e.kind===kind&&norm(e.source)===code)))return {status:'undeclaredDependencyPending'};
  if(fromEra==='unknown'||item.source.rulesEra!==fromEra)return {status:'dependencyEditionPending'};
  return local;
 }};
}
module.exports={buildDependencyScope,createQualifiedReviewIndex};
