'use strict';
// Private comparison of two independently validated review builds. Coordinates
// are observations, not stable entity identities across upstream snapshots.
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
function uniqueMap(values,key){
 const result=new Map();
 for(const v of values){const k=key(v);assert(!result.has(k),'functionalIncrementalDuplicateIdentity');result.set(k,v);}
 return result;
}
function indexBuild(plan,m){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=m;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&digest(pb)===pf&&m.schemaVersion==='dnd-upstream-functional-conversion.v1'&&m.scope==='privateReviewPacksOnly'&&m.complete===false&&m.runtimeEligible===false&&m.executable===false&&digest(mb)===mf&&m.bindings.inputPlan===pf&&m.bindings.scope===plan.bindings.scope&&m.bindings.corpus===plan.bindings.corpus&&digest(m.commits)===digest(plan.commits),'functionalIncrementalBindingMismatch');
 const rows=uniqueMap(plan.rows,coordinate),ledger=uniqueMap(m.ledger,r=>r.coordinate),outputs=[],files=[];
 assert(rows.size===ledger.size,'functionalIncrementalCoverageMismatch');
 for(const [key,r] of rows){
  const l=ledger.get(key);
  assert(l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId&&l.lane===r.lane,'functionalIncrementalLedgerMismatch');
  for(const o of l.outputs)outputs.push({role:'canonicalReview',coordinate:key,id:o.id,packId:o.packId,fingerprint:o.fingerprint,versionOrigin:o.versionOrigin});
  if(l.referenceOutput)outputs.push({role:'referenceReview',coordinate:key,...l.referenceOutput});
 }
 for(const [list,role] of [[m.files,'canonicalReview'],[m.referenceFiles,'referenceReview']])for(const f of list)files.push({role,...f});
 return {rows,ledger,outputs:uniqueMap(outputs,o=>o.id),files:uniqueMap(files,f=>f.packId)};
}
function changes(before,after,compare){
 const result=[],counts={added:0,removed:0,changed:0,unchanged:0};
 for(const key of [...new Set([...before.keys(),...after.keys()])].sort(cmp)){
  const a=before.get(key),b=after.get(key),reasons=a&&b?compare(a,b,key):[];
  const status=!a?'added':!b?'removed':reasons.length?'changed':'unchanged';
  counts[status]++;
  if(status!=='unchanged')result.push({key,status,reasons,...(a?{before:a}:{}),...(b?{after:b}:{})});
 }
 return {counts,changes:result};
}
function compareFields(a,b,fields){
 return fields.filter(k=>digest(a[k]??null)!==digest(b[k]??null));
}
function buildIncrementalReviewDelta(beforePlan,beforeManifest,afterPlan,afterManifest){
 const a=indexBuild(beforePlan,beforeManifest),b=indexBuild(afterPlan,afterManifest);
 const inputs=changes(a.rows,b.rows,(x,y,key)=>{
  const reasons=compareFields(x,y,['blob','valueFingerprint','sourceId','disposition','attribution','lane','rootArray','versions','homebrewReview']);
  const l=a.ledger.get(key),r=b.ledger.get(key);
  return [...reasons,...compareFields(l,r,['status','diagnostics','pendingWork']).map(k=>'ledger:'+k)];
 });
 const outputs=changes(a.outputs,b.outputs,(x,y)=>compareFields(x,y,['role','coordinate','packId','fingerprint','versionOrigin','usage','auxiliaryCategory','auxiliaryRole']));
 const files=changes(a.files,b.files,(x,y)=>compareFields(x,y,['role','file','sha256','items','records']));
 const changedCommits=['main','homebrew','application'].filter(k=>beforePlan.commits[k]!==afterPlan.commits[k]);
 const summary={changedCommits,inputs:inputs.counts,outputs:outputs.counts,files:files.counts,scopeBindingChanged:beforePlan.bindings.scope!==afterPlan.bindings.scope,requiresReview:changedCommits.length>0||beforePlan.fingerprint!==afterPlan.fingerprint||beforeManifest.fingerprint!==afterManifest.fingerprint};
 const body={schemaVersion:'dnd-upstream-incremental-review-delta.v1',before:{commits:beforePlan.commits,inputPlan:beforePlan.fingerprint,manifest:beforeManifest.fingerprint},after:{commits:afterPlan.commits,inputPlan:afterPlan.fingerprint,manifest:afterManifest.fingerprint},summary,inputs:inputs.changes,outputs:outputs.changes,files:files.changes,scope:'privateObservationDiffOnly',identityMigration:'notEstablished',dependencyImpact:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function publicSummary(r){return {schemaVersion:r.schemaVersion,before:r.before,after:r.after,summary:r.summary,fingerprint:r.fingerprint,complete:false,runtimeEligible:false,executable:false};}
function compareVerifiedReviewBuilds(beforePlan,beforeDir,afterPlan,afterDir){
 const a=verifyReviewDirectory(beforeDir,beforePlan),b=verifyReviewDirectory(afterDir,afterPlan);
 return buildIncrementalReviewDelta(beforePlan,a.manifest,afterPlan,b.manifest);
}
function run(args){
 assert(args.length===5,'functionalIncrementalUsageInvalid');
 const [beforePlan,beforeDir,afterPlan,afterDir,out]=args,read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const result=compareVerifiedReviewBuilds(read(beforePlan),beforeDir,read(afterPlan),afterDir);
 require('./functional-homebrew-review-workflow').privateOutput(out,path.resolve(__dirname,'../..'),result);
 console.log(JSON.stringify(publicSummary(result)));
}
module.exports={buildIncrementalReviewDelta,compareVerifiedReviewBuilds,publicSummary};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalIncrementalFailed');process.exitCode=1;}}
