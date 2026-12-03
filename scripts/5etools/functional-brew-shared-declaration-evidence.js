'use strict';
// Reverse check of source declarations in shared Brew metadata. A generated
// index selects one physical path; it does not prove ownership or uniqueness.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const indexPath='_generated/index-sources.json';
function buildBrewSharedDeclarationEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalBrewSharedBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>i.route==='dependencySupport'&&i.category==='homebrewSharedDeclarationSupport');
 const snapshot=snapshots.homebrew,rows=new Map(plan.rows.filter(r=>r.origin==='homebrew').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),seen=new Set(),records=[],byStatus={},metadataCache=new Map();
 let declarations=0,verified=0,unlistedDeclarationsVerified=0;
 if(candidates.length)assert(snapshot?.commit===plan.commits.homebrew,'functionalBrewSharedSnapshotMismatch');
 const indexBlob=candidates.length?snapshot.files.get(indexPath):undefined;
 const index=indexBlob?snapshot.readJson(indexPath):null;
 function metadata(path){
  if(metadataCache.has(path))return metadataCache.get(path);
  const blob=snapshot.files.get(path),coordinate=JSON.stringify(['homebrew',path,'_meta',null]);
  const result={path,blob:blob??null,coordinate,status:'targetMissing'};
  if(blob){
   const json=snapshot.readJson(path),value=rec(json)?json._meta:undefined;
   const r=rows.get(coordinate),l=ledger.get(coordinate);
   if(!rec(value)||!Array.isArray(value.sources))result.status='targetDeclarationShapeMissing';
   else if(!r)result.status='targetPlanCoverageMissing';
   else{
    assert(r.blob===blob&&r.rootArray===false&&r.index===null&&r.valueFingerprint===digest(value)&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalBrewSharedTargetMismatch');
    result.status='physicalMetadataVerified';result.inputFingerprint=r.valueFingerprint;result.sourceId=r.sourceId;result.ledgerStatus=l.status;
    result.codes=value.sources.filter(s=>rec(s)&&typeof s.json==='string').map(s=>s.json);
   }
  }
  metadataCache.set(path,result);return result;
 }
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate);
  assert(r&&!seen.has(row.coordinate)&&r.kind==='_meta'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalBrewSharedBindingMismatch');
  const value=readPendingValue(r,snapshot,plan.commits.homebrew);
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)==='homebrewSharedDeclarationSupport','functionalBrewSharedDeclarationMismatch');
  const local=metadata(r.path);
  assert(local.status==='physicalMetadataVerified'&&local.inputFingerprint===r.valueFingerprint,'functionalBrewSharedTargetMismatch');
  const relations=value.sources.map((source,ordinal)=>{
   const key=source.json,localMatches=local.codes.filter(c=>c===key).length;
   const edge={ordinal,key,localMatches,indexBlob:indexBlob??null,status:'sourceIndexMissing'};
   if(indexBlob){
    if(!rec(index)||!Object.hasOwn(index,key)){
     // Generator skips the complete file when _meta.unlisted is true.
     // This establishes why the local declaration is not indexed, not
     // permission to exclude its content from the application.
     if(rec(index)&&value.unlisted===true&&localMatches===1){
      edge.status='unlistedDeclarationVerified';unlistedDeclarationsVerified++;
      edge.localWitness={coordinate:local.coordinate,inputFingerprint:local.inputFingerprint,blob:local.blob};
     }else edge.status='sourceIndexKeyMissing';
    }
    else{
     const targetPath=index[key],coordinate=JSON.stringify(['homebrew',indexPath,key,null]),descriptor=rows.get(coordinate),l=ledger.get(coordinate);
     if(!descriptor)edge.status='sourceIndexPlanCoverageMissing';
     else{
      assert(descriptor.blob===indexBlob&&descriptor.rootArray===false&&descriptor.index===null&&descriptor.valueFingerprint===digest(targetPath)&&l&&l.inputFingerprint===descriptor.valueFingerprint&&l.sourceId===descriptor.sourceId,'functionalBrewSharedIndexMismatch');
      edge.indexCoordinate=coordinate;edge.indexInputFingerprint=descriptor.valueFingerprint;
      if(typeof targetPath!=='string'||!snapshot.files.has(targetPath))edge.status='sourceIndexTargetMissing';
      else{
       const target=metadata(targetPath),{codes,...publicTarget}=target;
       const targetMatches=codes?.filter(c=>c===key).length??0;
       edge.target={...publicTarget,exactDeclarations:targetMatches};
       edge.status=target.status!=='physicalMetadataVerified'?target.status:localMatches!==1?'localDeclarationAmbiguous':targetMatches===0?'indexedDeclarationMissing':targetMatches!==1?'indexedDeclarationAmbiguous':targetPath!==r.path?'indexedOtherPhysicalPath':'physicalSharedDeclarationVerified';
      }
     }
    }
   }
   declarations++;bump(byStatus,edge.status);if(edge.status==='physicalSharedDeclarationVerified')verified++;
   return {...edge,semanticClosure:'notEstablished',runtimeEligible:false,executable:false};
  });
  seen.add(row.coordinate);
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,relations,ownership:'notEstablished',runtimeEligible:false,executable:false});
 }
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&declarations===Object.values(byStatus).reduce((n,v)=>n+v,0),'functionalBrewSharedCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 return seal({schemaVersion:'dnd-upstream-functional-brew-shared-declaration-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,declarations,physicalDeclarationsVerified:verified,physicalDeclarationsPending:declarations-verified,unlistedDeclarationsVerified,indexEvidenceVerified:verified+unlistedDeclarationsVerified,indexEvidencePending:declarations-verified-unlistedDeclarationsVerified,byStatus,semanticEndpointsResolved:0},records,scope:'privateBrewSharedDeclarationEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildBrewSharedDeclarationEvidence};
