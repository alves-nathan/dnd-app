'use strict';
// Raw references are review observations, not executable grants. Keep their
// direct consumers separate from the explicit canonical dependency graph.
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const {buildIncrementalReviewDelta}=require('./functional-incremental-review-delta');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const seal=b=>({...b,fingerprint:digest(b)});
const validSeal=r=>{const {fingerprint,...body}=r;return digest(body)===fingerprint;};
const explicit=new Set(['resolvedIdentity','resolvedReferenceIdentity']);
const candidate=new Set(['defaultIdentityCandidate','defaultReferenceIdentityCandidate']);
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
function index(plan,manifest,typed,raw){
 assert(typed.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&typed.manifestFingerprint===manifest.fingerprint&&digest(typed.commits)===digest(plan.commits)&&validSeal(typed)&&typed.scope==='explicitCanonicalLinksOnly'&&typed.runtimeEligible===false&&typed.executable===false&&typed.complete===false,'functionalRawImpactTypedBindingMismatch');
 assert(raw.schemaVersion==='dnd-upstream-functional-raw-dependencies.v1'&&raw.inputPlan===plan.fingerprint&&raw.manifest===manifest.fingerprint&&raw.typedDependencies===typed.fingerprint&&digest(raw.commits)===digest(plan.commits)&&validSeal(raw)&&raw.scope==='selectedRootVersionCanonicalAndReferenceEndpointReview'&&raw.semanticClosure==='notEstablished'&&raw.runtimeEligible===false&&raw.executable===false&&raw.complete===false,'functionalRawImpactBindingMismatch');
 const canonical=new Set(),reference=new Set();
 for(const l of manifest.ledger){
  if(['convertedReview','partialReview'].includes(l.status))for(const o of l.outputs)canonical.add(o.id);
  if(l.referenceOutput)reference.add(l.referenceOutput.id);
 }
 assert(canonical.size===manifest.counts.exportedItems&&reference.size===manifest.counts.referenceRecords&&raw.summary.items===canonical.size&&raw.summary.edges===raw.edges.length,'functionalRawImpactCoverageMismatch');
 const groups=new Map(),status=Object.create(null),family=Object.create(null);
 for(const e of raw.edges){
  assert(canonical.has(e.fromId)&&['inline','structuredSpell'].includes(e.family)&&e.activation==='review-required'&&typeof e.path==='string','functionalRawImpactEdgeMismatch');
  if(explicit.has(e.status)||candidate.has(e.status)){
   const isReference=['resolvedReferenceIdentity','defaultReferenceIdentityCandidate'].includes(e.status);
   assert((isReference?reference:canonical).has(e.targetId),'functionalRawImpactEndpointMismatch');
  }
  // A location can contain multiple observations. Retain multiplicity and
  // sort by digest; do not collapse distinct selectors or repeated tags.
  const key=JSON.stringify([e.fromId,e.family,e.path,e.start??null,e.relation??null]);
  const list=groups.get(key)||[];list.push(e);groups.set(key,list);
  bump(status,e.status);bump(family,e.family);
 }
 assert(digest(status)===digest(raw.summary.byStatus)&&digest(family)===digest(raw.summary.byFamily),'functionalRawImpactCoverageMismatch');
 for(const list of groups.values())list.sort((a,b)=>cmp(digest(a),digest(b)));
 return {groups,edges:raw.edges};
}
function consumers(g,changedIds){
 const explicitIds=new Set(),candidateIds=new Set();
 let explicitEdges=0,candidateEdges=0;
 for(const e of g.edges){
  if(!changedIds.has(e.targetId))continue;
  if(explicit.has(e.status)){explicitIds.add(e.fromId);explicitEdges++;}
  if(candidate.has(e.status)){candidateIds.add(e.fromId);candidateEdges++;}
 }
 return {explicitConsumers:[...explicitIds].sort(cmp),candidateConsumers:[...candidateIds].sort(cmp),summary:{explicitConsumers:explicitIds.size,candidateConsumers:candidateIds.size,explicitEdges,candidateEdges}};
}
function buildRawIncrementalImpact(beforePlan,beforeManifest,beforeTyped,beforeRaw,afterPlan,afterManifest,afterTyped,afterRaw){
 const delta=buildIncrementalReviewDelta(beforePlan,beforeManifest,afterPlan,afterManifest);
 const a=index(beforePlan,beforeManifest,beforeTyped,beforeRaw),b=index(afterPlan,afterManifest,afterTyped,afterRaw);
 const changedIds=new Set(delta.outputs.map(o=>o.key)),changes=[],counts={added:0,removed:0,changed:0,unchanged:0},sources=new Set();
 for(const key of [...new Set([...a.groups.keys(),...b.groups.keys()])].sort(cmp)){
  const left=a.groups.get(key),right=b.groups.get(key),status=!left?'added':!right?'removed':digest(left)!==digest(right)?'changed':'unchanged';
  counts[status]++;
  if(status==='unchanged')continue;
  sources.add((left||right)[0].fromId);changes.push({key,status,...(left?{before:left}:{}),...(right?{after:right}:{})});
 }
 const before=consumers(a,changedIds),after=consumers(b,changedIds);
 const summary={changedOutputs:changedIds.size,changedObservationSources:sources.size,observationLocations:counts,before:before.summary,after:after.summary,requiresReview:delta.summary.requiresReview||changes.length>0};
 return seal({schemaVersion:'dnd-upstream-incremental-raw-impact.v1',bindings:{delta:delta.fingerprint,beforeRaw:beforeRaw.fingerprint,afterRaw:afterRaw.fingerprint,beforeTyped:beforeTyped.fingerprint,afterTyped:afterTyped.fingerprint},before:delta.before,after:delta.after,summary,changes,beforeConsumers:before,afterConsumers:after,scope:'directRawObservationImpactOnly',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
function publicSummary(r){return {schemaVersion:r.schemaVersion,bindings:r.bindings,before:r.before,after:r.after,summary:r.summary,fingerprint:r.fingerprint,complete:false,runtimeEligible:false,executable:false};}
function compareVerifiedRawImpact(beforePlan,beforeDir,beforeRaw,afterPlan,afterDir,afterRaw){
 const a=verifyReviewDirectory(beforeDir,beforePlan),b=verifyReviewDirectory(afterDir,afterPlan);
 return buildRawIncrementalImpact(beforePlan,a.manifest,a.dependencies,beforeRaw,afterPlan,b.manifest,b.dependencies,afterRaw);
}
function run(args){
 assert(args.length===7,'functionalRawImpactUsageInvalid');
 const [beforePlan,beforeDir,beforeReport,afterPlan,afterDir,afterReport,out]=args,read=p=>JSON.parse(fs.readFileSync(p,'utf8')),raw=p=>{const r=read(p);return r.rawDependencies??r;};
 const result=compareVerifiedRawImpact(read(beforePlan),beforeDir,raw(beforeReport),read(afterPlan),afterDir,raw(afterReport));
 require('./functional-homebrew-review-workflow').privateOutput(out,path.resolve(__dirname,'../..'),result);
 console.log(JSON.stringify(publicSummary(result)));
}
module.exports={buildRawIncrementalImpact,compareVerifiedRawImpact,publicSummary};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalRawImpactFailed');process.exitCode=1;}}
