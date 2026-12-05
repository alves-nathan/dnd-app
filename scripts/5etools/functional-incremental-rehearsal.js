'use strict';
// Dedicated two-build rehearsal. Reuse the pinned snapshots, vary only
// disposable review approvals. Child processes release large heaps between
// conversion, package creation and application; no raw outputs enter CI logs.
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {buildFunctionalInputPlan}=require('./functional-input-plan');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const sha=b=>createHash('sha256').update(b).digest('hex');
function privateJson(file,value){fs.writeFileSync(file,JSON.stringify(value),{flag:'wx',mode:0o600});}
function read(file){return JSON.parse(fs.readFileSync(file,'utf8'));}
function child(script,args,status,code){
 const r=spawnSync(process.execPath,['--max-old-space-size=6144',path.join(__dirname,script),...args],{encoding:'utf8',maxBuffer:1024*1024});
 if(r.error||r.status!==status){
  // Only constant diagnostic codes from our CLI may leave the child.
  const safe=(r.stderr||'').split(/\r?\n/).find(l=>/^functional[A-Za-z]+$/.test(l));
  throw Error(safe||code);
 }
 return r.stdout;
}
function equalReviewBytes(a,b){
 const left=fs.readdirSync(a).sort(),right=fs.readdirSync(b).sort();
 assert(JSON.stringify(left)===JSON.stringify(right),'functionalIncrementalRehearsalFileSetMismatch');
 let bytes=0;
 for(const f of left){
  assert(/^(?:manifest|pack-[a-f0-9]{64}\.v3|reference-[a-f0-9]{64})\.json$/.test(f),'functionalIncrementalRehearsalFileInvalid');
  const x=fs.readFileSync(path.join(a,f)),y=fs.readFileSync(path.join(b,f));
  assert(x.equals(y),'functionalIncrementalRehearsalByteMismatch');bytes+=x.length;
 }
 return {files:left.length,bytes,identicalBytes:true};
}
function rehearseIncremental({main,brew,inventory,draft,selection,closureBatch,mainDir,brewDir,draftPath,selectionPath,temp,observe=()=>{}}){
 const removedIds=new Set(closureBatch.selected.map(c=>c.sourceId)),decisions=selection.homebrewReviewDecisions;
 const baseDecisions=decisions.filter(d=>!removedIds.has(d.sourceId));
 assert(removedIds.size>0&&decisions.length-baseDecisions.length===removedIds.size,'functionalIncrementalRehearsalCohortMissing');
 const baseSelection={...selection,homebrewReviewDecisions:baseDecisions};
 const baseSelectionPath=path.join(temp,'selection-base.json'),beforePlan=path.join(temp,'input-base.json'),afterPlan=path.join(temp,'input-target.json');
 const base=path.join(temp,'review-base'),target=path.join(temp,'review-target'),update=path.join(temp,'incremental-package'),out=path.join(temp,'review-reconstructed');
 const durations={};
 const timed=(phase,fn)=>{observe(phase);const start=Date.now(),result=fn();durations[phase]=Date.now()-start;return result;};
 privateJson(baseSelectionPath,baseSelection);
 timed('incrementalInputPlans',()=>{
  for(const [s,p] of [[baseSelection,beforePlan],[selection,afterPlan]]){
   const plan=buildFunctionalInputPlan(main,brew,inventory,draft,s);
   assert(plan.rows.every(r=>JSON.parse(r.sourceId)[1]===null?r.disposition!=='excluded':r.disposition==='included'),'functionalIncrementalRehearsalScopeMismatch');
   privateJson(p,plan);
  }
 });
 timed('incrementalBaseBuild',()=>child('functional-convert.js',[mainDir,brewDir,draftPath,baseSelectionPath,base],2,'functionalIncrementalRehearsalBaseFailed'));
 timed('incrementalTargetBuild',()=>child('functional-convert.js',[mainDir,brewDir,draftPath,selectionPath,target],2,'functionalIncrementalRehearsalTargetFailed'));
 const a=read(path.join(base,'manifest.json')),b=read(path.join(target,'manifest.json')),baseHash=sha(fs.readFileSync(path.join(base,'manifest.json')));
 assert(a.validation.status==='stagingValid'&&b.validation.status==='stagingValid'&&b.counts.exportedItems>a.counts.exportedItems&&a.counts.selected===b.counts.selected,'functionalIncrementalRehearsalBuildMismatch');
 const pair=[mainDir,brewDir,mainDir,brewDir];
 const created=timed('incrementalCreate',()=>JSON.parse(child('functional-incremental-package.js',['create',beforePlan,base,afterPlan,target,update,...pair],0,'functionalIncrementalRehearsalCreateFailed')));
 assert(created.schemaVersion==='dnd-upstream-incremental-review-package.v3'&&created.summary.rebind>0&&created.before.manifest===a.fingerprint&&created.after.manifest===b.fingerprint&&created.summary.payload>0&&created.summary.reuse>0&&created.impact?.rawVerification==='snapshotBound','functionalIncrementalRehearsalContractMismatch');
 const applied=timed('incrementalApply',()=>JSON.parse(child('functional-incremental-package.js',['apply',beforePlan,base,afterPlan,update,out,...pair],0,'functionalIncrementalRehearsalApplyFailed')));
 assert(applied.packageFingerprint===created.fingerprint&&applied.manifestFingerprint===b.fingerprint&&applied.hashesVerified===true&&applied.inputBound===true&&applied.impactVerified===true&&applied.impact?.raw?.fingerprint===created.impact.raw.fingerprint&&applied.impact?.typed?.fingerprint===created.impact.typed.fingerprint&&applied.runtimeEligible===false,'functionalIncrementalRehearsalImpactMismatch');
 const compared=timed('incrementalByteComparison',()=>{
  const result=equalReviewBytes(target,out);
  assert(baseHash===sha(fs.readFileSync(path.join(base,'manifest.json'))),'functionalIncrementalRehearsalBaseChanged');
  for(const f of [...a.files,...a.referenceFiles])assert(sha(fs.readFileSync(path.join(base,f.file)))===f.sha256,'functionalIncrementalRehearsalBaseChanged');
  return result;
 });
 const payloadBytes=fs.readdirSync(update).reduce((n,f)=>n+fs.statSync(path.join(update,f)).size,0);
 return {manifest:b,summary:{sameUpstreamSnapshots:true,baseReviewSources:baseDecisions.length,targetReviewSources:decisions.length,baseItems:a.counts.exportedItems,targetItems:b.counts.exportedItems,baseReferences:a.counts.referenceRecords,targetReferences:b.counts.referenceRecords,package:created.summary,packageBytes:payloadBytes,reconstructed:compared,typed:created.impact.typed.summary,raw:created.impact.raw.summary,impactVerified:true,baseUnchanged:true,durationsMs:durations,complete:false,runtimeEligible:false}};
}
module.exports={rehearseIncremental,equalReviewBytes};
