'use strict';
// Reconcile exact physical observations, not source approvals or runtime aliases.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const validSeal=x=>{const {fingerprint,...body}=x;return digest(body)===fingerprint;};
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function buildIdentityReconciliation(plan,manifest,snapshots,worksheet){
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&validSeal(plan)&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.runtimeEligible===false&&manifest.executable===false&&validSeal(manifest)&&manifest.bindings.inputPlan===plan.fingerprint&&digest(manifest.commits)===digest(plan.commits),'functionalIdentityReconciliationBindingMismatch');
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.executable===false&&worksheet.corpusFingerprint===plan.bindings.corpus&&digest(worksheet.commits)===digest(plan.commits)&&validSeal(worksheet),'functionalIdentityReconciliationWorksheetMismatch');
 const pending=new Map(),seen=new Set();
 for(const c of worksheet.candidates){
  const [origin,code]=JSON.parse(c.selectionId);
  assert(origin==='homebrew'&&norm(code)&&!seen.has(c.selectionId)&&['reviewRequired','identityPending'].includes(c.status),'functionalIdentityReconciliationCandidateMismatch');
  seen.add(c.selectionId);
  if(c.status==='identityPending')pending.set(c.selectionId,c);
 }
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 assert(ledger.size===manifest.ledger.length&&ledger.size===plan.rows.length,'functionalIdentityReconciliationCoverageMismatch');
 const codes=new Set([...pending.keys()].map(k=>norm(JSON.parse(k)[1]))),main=new Map(),rows=[],sourceCounts=new Map();
 const root=r=>r.rootArray===true&&Number.isSafeInteger(r.index)&&r.index>=0&&['resolverEntity','unscannedEntity'].includes(r.lane)&&r.attribution==='explicitRecord';
 let lastFile,json;
 function read(r){
  const snap=snapshots[r.origin],k=JSON.stringify([r.origin,r.path]);
  assert(snap&&snap.commit===plan.commits[r.origin]&&snap.files.get(r.path)===r.blob,'functionalIdentityReconciliationSnapshotMismatch');
  if(k!==lastFile){json=snap.readJson(r.path);lastFile=k;}
  const v=json?.[r.kind]?.[r.index];
  assert(v!==undefined&&digest(v)===r.valueFingerprint,'functionalIdentityReconciliationInputMismatch');
  return v;
 }
 function identityOf(r){
  const v=read(r),literal=x=>typeof x==='string'&&x.trim()?x:null,source=literal(v?.source)||(r.kind==='magicvariant'?literal(v?.inherits?.source):null);
  assert(source===JSON.parse(r.sourceId)[1],'functionalIdentityReconciliationSourceMismatch');
  try{return identity(r.kind,v,{allowUnnamedSubrace:r.origin==='main'});}
  catch(e){if(!['invalidIdentity','invalidEntity'].includes(e?.code))throw e;return null;}
 }
 function link(r,l){return {coordinate:coordinate(r),sourceId:r.sourceId,blob:r.blob,inputFingerprint:r.valueFingerprint,disposition:r.disposition,ledgerStatus:l.status};}
 for(const r of plan.rows){
  const l=ledger.get(coordinate(r));
  assert(l&&l.sourceId===r.sourceId&&l.inputFingerprint===r.valueFingerprint&&l.lane===r.lane,'functionalIdentityReconciliationLedgerMismatch');
  if(r.origin!=='main'||!root(r)||!codes.has(norm(JSON.parse(r.sourceId)[1])))continue;
  const key=identityOf(r);if(!key)continue;
  const list=main.get(key)||[];list.push({r,l});main.set(key,list);
 }
 const byStatus=Object.create(null);
 for(const r of plan.rows){
  if(r.origin!=='homebrew'||r.disposition!=='included'||!pending.has(r.sourceId))continue;
  const l=ledger.get(coordinate(r)),base=link(r,l);
  assert(!r.homebrewReview&&l.status==='homebrewPending'&&!l.outputs.length&&!l.referenceOutput,'functionalIdentityReconciliationPendingMismatch');
  const entry={...base,status:'notComparableRoot',sourceReasons:pending.get(r.sourceId).reasons};
  if(root(r)){
   const key=identityOf(r),matches=key?main.get(key)||[]:[];
   if(!key)entry.status='invalidIdentity';
   else if(!matches.length)entry.status='noMainIdentity';
   else if(matches.length!==1)entry.status='ambiguousMainIdentity';
   else{
    const {r:m,l:ml}=matches[0];entry.main=link(m,ml);
    if(r.valueFingerprint!==m.valueFingerprint)entry.status='differentRawContent';
    else if(m.disposition!=='included')entry.status='exactRawMainNotSelected';
    else{
     entry.status='exactRawEquivalent';
     // Do not alias versions, templates or one-to-many output groups.
     if(manifest.validation?.status==='stagingValid'&&['convertedReview','partialReview'].includes(ml.status)&&ml.outputs.length===1&&!ml.outputs[0].versionOrigin&&!m.versions?.length&&m.kind!=='magicvariant'){
      entry.mainReviewOutput={...ml.outputs[0]};
     }
    }
   }
  }
  bump(byStatus,entry.status);
  const counts=sourceCounts.get(r.sourceId)||Object.create(null);bump(counts,entry.status);sourceCounts.set(r.sourceId,counts);
  rows.push(entry);
 }
 rows.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 const sources=[...pending.keys()].sort(cmp).map(sourceId=>({sourceId,reasons:pending.get(sourceId).reasons,counts:sourceCounts.get(sourceId)||{}}));
 const body={schemaVersion:'dnd-upstream-identity-reconciliation.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,worksheet:worksheet.fingerprint},summary:{pendingSources:pending.size,observedSources:sourceCounts.size,rows:rows.length,byStatus,exactWithReviewOutput:rows.filter(r=>r.mainReviewOutput).length},sources,rows,scope:'privateCrossOriginRawEquivalenceEvidenceOnly',identityMigration:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildIdentityReconciliation};
