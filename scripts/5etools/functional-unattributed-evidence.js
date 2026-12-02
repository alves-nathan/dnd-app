'use strict';
// Private attribution evidence only. No source assignment or selection.
const {digest}=require('./integrated-review');
const {buildAttributionWorksheet}=require('./functional-attribution-worksheet');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const {readPendingValue}=require('./functional-pending-materialization');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function residualFamily(r){
 if(r.origin==='homebrew'&&r.path.startsWith('_generated/')){
  const families={'_generated/index-sources.json':'brewSourceIndex','_generated/index-props.json':'brewPropertyIndex','_generated/index-meta.json':'brewMetadataIndex','_generated/index-timestamps.json':'brewTimestampIndex','_generated/index-adventure-book-ids.json':'brewPublicationIndex'};
  return Object.hasOwn(families,r.path)?families[r.path]:'brewOtherGenerated';
 }
 if(r.kind==='_meta')return 'fileMetadata';
 if(r.lane==='publicationSection'||r.lane==='publicationIndex')return 'publication';
 if(r.lane==='resolverEntity'||r.lane==='unscannedEntity')return 'entity';
 if(r.lane==='supportMetadata'||r.lane==='supportValue')return 'otherSupport';
 return 'otherCollection';
}
function buildUnattributedEvidence(plan,manifest,snapshots,worksheet){
 const rebuilt=buildAttributionWorksheet(plan,manifest);
 if(worksheet)assert(digest(worksheet)===digest(rebuilt),'functionalUnattributedWorksheetMismatch');
 const pending=new Map(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 for(const group of rebuilt.candidates)for(const row of group.rows){
  assert(!pending.has(row.coordinate),'functionalUnattributedCoverageMismatch');
  pending.set(row.coordinate,{row,group});
 }
 const records=[],byOrigin={},byStatus={},byContext={},byClassification={},residualByFamily={};
 let lastFile,json;
 for(const r of plan.rows){
  const coordinate=coord(r),match=pending.get(coordinate);
  if(!match)continue;
  const {row,group}=match,l=ledger.get(coordinate);
  assert(r.sourceId===JSON.stringify([r.origin,null])&&['sourcePending','sharedSupportPending'].includes(r.disposition)&&l?.status===r.disposition&&l.sourceId===r.sourceId&&!l.outputs.length&&!l.referenceOutput&&row.inputFingerprint===r.valueFingerprint&&row.rootArray===r.rootArray&&group.blob===r.blob,'functionalUnattributedLedgerMismatch');
  const snapshot=snapshots[r.origin],fileKey=JSON.stringify([r.origin,r.path]);
  const value=readPendingValue(r,snapshot,plan.commits[r.origin],()=>{
   if(fileKey!==lastFile){json=snapshot.readJson(r.path);lastFile=fileKey;}
   return json;
  });
  const category=classifyNeutralSupport(r,value,snapshot),classification=category?'classifiedNeutralSupport':'unclassifiedAttributionEvidence';
  records.push({coordinate,origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,status:r.disposition,attribution:r.attribution,groupId:group.groupId,context:group.context,classification,...(category?{category}:{}),value,ownership:'notEstablished',selected:false,approval:false,runtimeEligible:false,executable:false});
  if(!category)bump(residualByFamily,residualFamily(r));
  bump(byOrigin,r.origin);bump(byStatus,r.disposition);bump(byContext,group.context);bump(byClassification,classification);
  pending.delete(coordinate);
 }
 assert(!pending.size&&records.length===rebuilt.summary.rows&&(byStatus.sourcePending||0)===rebuilt.summary.unattributedPending&&(byStatus.sharedSupportPending||0)===rebuilt.summary.sharedSupport,'functionalUnattributedCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 const summary={rows:records.length,byOrigin,byStatus,byContext,byClassification,residualByFamily,namedPending:rebuilt.summary.namedPending,ownership:'notEstablished',selected:false,approval:false,runtimeEligible:false,executable:false};
 const body={schemaVersion:'dnd-upstream-unattributed-private-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,worksheet:rebuilt.fingerprint},summary,records,scope:'privateAttributionEvidenceOnly',ownership:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildUnattributedEvidence};
