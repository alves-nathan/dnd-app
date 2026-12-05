'use strict';
// Scope-level dependency closure, not a metadata merge or copy execution.
const {createReferenceIndex}=require('./reference-index');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const key=(kind,code)=>JSON.stringify([kind,norm(code)]);
function buildDependencyScope(manifest,records,rows){
 const byKind=new Map(),rootRowsByKind=new Map(),frequency=new Map(),mainCodes=new Set(),brewCodes=new Set(manifest.indexed.keys());
 const push=(map,k,v)=>{const list=map.get(k)||[];list.push(v);map.set(k,list);};
 for(const r of records){
  const code=norm(r.entity.source);
  if(r.origin==='main')mainCodes.add(code);
  else brewCodes.add(code);
  push(byKind,key(r.kind,code),r);
  frequency.set(r.id,(frequency.get(r.id)||0)+1);
 }
 const approved=new Map();
 // Include declarations cover a collection, not merely one matching entity.
 // Track all root rows, including unselected and invalid identity rows.
 for(const r of rows.values()){
  const code=norm(JSON.parse(r.sourceId)[1]);if(!code)continue;
  if(r.origin==='main')mainCodes.add(code);else if(r.origin==='homebrew')brewCodes.add(code);
  if(r.rootArray===true&&['resolverEntity','unscannedEntity'].includes(r.lane))push(rootRowsByKind,key(r.kind,code),r);
 }
 for(const r of rows.values())if(r.origin==='homebrew'&&r.disposition==='included'&&r.homebrewReview){
  const code=norm(JSON.parse(r.sourceId)[1]),b=r.homebrewReview;
  if(b.path===r.path&&b.blob===r.blob)approved.set(JSON.stringify([code,r.path]),b);
 }
 const nodes=new Map(),reverse=new Map(),edgeOccurrences=new Map();
 for(const f of manifest.files.values()){
  if(!f.declarations.some(d=>approved.has(JSON.stringify([norm(d.code),f.path]))))continue;
  nodes.set(f.path,{path:f.path,edges:[],targets:new Set(),status:'scopeReady',reasons:[]});
 }
 const block=(n,reason)=>{n.status='scopePending';if(!n.reasons.includes(reason))n.reasons.push(reason);};
 for(const n of nodes.values()){
  const f=manifest.files.get(n.path);
  if(f.metaIssues.length)block(n,'homebrewDependencyMetadataPending');
  for(const d of f.dependencies){
   const code=norm(d.code),edge={field:d.field,kind:d.kind,source:d.code,status:'scopePending',...(d.field==='otherSources'?{findWith:d.findWith}:{})};
   n.edges.push(edge);
   // otherSources requires an explicit publication/alias materialization;
   // do not treat findWith as a source identity or implicit copy grant.
   if(!['dependencies','includes'].includes(d.field)){block(n,'homebrewMetadataMergePending');continue;}
   if(mainCodes.has(code)&&brewCodes.has(code)){block(n,'homebrewDependencyNamespaceCollision');continue;}
   const candidates=byKind.get(key(d.kind,code))||[];
   const selected=candidates.filter(r=>{
    const row=rows.get(coord(r));
    return row?.disposition==='included'&&row.blob===r.blob&&(r.origin==='main'||row.homebrewReview&&approved.has(JSON.stringify([code,r.path])));
   });
   if(!selected.length){
    block(n,'homebrewDependencySourcePending');
    const expected=rootRowsByKind.get(key(d.kind,code))||[];
    if(!mainCodes.has(code)&&!brewCodes.has(code))block(n,'homebrewDependencySourceUnobserved');
    else if(!expected.length&&!candidates.length)block(n,'homebrewDependencyKindUnobserved');
    else if(expected.length&&expected.every(r=>r.disposition!=='included'))block(n,'homebrewDependencyTargetUnselected');
    else if(expected.some(r=>r.origin==='homebrew'&&r.disposition==='included'&&!r.homebrewReview))block(n,'homebrewDependencyTargetReviewRequired');
    else if(!candidates.length)block(n,'homebrewDependencyResolverRootMissing');
    else block(n,'homebrewDependencyTargetBindingPending');
    continue;
   }
   if(d.field==='includes'){
    const expected=rootRowsByKind.get(key(d.kind,code))||[],coordinates=new Set(selected.map(coord));
    if(!expected.length||coordinates.size!==selected.length||expected.length!==selected.length||
       expected.some(r=>r.disposition!=='included'||!coordinates.has(coord(r)))||
       selected.some(r=>r.entity.source!==d.code||frequency.get(r.id)!==1)){
     block(n,'homebrewIncludeCoveragePending');continue;
    }
   }
   if(mainCodes.has(code)){
    edge.status=d.field==='includes'?'mainIncludeScope':'mainSelectedScope';edge.origin='main';edge.selectedOccurrences=selected.length;edgeOccurrences.set(edge,selected);continue;
   }
   const idx=manifest.indexed.get(code)||[];
   let target=idx.length===1?idx[0].path:null;
   // A recovered physical source is not in the upstream index. Require
   // a unique selected path and its exact physical declaration binding.
   if(!idx.length){
    const paths=[...new Set(selected.map(r=>r.path))];
    if(paths.length===1){
     const path=paths[0],file=manifest.files.get(path),binding=approved.get(JSON.stringify([code,path]));
     const declaration=file?.declarations.find(v=>v.index===binding?.declarationIndex&&v.code===d.code);
     const physical=binding?.identityBasis==='unindexedPhysicalDeclaration'&&file?.indexCodes.length===0&&file.declarations.length===1&&file.declarations[0].code===d.code;
     const partial=binding?.identityBasis==='partiallyIndexedPhysicalDeclaration'&&file?.indexCodes.length>0&&file.indexCodes.length<file.declarations.length&&declaration&&!file.indexCodes.some(v=>norm(v)===code);
     if((physical||partial)&&file.blob===binding.blob&&!file.metaIssues.length)target=path;
    }
   }
   if(!target||!nodes.has(target)||!approved.has(JSON.stringify([code,target]))||selected.some(r=>r.path!==target||r.origin!=='homebrew')){
    block(n,'homebrewDependencySourcePending');block(n,'homebrewDependencyTargetBindingPending');continue;
   }
   edge.status=d.field==='includes'?'homebrewIncludeScope':'homebrewSelectedScope';edge.origin='homebrew';edge.targetPath=target;edge.selectedOccurrences=selected.length;
   edgeOccurrences.set(edge,selected);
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
 return {nodes,mainCodes,brewCodes,edgeOccurrences};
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
  if(p.path!==fromPath&&!(node?.status==='scopeReady'&&node.edges.some(e=>['homebrewSelectedScope','homebrewIncludeScope'].includes(e.status)&&e.targetPath===p.path&&e.kind===kind&&norm(e.source)===code)))return {status:'undeclaredDependencyPending'};
  if(fromEra==='unknown'||item.source.rulesEra!==fromEra)return {status:'dependencyEditionPending'};
  return local;
 }};
}
// Bound direct output evidence, never an alias, includes merge or grant.
// Index once per conversion; cache by file and era, not per consumer item.
function createDependencyMaterializationReview(scope,items,rows){
 const outputs=new Map(),cache=new Map();
 for(const item of items){
  const p=item.provenance,origin=p?.origin==='5etools'?'main':p?.origin==='homebrew'?'homebrew':null;
  if(!origin||item.metadata?.variantTemplateKey||item.metadata?.versionOrigin)continue;
  let kind;try{kind=JSON.parse(p.entityKey)[0];}catch{continue;}
  const k=coord({origin,path:p.path,kind,index:p.index}),list=outputs.get(k)||[];
  list.push(item);outputs.set(k,list);
 }
 return (node,era)=>{
  const key=JSON.stringify([node.path,era]);
  if(cache.has(key))return cache.get(key);
  const edges=node.edges.map(edge=>{
   const selected=scope.edgeOccurrences.get(edge)||[],seen=new Set(),counts={verified:0,missingOutput:0,ambiguousOutput:0,identityMismatch:0,editionPending:0};
   for(const r of selected){
    const k=coord(r),row=rows.get(k),list=outputs.get(k)||[];
    if(seen.has(k)||!row||row.disposition!=='included'||row.blob!==r.blob||r.entity.source!==edge.source||row.sourceId!==JSON.stringify([r.origin,edge.source])){counts.identityMismatch++;continue;}
    seen.add(k);
    if(!list.length){counts.missingOutput++;continue;}
    if(list.length!==1){counts.ambiguousOutput++;continue;}
    const item=list[0],p=item.provenance;
    if(p.blob!==r.blob||p.entityKey!==r.key||r.origin!==edge.origin||r.origin==='homebrew'&&(!row.homebrewReview||item.source.id!==row.homebrewReview.sourceId||p.path!==edge.targetPath)){counts.identityMismatch++;continue;}
    if(!['2014','2024'].includes(era)||item.source.rulesEra!==era){counts.editionPending++;continue;}
    counts.verified++;
   }
   const endpointsVerified=node.status==='scopeReady'&&selected.length>0&&selected.length===edge.selectedOccurrences&&counts.verified===selected.length;
   return {...edge,endpointEvidence:{status:endpointsVerified?'verifiedDirectOutputs':'pending',counts,semanticClosure:'notEstablished',runtimeEligible:false}};
  });
  const verified=edges.length>0&&edges.every(e=>e.field==='dependencies'&&e.endpointEvidence.status==='verifiedDirectOutputs');
  const review={scopeStatus:node.status,edges,materialization:verified?'directEndpointsVerifiedReviewPending':'pending',activation:'review-required',runtimeEligible:false};
  cache.set(key,review);return review;
 };
}
module.exports={buildDependencyScope,createQualifiedReviewIndex,createDependencyMaterializationReview};
