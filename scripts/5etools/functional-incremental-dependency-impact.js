'use strict';
// Private impact inventory: explicit canonical identity links only. Compute
// reachability separately per snapshot; do not infer runtime dependency closure.
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const {buildIncrementalReviewDelta}=require('./functional-incremental-review-delta');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const seal=b=>({...b,fingerprint:digest(b)});
const validSeal=r=>{const {fingerprint,...body}=r;return digest(body)===fingerprint;};
const edgeKey=e=>JSON.stringify([e.fromId,e.relation,e.path]);
function graph(manifest,report){
 assert(report.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&report.manifestFingerprint===manifest.fingerprint&&digest(report.commits)===digest(manifest.commits)&&validSeal(report)&&report.scope==='explicitCanonicalLinksOnly'&&report.semanticClosure==='notEstablished'&&report.runtimeEligible===false&&report.executable===false&&report.complete===false,'functionalImpactReportBindingMismatch');
 const ids=new Set(manifest.ledger.filter(l=>['convertedReview','partialReview'].includes(l.status)).flatMap(l=>l.outputs.map(o=>o.id)));
 assert(ids.size===manifest.counts.exportedItems&&ids.size===report.summary.items&&report.edges.length===report.summary.edges,'functionalImpactCoverageMismatch');
 const byEdge=new Map(),reverse=new Map();let unresolved=0;
 for(const e of report.edges){
  const key=edgeKey(e);
  assert(ids.has(e.fromId)&&!byEdge.has(key),'functionalImpactEdgeMismatch');byEdge.set(key,e);
  if(e.status!=='resolvedIdentity'){unresolved++;continue;}
  assert(ids.has(e.resolvedItemId),'functionalImpactEndpointMismatch');
  const sources=reverse.get(e.resolvedItemId)||new Set();sources.add(e.fromId);reverse.set(e.resolvedItemId,sources);
 }
 assert(unresolved===report.summary.unresolved,'functionalImpactCoverageMismatch');
 return {ids,byEdge,reverse,unresolved};
}
function reachable(g,outputSeeds,edgeSeeds){
 const seeds=[...new Set([...outputSeeds,...edgeSeeds])].filter(id=>g.ids.has(id)).sort(cmp);
 const distances=new Map(seeds.map(id=>[id,0])),queue=[...seeds];
 for(let i=0;i<queue.length;i++){
  const id=queue[i],next=distances.get(id)+1;
  for(const dep of g.reverse.get(id)||[]){
   if(distances.has(dep))continue;
   distances.set(dep,next);queue.push(dep);
  }
 }
 const affected=[...distances].sort(([a],[b])=>cmp(a,b)).map(([id,distance])=>({id,distance}));
 return {affected,summary:{seeds:seeds.length,direct:affected.filter(a=>a.distance===1).length,transitive:affected.filter(a=>a.distance>1).length,affected:affected.length,unresolvedEdges:g.unresolved}};
}
function buildIncrementalDependencyImpact(beforePlan,beforeManifest,beforeReport,afterPlan,afterManifest,afterReport){
 const delta=buildIncrementalReviewDelta(beforePlan,beforeManifest,afterPlan,afterManifest);
 const before=graph(beforeManifest,beforeReport),after=graph(afterManifest,afterReport);
 const edgeChanges=[],edgeCounts={added:0,removed:0,changed:0,unchanged:0},edgeSeeds=new Set();
 for(const key of [...new Set([...before.byEdge.keys(),...after.byEdge.keys()])].sort(cmp)){
  const a=before.byEdge.get(key),b=after.byEdge.get(key);
  const status=!a?'added':!b?'removed':digest(a)!==digest(b)?'changed':'unchanged';
  edgeCounts[status]++;
  if(status==='unchanged')continue;
  edgeSeeds.add((a||b).fromId);
  edgeChanges.push({key,status,...(a?{before:a}:{}),...(b?{after:b}:{})});
 }
 const outputSeeds=new Set(delta.outputs.filter(o=>o.before?.role==='canonicalReview'||o.after?.role==='canonicalReview').map(o=>o.key));
 const a=reachable(before,outputSeeds,edgeSeeds),b=reachable(after,outputSeeds,edgeSeeds);
 const summary={canonicalOutputChanges:outputSeeds.size,changedEdgeSources:edgeSeeds.size,edges:edgeCounts,before:a.summary,after:b.summary,requiresReview:delta.summary.requiresReview||edgeChanges.length>0};
 return seal({schemaVersion:'dnd-upstream-incremental-dependency-impact.v1',bindings:{delta:delta.fingerprint,beforeTypedDependencies:beforeReport.fingerprint,afterTypedDependencies:afterReport.fingerprint},before:delta.before,after:delta.after,summary,edgeChanges,beforeAffected:a.affected,afterAffected:b.affected,scope:'explicitCanonicalIdentityImpactOnly',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
function publicSummary(r){return {schemaVersion:r.schemaVersion,bindings:r.bindings,before:r.before,after:r.after,summary:r.summary,fingerprint:r.fingerprint,complete:false,runtimeEligible:false,executable:false};}
function compareVerifiedDependencyImpact(beforePlan,beforeDir,afterPlan,afterDir){
 const a=verifyReviewDirectory(beforeDir,beforePlan),b=verifyReviewDirectory(afterDir,afterPlan);
 return buildIncrementalDependencyImpact(beforePlan,a.manifest,a.dependencies,afterPlan,b.manifest,b.dependencies);
}
function run(args){
 assert(args.length===5,'functionalImpactUsageInvalid');
 const [beforePlan,beforeDir,afterPlan,afterDir,out]=args,read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const result=compareVerifiedDependencyImpact(read(beforePlan),beforeDir,read(afterPlan),afterDir);
 require('./functional-homebrew-review-workflow').privateOutput(out,path.resolve(__dirname,'../..'),result);
 console.log(JSON.stringify(publicSummary(result)));
}
module.exports={buildIncrementalDependencyImpact,compareVerifiedDependencyImpact,publicSummary};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalImpactFailed');process.exitCode=1;}}
