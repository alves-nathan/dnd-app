'use strict';
// Verify generated Brew index claims against pinned files, not source approval
// or canonical entity identity. No data from the index is executed.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const categories=new Map([['homebrewSourceIndexSupport','_generated/index-sources.json'],['homebrewPropertyIndexSupport','_generated/index-props.json']]);
function buildBrewIndexEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalBrewIndexBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>i.route==='dependencySupport'&&categories.has(i.category));
 const snapshot=snapshots.homebrew,rows=new Map(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),counts=new Map(),indexCache=new Map(),tasks=new Map(),records=[],seen=new Set(),byCategory={},byRelation={},byStatus={};
 if(candidates.length)assert(snapshot?.commit===plan.commits.homebrew,'functionalBrewIndexSnapshotMismatch');
 for(const r of plan.rows)if(r.origin==='homebrew'){
  rows.set(coord(r),r);
  const key=JSON.stringify([r.path,r.kind]);counts.set(key,(counts.get(key)||0)+1);
 }
 function enqueue(path,task){
  const list=tasks.get(path)||[];list.push(task);tasks.set(path,list);
 }
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate),indexPath=categories.get(item.category);
  assert(r&&!seen.has(row.coordinate)&&r.path===indexPath&&r.origin==='homebrew'&&r.sourceId===JSON.stringify(['homebrew',null])&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalBrewIndexBindingMismatch');
  const value=readPendingValue(r,snapshot,plan.commits.homebrew,()=>{
   if(!indexCache.has(indexPath))indexCache.set(indexPath,snapshot.readJson(indexPath));
   return indexCache.get(indexPath);
  });
  // Reclassify using the pinned file inventory; missing referenced files
  // after preparation are rejected as stale input rather than silently skipped.
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)===item.category,'functionalBrewIndexDeclarationMismatch');
  const record={coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,indexKey:r.kind,relations:[],ownership:'notEstablished',runtimeEligible:false,executable:false};
  records.push(record);seen.add(row.coordinate);bump(byCategory,item.category);
  if(item.category==='homebrewSourceIndexSupport')enqueue(value,{record,relation:'sourceDeclaration',kind:'_meta',key:r.kind});
  else for(const [path,directory] of Object.entries(value))enqueue(path,{record,relation:'propertyPresence',kind:r.kind,directory});
 }
 let edges=0,verified=0,verifiedRoots=0,emptyProperties=0,includeDeclarationsVerified=0;
 for(const [path,list] of [...tasks].sort(([a],[b])=>cmp(a,b))){
  const blob=snapshot.files.get(path);
  assert(blob,'functionalBrewIndexSnapshotMismatch');
  const json=snapshot.readJson(path),cache=new Map();
  function scope(kind){
   if(cache.has(kind))return cache.get(kind);
   const result={path,blob,kind,status:'propertyMissing',rootCount:0,verifiedRoots:0};
   if(rec(json)&&Object.hasOwn(json,kind)){
    const value=json[kind],array=Array.isArray(value),values=array?value:[value],observations=[];
    let missing=0;
    for(let i=0;i<values.length;i++){
     const coordinate=JSON.stringify(['homebrew',path,kind,array?i:null]),r=rows.get(coordinate),l=ledger.get(coordinate);
     if(!r){missing++;continue;}
     assert(r.blob===blob&&r.rootArray===array&&r.valueFingerprint===digest(values[i])&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalBrewIndexTargetMismatch');
     observations.push({coordinate,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status});
    }
    assert((counts.get(JSON.stringify([path,kind]))||0)===observations.length,'functionalBrewIndexTargetMismatch');
    result.rootCount=values.length;result.verifiedRoots=observations.length;
    result.rootArray=array;result.coverageFingerprint=digest(observations);
    result.status=missing?'targetPlanCoverageMissing':'physicalPropertyVerified';
    verifiedRoots+=observations.length;
   }
   cache.set(kind,result);return result;
  }
  for(const task of list){
   const target=scope(task.kind);
   let status=target.status,details={target};
   if(task.relation==='sourceDeclaration'){
    const meta=rec(json)?json._meta:undefined;
    const matches=rec(meta)&&Array.isArray(meta.sources)?meta.sources.filter(s=>rec(s)&&s.json===task.key).length:0;
    details={...details,exactDeclarations:matches};
    status=status!=='physicalPropertyVerified'?status:matches===1?'physicalSourceDeclarationVerified':matches===0?'sourceDeclarationMissing':'sourceDeclarationAmbiguous';
   }else{
    details={...details,directory:task.directory};
    if(status==='physicalPropertyVerified'&&target.rootCount===0)emptyProperties++;
    // The pinned generator also indexes keys of _meta.includes even
    // when the actual root property is absent. Verify that declaration
    // against the metadata row; never invent imported roots.
    if(status==='propertyMissing'&&rec(json?._meta?.includes)&&Object.hasOwn(json._meta.includes,task.kind)){
     const metaTarget=scope('_meta'),sources=json._meta.includes[task.kind];
     if(metaTarget.status==='physicalPropertyVerified'&&Array.isArray(sources)&&sources.length&&sources.every(s=>typeof s==='string'&&s.trim()===s&&s.length)){
      status='includeDeclarationVerified';includeDeclarationsVerified++;
      details.includeDeclaration={metadata:metaTarget,sourceCount:sources.length,collectionMaterialized:false};
     }else status='includeDeclarationPending';
    }
   }
   edges++;bump(byRelation,task.relation);bump(byStatus,status);
   if(['physicalSourceDeclarationVerified','physicalPropertyVerified'].includes(status))verified++;
   task.record.relations.push({relation:task.relation,status,...details,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
  }
 }
 for(const r of records)r.relations.sort((a,b)=>cmp(a.target.path,b.target.path));
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&edges===Object.values(byStatus).reduce((n,v)=>n+v,0),'functionalBrewIndexCoverageMismatch');
 return seal({schemaVersion:'dnd-upstream-functional-brew-index-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,edges,physicalEdgesVerified:verified,physicalEdgesPending:edges-verified,uniqueTargets:tasks.size,verifiedRoots,emptyProperties,includeDeclarationsVerified,indexEvidenceVerified:verified+includeDeclarationsVerified,indexEvidencePending:edges-verified-includeDeclarationsVerified,byCategory,byRelation,byStatus,semanticEndpointsResolved:0},records,scope:'privateBrewIndexEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildBrewIndexEvidence};
