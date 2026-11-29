'use strict';
// Compare two separately generated, input-bound private review directories.
// Equality of review artifacts is not runtime build/semantic readiness.
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function compareReviewDirectories(left,right,plan){
 const a=fs.realpathSync(left),b=fs.realpathSync(right);
 assert(a!==b,'functionalReproductionSameDirectory');
 const first=verifyReviewDirectory(a,plan),second=verifyReviewDirectory(b,plan);
 assert(first.manifest.validation.status===second.manifest.validation.status,'functionalReproductionValidationMismatch');
 assert(first.manifest.fingerprint===second.manifest.fingerprint,'functionalReproductionManifestMismatch');
 const files=['manifest.json',...first.manifest.files.map(f=>f.file),...first.manifest.referenceFiles.map(f=>f.file)].sort();
 let bytes=0;
 for(const file of files){
  const x=fs.readFileSync(path.join(a,file)),y=fs.readFileSync(path.join(b,file));
  assert(x.equals(y),'functionalReproductionByteMismatch');bytes+=x.length;
 }
 assert(first.report.fingerprint===second.report.fingerprint&&first.dependencies.fingerprint===second.dependencies.fingerprint,'functionalReproductionReportMismatch');
 const body={schemaVersion:'dnd-upstream-review-reproduction.v1',commits:plan.commits,inputPlan:plan.fingerprint,manifest:first.manifest.fingerprint,pending:first.report.fingerprint,typedDependencies:first.dependencies.fingerprint,files:files.length,bytes,identicalBytes:true,scope:'privateReviewArtifactsOnly',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={compareReviewDirectories};
