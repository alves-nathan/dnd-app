'use strict';
// Private file-level review update. No active catalog or database mutation.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const {buildIncrementalReviewDelta}=require('./functional-incremental-review-delta');
const {buildIncrementalDependencyImpact}=require('./functional-incremental-dependency-impact');
const {buildRawIncrementalImpact}=require('./functional-incremental-raw-impact');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sha=b=>createHash('sha256').update(b).digest('hex');
const seal=b=>({...b,fingerprint:digest(b)});
const safeName=f=>typeof f==='string'&&/^(?:pack-[a-f0-9]{64}\.v3|reference-[a-f0-9]{64})\.json$/.test(f);
function readFile(dir,name){
 const p=path.join(dir,name),s=fs.lstatSync(p);
 assert(s.isFile()&&!s.isSymbolicLink(),'functionalIncrementalPackageFileInvalid');
 return fs.readFileSync(p);
}
function privateDir(out,root,inputs){
 const parent=fs.realpathSync(path.dirname(path.resolve(out))),repo=fs.realpathSync(root),dir=path.join(parent,path.basename(out));
 const rel=path.relative(repo,dir);
 assert(rel&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)),'functionalIncrementalPackageOutputMustBeOutsideRepository');
 for(const input of inputs){
  const relative=path.relative(fs.realpathSync(input),dir);
  assert(relative&&(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)),'functionalIncrementalPackageOutputOverlapsInput');
 }
 fs.mkdirSync(dir,{mode:0o700});
 return dir;
}
function write(dir,name,bytes){fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx',mode:0o600});}
function fileIndex(m){
 const result=new Map();
 for(const f of [...m.files,...m.referenceFiles]){
  assert(safeName(f.file)&&/^[a-f0-9]{64}$/.test(f.sha256)&&!result.has(f.file),'functionalIncrementalPackageManifestFileInvalid');
  result.set(f.file,f.sha256);
 }
 return result;
}
function impactContract(beforePlan,before,afterPlan,after){
 const typed=buildIncrementalDependencyImpact(beforePlan,before.manifest,before.dependencies,afterPlan,after.manifest,after.dependencies);
 assert(!!before.rawDependencies===!!after.rawDependencies,'functionalIncrementalPackageRawPairRequired');
 const raw=before.rawDependencies?buildRawIncrementalImpact(beforePlan,before.manifest,before.dependencies,before.rawDependencies,afterPlan,after.manifest,after.dependencies,after.rawDependencies):null;
 return {typed:{fingerprint:typed.fingerprint,bindings:typed.bindings,summary:typed.summary},raw:raw?{fingerprint:raw.fingerprint,bindings:raw.bindings,summary:raw.summary}:null,rawVerification:raw?'snapshotBound':'notEstablished',semanticClosure:'notEstablished'};
}
function snapshotPair(options){
 const {beforeSnapshots,afterSnapshots}=options;
 assert(!!beforeSnapshots===!!afterSnapshots,'functionalIncrementalPackageRawPairRequired');
 return {beforeSnapshots,afterSnapshots};
}
// Only regenerate the known envelope of a previously verified reference
// pack. Records, provenance, source, usage and activation are untouched.
// A matching target byte hash is required; otherwise transport full bytes.
function rebindReference(dir,file,baseHash,afterPlan){
 const bytes=readFile(dir,file);
 assert(sha(bytes)===baseHash,'functionalIncrementalPackageHashMismatch');
 const {fingerprint,...body}=JSON.parse(bytes.toString('utf8'));
 assert(digest(body)===fingerprint&&body.runtimeEligible===false&&body.activation==='review-required'&&Array.isArray(body.records),'functionalIncrementalPackageReferenceInvalid');
 const rebound={...body,commits:afterPlan.commits,bindings:{inputPlan:afterPlan.fingerprint,scope:afterPlan.bindings.scope}};
 return Buffer.from(JSON.stringify(seal(rebound),null,2)+'\n','utf8');
}
function packageContract(beforePlan,beforeManifest,afterPlan,afterManifest,targetBytes,impact,{rebindFrom}={}){
 const delta=buildIncrementalReviewDelta(beforePlan,beforeManifest,afterPlan,afterManifest);
 assert(['stagingValid','noOutputs'].includes(beforeManifest.validation.status)&&['stagingValid','noOutputs'].includes(afterManifest.validation.status),'functionalIncrementalPackageStagingBlocked');
 const a=fileIndex(beforeManifest),b=fileIndex(afterManifest);
 const files=[...b].sort(([x],[y])=>cmp(x,y)).map(([file,sha256])=>{
  const baseHash=a.get(file);
  let operation=baseHash===sha256?'reuse':'payload';
  if(operation==='payload'&&rebindFrom&&baseHash&&file.startsWith('reference-')&&sha(rebindReference(rebindFrom,file,baseHash,afterPlan))===sha256)operation='rebind';
  return {file,sha256,operation};
 });
 const removed=[...a.keys()].filter(f=>!b.has(f)).sort(cmp);
 return seal({schemaVersion:rebindFrom?'dnd-upstream-incremental-review-package.v3':impact?'dnd-upstream-incremental-review-package.v2':'dnd-upstream-incremental-review-package.v1',...(impact?{impact}:{}),before:delta.before,after:delta.after,deltaFingerprint:delta.fingerprint,targetManifestSha256:sha(targetBytes),files,removed,summary:{reuse:files.filter(f=>f.operation==='reuse').length,...(rebindFrom?{rebind:files.filter(f=>f.operation==='rebind').length}:{}),payload:files.filter(f=>f.operation==='payload').length,removed:removed.length,targetFiles:files.length},scope:'privateReviewFileUpdateOnly',identityMigration:'notEstablished',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
function createIncrementalPackage(beforePlan,beforeDir,afterPlan,afterDir,out,root,options={}){
 const {beforeSnapshots,afterSnapshots}=snapshotPair(options);
 const a=verifyReviewDirectory(beforeDir,beforePlan,{snapshots:beforeSnapshots}),b=verifyReviewDirectory(afterDir,afterPlan,{snapshots:afterSnapshots});
 const targetBytes=readFile(afterDir,'manifest.json');
 assert(digest(JSON.parse(targetBytes.toString('utf8')))===digest(b.manifest),'functionalIncrementalPackageTargetChanged');
 const contract=packageContract(beforePlan,a.manifest,afterPlan,b.manifest,targetBytes,impactContract(beforePlan,a,afterPlan,b),{rebindFrom:beforeDir});
 const dir=privateDir(out,root,[beforeDir,afterDir]);
 try{
  for(const f of contract.files.filter(f=>f.operation==='payload')){
   const raw=readFile(afterDir,f.file);
   assert(sha(raw)===f.sha256,'functionalIncrementalPackageHashMismatch');
   write(dir,f.file,raw);
  }
  write(dir,'target-manifest.json',targetBytes);
  write(dir,'update.json',JSON.stringify(contract,null,2)+'\n');
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
 return contract;
}
function applyIncrementalPackage(beforePlan,beforeDir,afterPlan,packageDir,out,root,options={}){
 const {beforeSnapshots,afterSnapshots}=snapshotPair(options);
 const st=fs.lstatSync(packageDir);
 assert(st.isDirectory()&&!st.isSymbolicLink(),'functionalIncrementalPackageDirectoryInvalid');
 const a=verifyReviewDirectory(beforeDir,beforePlan,{snapshots:beforeSnapshots});
 const contract=JSON.parse(readFile(packageDir,'update.json').toString('utf8'));
 const targetBytes=readFile(packageDir,'target-manifest.json'),target=JSON.parse(targetBytes.toString('utf8'));
 const rebound=contract.schemaVersion==='dnd-upstream-incremental-review-package.v3';
 const modern=rebound||contract.schemaVersion==='dnd-upstream-incremental-review-package.v2';
 assert(modern||contract.schemaVersion==='dnd-upstream-incremental-review-package.v1','functionalIncrementalPackageBindingMismatch');
 if(modern){
  assert(contract.impact&&contract.impact.rawVerification===(beforeSnapshots?'snapshotBound':'notEstablished'),'functionalIncrementalPackageRawPairRequired');
  assert(contract.impact.typed?.bindings?.beforeTypedDependencies===a.dependencies.fingerprint,'functionalIncrementalPackageImpactBindingMismatch');
 }else assert(!beforeSnapshots,'functionalIncrementalPackageLegacyImpactUnavailable');
 // Verify file contract before writing; the impact is independently
 // recomputed after reconstructing and reading the target.
 const expected=packageContract(beforePlan,a.manifest,afterPlan,target,targetBytes,modern?contract.impact:undefined,{rebindFrom:rebound?beforeDir:undefined});
 assert(digest(contract)===digest(expected),'functionalIncrementalPackageBindingMismatch');
 const expectedFiles=new Set(['update.json','target-manifest.json',...expected.files.filter(f=>f.operation==='payload').map(f=>f.file)]);
 const actual=fs.readdirSync(packageDir);
 assert(actual.length===expectedFiles.size&&actual.every(f=>expectedFiles.has(f)),'functionalIncrementalPackageUnexpectedFile');
 const dir=privateDir(out,root,[beforeDir,packageDir]);
 try{
  const baseFiles=fileIndex(a.manifest);
  for(const f of expected.files){
   const bytes=f.operation==='rebind'?rebindReference(beforeDir,f.file,baseFiles.get(f.file),afterPlan):readFile(f.operation==='reuse'?beforeDir:packageDir,f.file);
   assert(sha(bytes)===f.sha256,'functionalIncrementalPackageHashMismatch');
   write(dir,f.file,bytes);
  }
  write(dir,'manifest.json',targetBytes);
  const verified=verifyReviewDirectory(dir,afterPlan,{expectedFingerprint:target.fingerprint,snapshots:afterSnapshots});
  assert(verified.dependencies.manifestFingerprint===target.fingerprint,'functionalIncrementalPackageReadbackMismatch');
  const impact=modern?impactContract(beforePlan,a,afterPlan,verified):null;
  if(modern)assert(digest(impact)===digest(contract.impact),'functionalIncrementalPackageImpactMismatch');
  return {packageFingerprint:expected.fingerprint,manifestFingerprint:verified.manifest.fingerprint,summary:expected.summary,...(impact?{impact,impactVerified:true}:{impactVerified:false}),hashesVerified:true,inputBound:true,runtimeEligible:false,executable:false};
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
function publicSummary(p){return {schemaVersion:p.schemaVersion,before:p.before,after:p.after,deltaFingerprint:p.deltaFingerprint,summary:p.summary,...(p.impact?{impact:p.impact}:{}),fingerprint:p.fingerprint,complete:false,runtimeEligible:false,executable:false};}
function run(args){
 assert([6,10].includes(args.length)&&['create','apply'].includes(args[0]),'functionalIncrementalPackageUsageInvalid');
 const [mode,beforePlan,beforeDir,afterPlan,source,out]=args,root=path.resolve(__dirname,'../..'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const a=read(beforePlan),b=read(afterPlan);
 const options={};
 if(args.length===10){
  const {openSnapshot}=require('./inventory');
  options.beforeSnapshots={main:openSnapshot(args[6],a.commits.main,{batchJson:true}),homebrew:openSnapshot(args[7],a.commits.homebrew,{batchJson:true})};
  options.afterSnapshots={main:openSnapshot(args[8],b.commits.main,{batchJson:true}),homebrew:openSnapshot(args[9],b.commits.homebrew,{batchJson:true})};
 }
 const result=mode==='create'?publicSummary(createIncrementalPackage(a,beforeDir,b,source,out,root,options)):applyIncrementalPackage(a,beforeDir,b,source,out,root,options);
 console.log(JSON.stringify(result));
}
module.exports={createIncrementalPackage,applyIncrementalPackage,publicSummary};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalIncrementalPackageFailed');process.exitCode=1;}}
