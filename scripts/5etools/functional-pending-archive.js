'use strict';
// Private, snapshot-independent reopening of an already verified export.
// Requires the original bound plan, manifest, reconciliation and expected
// materialization summary. Not a signature, runtime store or approval.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {digest}=require('./integrated-review');
const {indexMetadata,queryIndex}=require('./functional-pending-consultation');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const sha=b=>createHash('sha256').update(b).digest('hex');
const sealed=v=>{const {fingerprint,...body}=v;return digest(body)===fingerprint;};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const pending=new Set(['partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','mechanicalReferencePending']);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function privatePath(file,root){
 const parent=fs.realpathSync(path.dirname(path.resolve(file))),rel=path.relative(fs.realpathSync(root),parent);
 assert(rel&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)),'functionalPendingArchiveOutsideRepository');
 return path.join(parent,path.basename(file));
}
function openRegular(file){
 const before=fs.lstatSync(file);
 assert(before.isFile()&&!before.isSymbolicLink(),'functionalPendingArchiveFileInvalid');
 const fd=fs.openSync(file,'r');
 try{
  const after=fs.fstatSync(fd);
  assert(after.isFile()&&after.dev===before.dev&&after.ino===before.ino,'functionalPendingArchiveFileInvalid');
  return fd;
 }catch(e){fs.closeSync(fd);throw e;}
}
// Stream in bounded chunks, retaining at most a single raw record. Offsets
// refer to bytes (not UTF-16 indices), including the terminating newline.
function scanLines(fd,visit){
 const chunk=Buffer.allocUnsafe(64*1024);let parts=[],offset=0;
 for(;;){
  const n=fs.readSync(fd,chunk,0,chunk.length,null);if(!n)break;
  let from=0;
  while(from<n){
   const end=chunk.indexOf(10,from);
   if(end<0||end>=n){parts.push(Buffer.from(chunk.subarray(from,n)));break;}
   parts.push(Buffer.from(chunk.subarray(from,end+1)));
   const line=Buffer.concat(parts);parts=[];visit(line,offset);offset+=line.length;from=end+1;
  }
 }
 assert(!parts.length,'functionalPendingArchiveTruncated');
 return offset;
}
function parse(line){
 try{
  const value=JSON.parse(line.toString('utf8'));
  assert(Buffer.from(JSON.stringify(value)+'\n').equals(line),'functionalPendingArchiveEncodingInvalid');
  return value;
 }catch{throw Error('functionalPendingArchiveEncodingInvalid');}
}
function openPendingArchive(file,root,plan,manifest,reconciliation,expected){
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&sealed(plan)&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.executable===false&&manifest.runtimeEligible===false&&sealed(manifest)&&manifest.bindings.inputPlan===plan.fingerprint&&digest(manifest.commits)===digest(plan.commits),'functionalPendingArchiveBindingMismatch');
 assert(reconciliation.schemaVersion==='dnd-upstream-identity-reconciliation.v1'&&reconciliation.approval===false&&reconciliation.executable===false&&sealed(reconciliation)&&reconciliation.bindings.inputPlan===plan.fingerprint&&reconciliation.bindings.manifest===manifest.fingerprint&&digest(reconciliation.commits)===digest(plan.commits),'functionalPendingArchiveBindingMismatch');
 assert(expected&&/^[a-f0-9]{64}$/.test(expected.sha256)&&expected.complete===false&&expected.runtimeEligible===false,'functionalPendingArchiveExpectedInvalid');
 const expectedSummary=JSON.parse(JSON.stringify(expected)),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),evidence=new Map(reconciliation.rows.map(r=>[r.coordinate,r])),seen=new Set(),ordered=[];
 assert(ledger.size===manifest.ledger.length&&ledger.size===plan.rows.length&&evidence.size===reconciliation.rows.length,'functionalPendingArchiveCoverageMismatch');
 for(const r of plan.rows){
  const k=coord(r),l=ledger.get(k);
  assert(!seen.has(k)&&l&&l.sourceId===r.sourceId&&l.inputFingerprint===r.valueFingerprint&&l.lane===r.lane&&Array.isArray(l.outputs),'functionalPendingArchiveLedgerMismatch');seen.add(k);
  if(r.disposition==='included'&&pending.has(l.status)&&!l.outputs.length&&!l.referenceOutput)ordered.push({r,l,k});
 }
 const header={type:'header',schemaVersion:'dnd-upstream-private-pending-materialization.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,identityReconciliation:reconciliation.fingerprint},scope:'privatePendingConsultationEvidence',approval:false,complete:false,runtimeEligible:false,executable:false};
 const target=privatePath(file,root),fd=openRegular(target),entries=[],byCoordinate=new Map(),hash=createHash('sha256'),byStatus=Object.create(null),byOrigin=Object.create(null),byIdentityEvidence=Object.create(null);
 let headerSeen=false,footerSeen=false,exactWithReviewOutput=0,fileSize;
 try{
  fileSize=scanLines(fd,(line,offset)=>{
   assert(!footerSeen,'functionalPendingArchiveTrailingData');
   const v=parse(line);
   if(!headerSeen){assert(digest(v)===digest(header),'functionalPendingArchiveHeaderMismatch');headerSeen=true;hash.update(line);return;}
   if(v.type==='footer'){
    const summary={rows:entries.length,byStatus,byOrigin,byIdentityEvidence,exactWithReviewOutput,sha256:hash.digest('hex'),complete:false,runtimeEligible:false};
    assert(entries.length===ordered.length&&digest(v)===digest({type:'footer',summary})&&digest(summary)===digest(expectedSummary),'functionalPendingArchiveFooterMismatch');
    footerSeen=true;return;
   }
   const next=ordered[entries.length];
   assert(next&&v.type==='record'&&Object.hasOwn(v,'value'),'functionalPendingArchiveRecordMismatch');
   const {r,l,k}=next,e=evidence.get(k);let identityEvidence;
   if(e){
    assert(e.sourceId===r.sourceId&&e.inputFingerprint===r.valueFingerprint&&e.blob===r.blob&&e.ledgerStatus===l.status,'functionalPendingArchiveRecordMismatch');
    identityEvidence={status:e.status};
    if(e.status==='exactRawEquivalent'&&e.mainReviewOutput){
     const m=ledger.get(e.main?.coordinate);
     assert(m&&m.sourceId===e.main.sourceId&&m.inputFingerprint===r.valueFingerprint&&['convertedReview','partialReview'].includes(m.status)&&m.outputs.length===1&&digest(m.outputs[0])===digest(e.mainReviewOutput),'functionalPendingArchiveRecordMismatch');
     identityEvidence.mainCoordinate=e.main.coordinate;identityEvidence.mainReviewOutput=e.mainReviewOutput;exactWithReviewOutput++;
    }
    bump(byIdentityEvidence,e.status);
   }
   const {value,...metadata}=v,expectedMetadata={type:'record',coordinate:k,origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,sourceId:r.sourceId,lane:r.lane,attribution:r.attribution,inputFingerprint:r.valueFingerprint,status:l.status,pendingWork:l.pendingWork??[],...(identityEvidence?{identityEvidence}:{})};
   assert(digest(metadata)===digest(expectedMetadata)&&digest(value)===r.valueFingerprint,'functionalPendingArchiveRecordMismatch');
   const entry={...indexMetadata(v),offset,length:line.length,sha256:sha(line)};
   entries.push(entry);byCoordinate.set(k,entry);bump(byStatus,l.status);bump(byOrigin,r.origin);hash.update(line);
  });
  assert(headerSeen&&footerSeen&&fs.fstatSync(fd).size===fileSize,'functionalPendingArchiveTruncated');
 }finally{fs.closeSync(fd);}
 return {materialization:expectedSummary,summary:{indexedRows:entries.length,scope:'privatePersistedReviewEvidenceOnly',approval:false,complete:false,runtimeEligible:false,executable:false},...queryIndex(entries,byCoordinate,e=>{
  const handle=openRegular(target);
  try{
   assert(fs.fstatSync(handle).size===fileSize,'functionalPendingArchiveChanged');
   const bytes=Buffer.allocUnsafe(e.length);let n=0;
   while(n<bytes.length){const count=fs.readSync(handle,bytes,n,bytes.length-n,e.offset+n);assert(count>0,'functionalPendingArchiveChanged');n+=count;}
   assert(sha(bytes)===e.sha256,'functionalPendingArchiveChanged');
   return parse(bytes).value;
  }finally{fs.closeSync(handle);}
 })};
}
// The CLI exposes aggregate stdout only. Search terms, coordinates and
// results are supplied/written as private JSON files, never log payloads.
function readPrivateJson(file,root){
 const fd=openRegular(privatePath(file,root));
 try{return JSON.parse(fs.readFileSync(fd,'utf8'));}finally{fs.closeSync(fd);}
}
function runPendingArchive(args,root=path.resolve(__dirname,'../..')){
 const [mode,file,manifestFile,sidecarFile,queryFile,out]=args;
 assert(mode==='verify'&&args.length===4||['search','get'].includes(mode)&&args.length===6,'functionalPendingArchiveUsageInvalid');
 const manifest=readPrivateJson(manifestFile,root),sidecar=readPrivateJson(sidecarFile,root);
 assert(sidecar?.inputPlan&&sidecar.identityReconciliation&&sidecar.pendingMaterialization,'functionalPendingArchiveSidecarInvalid');
 const archive=openPendingArchive(file,root,sidecar.inputPlan,manifest,sidecar.identityReconciliation,sidecar.pendingMaterialization);
 const aggregate={mode,indexedRows:archive.summary.indexedRows,materializationSha256:archive.materialization.sha256,verified:true,approval:false,complete:false,runtimeEligible:false,executable:false};
 if(mode==='verify')return aggregate;
 const q=readPrivateJson(queryFile,root);
 assert(q&&typeof q==='object'&&!Array.isArray(q),'functionalPendingArchiveQueryInvalid');
 let result;
 if(mode==='search'){
  assert(Object.keys(q).every(k=>['query','sourceId','kind','status','origin','limit','offset'].includes(k)),'functionalPendingArchiveQueryInvalid');
  result=archive.search(q);aggregate.matches=result.total;aggregate.returned=result.results.length;
 }else{
  assert(Object.keys(q).length===1&&typeof q.coordinate==='string','functionalPendingArchiveQueryInvalid');
  const record=archive.get(q.coordinate);
  result={record,approval:false,runtimeEligible:false,executable:false};aggregate.returned=record?1:0;
 }
 require('./functional-homebrew-review-workflow').privateOutput(out,root,result);
 return aggregate;
}
module.exports={openPendingArchive,runPendingArchive};
if(require.main===module){try{console.log(JSON.stringify(runPendingArchive(process.argv.slice(2))));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalPendingArchiveFailed');process.exitCode=1;}}
