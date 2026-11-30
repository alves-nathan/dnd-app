'use strict';
// Private file-level review update. No active catalog or database mutation.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {digest}=require('./integrated-review');
const {verifyReviewDirectory}=require('./functional-review-readback');
const {buildIncrementalReviewDelta}=require('./functional-incremental-review-delta');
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
function packageContract(beforePlan,beforeManifest,afterPlan,afterManifest,targetBytes){
 const delta=buildIncrementalReviewDelta(beforePlan,beforeManifest,afterPlan,afterManifest);
 assert(['stagingValid','noOutputs'].includes(beforeManifest.validation.status)&&['stagingValid','noOutputs'].includes(afterManifest.validation.status),'functionalIncrementalPackageStagingBlocked');
 const a=fileIndex(beforeManifest),b=fileIndex(afterManifest);
 const files=[...b].sort(([x],[y])=>cmp(x,y)).map(([file,sha256])=>({file,sha256,operation:a.get(file)===sha256?'reuse':'payload'}));
 const removed=[...a.keys()].filter(f=>!b.has(f)).sort(cmp);
 return seal({schemaVersion:'dnd-upstream-incremental-review-package.v1',before:delta.before,after:delta.after,deltaFingerprint:delta.fingerprint,targetManifestSha256:sha(targetBytes),files,removed,summary:{reuse:files.filter(f=>f.operation==='reuse').length,payload:files.filter(f=>f.operation==='payload').length,removed:removed.length,targetFiles:files.length},scope:'privateReviewFileUpdateOnly',identityMigration:'notEstablished',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
function createIncrementalPackage(beforePlan,beforeDir,afterPlan,afterDir,out,root){
 const a=verifyReviewDirectory(beforeDir,beforePlan),b=verifyReviewDirectory(afterDir,afterPlan);
 const targetBytes=readFile(afterDir,'manifest.json');
 assert(digest(JSON.parse(targetBytes.toString('utf8')))===digest(b.manifest),'functionalIncrementalPackageTargetChanged');
 const contract=packageContract(beforePlan,a.manifest,afterPlan,b.manifest,targetBytes);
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
function applyIncrementalPackage(beforePlan,beforeDir,afterPlan,packageDir,out,root){
 const st=fs.lstatSync(packageDir);
 assert(st.isDirectory()&&!st.isSymbolicLink(),'functionalIncrementalPackageDirectoryInvalid');
 const a=verifyReviewDirectory(beforeDir,beforePlan);
 const contract=JSON.parse(readFile(packageDir,'update.json').toString('utf8'));
 const targetBytes=readFile(packageDir,'target-manifest.json'),target=JSON.parse(targetBytes.toString('utf8'));
 const expected=packageContract(beforePlan,a.manifest,afterPlan,target,targetBytes);
 assert(digest(contract)===digest(expected),'functionalIncrementalPackageBindingMismatch');
 const expectedFiles=new Set(['update.json','target-manifest.json',...expected.files.filter(f=>f.operation==='payload').map(f=>f.file)]);
 const actual=fs.readdirSync(packageDir);
 assert(actual.length===expectedFiles.size&&actual.every(f=>expectedFiles.has(f)),'functionalIncrementalPackageUnexpectedFile');
 const dir=privateDir(out,root,[beforeDir,packageDir]);
 try{
  for(const f of expected.files){
   const bytes=readFile(f.operation==='reuse'?beforeDir:packageDir,f.file);
   assert(sha(bytes)===f.sha256,'functionalIncrementalPackageHashMismatch');
   write(dir,f.file,bytes);
  }
  write(dir,'manifest.json',targetBytes);
  const verified=verifyReviewDirectory(dir,afterPlan,{expectedFingerprint:target.fingerprint});
  assert(verified.dependencies.manifestFingerprint===target.fingerprint,'functionalIncrementalPackageReadbackMismatch');
  return {packageFingerprint:expected.fingerprint,manifestFingerprint:verified.manifest.fingerprint,summary:expected.summary,hashesVerified:true,inputBound:true,runtimeEligible:false,executable:false};
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
}
function publicSummary(p){return {schemaVersion:p.schemaVersion,before:p.before,after:p.after,deltaFingerprint:p.deltaFingerprint,summary:p.summary,fingerprint:p.fingerprint,complete:false,runtimeEligible:false,executable:false};}
function run(args){
 assert(args.length===6&&['create','apply'].includes(args[0]),'functionalIncrementalPackageUsageInvalid');
 const [mode,beforePlan,beforeDir,afterPlan,source,out]=args,root=path.resolve(__dirname,'../..'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const a=read(beforePlan),b=read(afterPlan);
 const result=mode==='create'?publicSummary(createIncrementalPackage(a,beforeDir,b,source,out,root)):applyIncrementalPackage(a,beforeDir,b,source,out,root);
 console.log(JSON.stringify(result));
}
module.exports={createIncrementalPackage,applyIncrementalPackage,publicSummary};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalIncrementalPackageFailed');process.exitCode=1;}}
