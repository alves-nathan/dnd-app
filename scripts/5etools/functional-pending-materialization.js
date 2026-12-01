'use strict';
// Lossless private consultation evidence, never an approval, canonical pack or runtime alias.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const sealed=x=>{const {fingerprint,...body}=x;return digest(body)===fingerprint;};
const pending=new Set(['partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','mechanicalReferencePending']);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
// Shared exact value boundary for the stream and subsequent consultation.
function readPendingValue(r,snapshot,commit,readJson=()=>snapshot.readJson(r.path)){
 assert(snapshot&&snapshot.commit===commit&&snapshot.files.get(r.path)===r.blob,'functionalPendingMaterializationSnapshotMismatch');
 const json=readJson(),object=json!==null&&typeof json==='object'&&!Array.isArray(json);
 assert(object?Object.hasOwn(json,r.kind):r.kind==='$root','functionalPendingMaterializationCoordinateMismatch');
 const root=object?json[r.kind]:json;
 assert(Array.isArray(root)===r.rootArray&&(r.rootArray?Number.isSafeInteger(r.index)&&r.index>=0&&r.index<root.length:r.index===null),'functionalPendingMaterializationCoordinateMismatch');
 const value=r.rootArray?root[r.index]:root;
 assert(value!==undefined&&digest(value)===r.valueFingerprint,'functionalPendingMaterializationInputMismatch');
 return value;
}
function materializePending(plan,manifest,snapshots,reconciliation,write=()=>{},{observeRecord=()=>{}}={}){
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&sealed(plan)&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.executable===false&&manifest.runtimeEligible===false&&sealed(manifest)&&manifest.bindings.inputPlan===plan.fingerprint&&digest(manifest.commits)===digest(plan.commits),'functionalPendingMaterializationBindingMismatch');
 assert(reconciliation.schemaVersion==='dnd-upstream-identity-reconciliation.v1'&&reconciliation.approval===false&&reconciliation.executable===false&&sealed(reconciliation)&&reconciliation.bindings.inputPlan===plan.fingerprint&&reconciliation.bindings.manifest===manifest.fingerprint&&digest(reconciliation.commits)===digest(plan.commits),'functionalPendingMaterializationReconciliationMismatch');
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),evidence=new Map(reconciliation.rows.map(r=>[r.coordinate,r]));
 assert(ledger.size===manifest.ledger.length&&ledger.size===plan.rows.length&&evidence.size===reconciliation.rows.length,'functionalPendingMaterializationCoverageMismatch');
 const header={type:'header',schemaVersion:'dnd-upstream-private-pending-materialization.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,identityReconciliation:reconciliation.fingerprint},scope:'privatePendingConsultationEvidence',approval:false,complete:false,runtimeEligible:false,executable:false};
 const hash=createHash('sha256'),emit=v=>{const line=JSON.stringify(v)+'\n';hash.update(line);write(line);};
 emit(header);
 const byStatus=Object.create(null),byOrigin=Object.create(null),byIdentityEvidence=Object.create(null),seen=new Set();
 let rows=0,exactWithReviewOutput=0,lastFile,json;
 for(const r of plan.rows){
  const key=coord(r),l=ledger.get(key);
  assert(!seen.has(key)&&l&&l.sourceId===r.sourceId&&l.inputFingerprint===r.valueFingerprint&&l.lane===r.lane&&Array.isArray(l.outputs),'functionalPendingMaterializationLedgerMismatch');
  seen.add(key);
  if(r.disposition!=='included'||!pending.has(l.status)||l.outputs.length||l.referenceOutput)continue;
  const snapshot=snapshots[r.origin],fileKey=JSON.stringify([r.origin,r.path]);
  const value=readPendingValue(r,snapshot,plan.commits[r.origin],()=>{
   if(fileKey!==lastFile){json=snapshot.readJson(r.path);lastFile=fileKey;}
   return json;
  });
  const e=evidence.get(key);
  let identityEvidence;
  if(e){
   assert(e.sourceId===r.sourceId&&e.inputFingerprint===r.valueFingerprint&&e.blob===r.blob&&e.ledgerStatus===l.status,'functionalPendingMaterializationReconciliationMismatch');
   identityEvidence={status:e.status};
   if(e.status==='exactRawEquivalent'&&e.mainReviewOutput){
    const m=ledger.get(e.main?.coordinate);
    assert(m&&m.sourceId===e.main.sourceId&&m.inputFingerprint===r.valueFingerprint&&['convertedReview','partialReview'].includes(m.status)&&m.outputs.length===1&&digest(m.outputs[0])===digest(e.mainReviewOutput),'functionalPendingMaterializationReconciliationMismatch');
    identityEvidence.mainCoordinate=e.main.coordinate;identityEvidence.mainReviewOutput=e.mainReviewOutput;exactWithReviewOutput++;
   }
   bump(byIdentityEvidence,e.status);
  }
  const record={type:'record',coordinate:key,origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,sourceId:r.sourceId,lane:r.lane,attribution:r.attribution,inputFingerprint:r.valueFingerprint,status:l.status,pendingWork:l.pendingWork??[],...(identityEvidence?{identityEvidence}:{}),value};
  emit(record);observeRecord(record,r);
  rows++;bump(byStatus,l.status);bump(byOrigin,r.origin);
 }
 const summary={rows,byStatus,byOrigin,byIdentityEvidence,exactWithReviewOutput,sha256:hash.digest('hex'),complete:false,runtimeEligible:false};
 write(JSON.stringify({type:'footer',summary})+'\n');
 return summary;
}
function writePrivatePending(file,root,plan,manifest,snapshots,reconciliation,options){
 const parent=fs.realpathSync(path.dirname(path.resolve(file))),rel=path.relative(fs.realpathSync(root),parent);
 assert(rel&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)),'functionalPendingMaterializationOutsideRepository');
 const target=path.join(parent,path.basename(file)),fd=fs.openSync(target,'wx',0o600);
 let ok=false;
 try{
  const summary=materializePending(plan,manifest,snapshots,reconciliation,line=>{const bytes=Buffer.from(line);let offset=0;while(offset<bytes.length){const n=fs.writeSync(fd,bytes,offset,bytes.length-offset);assert(n>0,'functionalPendingMaterializationWriteFailed');offset+=n;}},options);
  fs.fsyncSync(fd);ok=true;return summary;
 }finally{try{fs.closeSync(fd);}finally{if(!ok)fs.unlinkSync(target);}}
}
module.exports={materializePending,writePrivatePending,readPendingValue};
