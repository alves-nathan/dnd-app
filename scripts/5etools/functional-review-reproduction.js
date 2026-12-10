'use strict';
// Compare two separately generated, input-bound private review directories.
// Equality of review artifacts is not runtime build/semantic readiness.
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function compareReviewDirectories(left,right,plan,{snapshots}={}){
 const a=fs.realpathSync(left),b=fs.realpathSync(right);
 assert(a!==b,'functionalReproductionSameDirectory');
 const first=verifyReviewDirectory(a,plan,{snapshots}),second=verifyReviewDirectory(b,plan,{snapshots});
 assert(first.manifest.validation.status===second.manifest.validation.status,'functionalReproductionValidationMismatch');
 assert(first.manifest.fingerprint===second.manifest.fingerprint,'functionalReproductionManifestMismatch');
 const files=['manifest.json',...first.manifest.files.map(f=>f.file),...first.manifest.referenceFiles.map(f=>f.file)].sort();
 let bytes=0;
 for(const file of files){
  const x=fs.readFileSync(path.join(a,file)),y=fs.readFileSync(path.join(b,file));
  assert(x.equals(y),'functionalReproductionByteMismatch');bytes+=x.length;
 }
 assert(first.report.fingerprint===second.report.fingerprint&&first.dependencies.fingerprint===second.dependencies.fingerprint,'functionalReproductionReportMismatch');
 if(snapshots)assert(first.rawDependencies.fingerprint===second.rawDependencies.fingerprint,'functionalReproductionRawReportMismatch');
 const body={schemaVersion:'dnd-upstream-review-reproduction.v1',commits:plan.commits,inputPlan:plan.fingerprint,manifest:first.manifest.fingerprint,pending:first.report.fingerprint,typedDependencies:first.dependencies.fingerprint,...(snapshots?{rawDependencies:first.rawDependencies.fingerprint}:{}),files:files.length,bytes,identicalBytes:true,scope:'privateReviewArtifactsOnly',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function run(args){
 assert(args.length===7,'functionalReproductionUsageInvalid');
 const [mainDir,brewDir,draftPath,selectionPath,left,right,out]=args,root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const {openSnapshot,buildInventory}=require('./inventory'),{verifyPinnedInputs}=require('./functional-corpus'),{buildFunctionalInputPlan}=require('./functional-input-plan'),{privateOutput}=require('./functional-homebrew-review-workflow'),{execFileSync}=require('node:child_process');
 const main=openSnapshot(mainDir,lock.main.commit),brew=openSnapshot(brewDir,lock.homebrew.commit);verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalReproductionApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const plan=buildFunctionalInputPlan(main,brew,buildInventory(main,brew,lock.asOf),draft,doc.selection??doc);
 const result=compareReviewDirectories(left,right,plan,{snapshots:{main,homebrew:brew}});
 privateOutput(out,root,result);console.log(JSON.stringify(result));
}
module.exports={compareReviewDirectories};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalReproductionFailed');process.exitCode=1;}}
