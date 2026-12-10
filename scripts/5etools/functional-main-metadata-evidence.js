'use strict';
// Verify physical declaration scopes, not copy transforms, aliases or rule identity.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const indexContracts=new Map([
 ['monster',{path:'data/bestiary/index.json',prefix:'bestiary-'}],
 ['monsterFluff',{path:'data/bestiary/fluff-index.json',prefix:'fluff-bestiary-'}],
 ['subclassFluff',{path:'data/class/fluff-index.json',prefix:'fluff-class-'}],
 ...['class','subclass','classFeature','subclassFeature'].map(k=>[k,{path:'data/class/index.json',prefix:'class-'}])
]);
function buildMainMetadataEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalMainMetadataBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>i.route==='dependencySupport'&&i.category==='mainFileMetadataSupport');
 const snapshot=snapshots.main,rows=new Map(plan.rows.filter(r=>r.origin==='main').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 const countsByPathKind=new Map(),scopeCache=new Map(),indexCache=new Map(),records=[],seen=new Set(),byRelation={},byStatus={},byKind={},pendingByKind={};
 let declarations=0,verified=0,copyOccurrences=0;
 if(candidates.length)assert(snapshot?.commit===plan.commits.main,'functionalMainMetadataSnapshotMismatch');
 for(const r of rows.values()){const key=JSON.stringify([r.path,r.kind]);bumpMap(countsByPathKind,key);}
 function bumpMap(m,k){m.set(k,(m.get(k)||0)+1);}
 function scope(path,kind){
  const key=JSON.stringify([path,kind]);
  if(scopeCache.has(key))return scopeCache.get(key);
  const blob=snapshot.files.get(path);
  let result={path,kind,blob:blob??null,status:'targetMissing',observations:[],copyOccurrences:0};
  if(blob){
   const json=snapshot.readJson(path),root=rec(json)&&Object.hasOwn(json,kind)?json[kind]:undefined;
   if(!Array.isArray(root))result.status=root===undefined?'targetKindMissing':'targetShapeUnsupported';
   else{
    let missing=0;
    for(let index=0;index<root.length;index++){
     const coordinate=JSON.stringify(['main',path,kind,index]),r=rows.get(coordinate),l=ledger.get(coordinate),value=root[index];
     if(!r){missing++;continue;}
     assert(r.blob===blob&&r.rootArray===true&&r.valueFingerprint===digest(value)&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalMainMetadataTargetMismatch');
     const hasCopy=rec(value)&&Object.hasOwn(value,'_copy');
     result.observations.push({coordinate,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status,hasCopy});
     if(hasCopy)result.copyOccurrences++;
    }
    assert((countsByPathKind.get(key)||0)===result.observations.length,'functionalMainMetadataTargetMismatch');
    result.status=!root.length?'targetKindEmpty':missing?'targetPlanCoverageMissing':'physicalScopeVerified';
    result.expectedRoots=root.length;result.missingRoots=missing;
   }
  }
  scopeCache.set(key,result);return result;
 }
 function indexed(kind,key){
  const contract=indexContracts.get(kind);
  if(!contract)return {key,status:'indexContractUnsupported'};
  const cacheKey=JSON.stringify([kind,key]);
  if(indexCache.has(cacheKey))return indexCache.get(cacheKey);
  const blob=snapshot.files.get(contract.path);
  let result={key,indexPath:contract.path,indexBlob:blob??null,status:'indexMissing'};
  if(blob){
   const json=snapshot.readJson(contract.path);
   if(!rec(json)||!Object.hasOwn(json,key))result.status='indexKeyMissing';
   else{
    const value=json[key],coordinate=JSON.stringify(['main',contract.path,key,null]),r=rows.get(coordinate),l=ledger.get(coordinate);
    if(!r)result.status='indexPlanCoverageMissing';
    else{
     assert(r.blob===blob&&r.rootArray===false&&r.index===null&&r.valueFingerprint===digest(value)&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalMainMetadataIndexMismatch');
     result.indexCoordinate=coordinate;result.indexInputFingerprint=r.valueFingerprint;
     if(typeof value!=='string'||!value.startsWith(contract.prefix)||!value.endsWith('.json')||value.length<=contract.prefix.length+5||value.includes('/')||value.includes(String.fromCharCode(92)))result.status='indexValueUnsupported';
     else{result.target=scope(contract.path.slice(0,contract.path.lastIndexOf('/')+1)+value,kind);result.status=result.target.status;}
    }
   }
  }
  indexCache.set(cacheKey,result);return result;
 }
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate);
  assert(r&&!seen.has(row.coordinate)&&r.origin==='main'&&r.kind==='_meta'&&r.sourceId===JSON.stringify(['main',null])&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalMainMetadataBindingMismatch');
  const value=readPendingValue(r,snapshot,plan.commits.main);
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)==='mainFileMetadataSupport','functionalMainMetadataDeclarationMismatch');
  seen.add(row.coordinate);
  const relations=[];
  function add(relation,kind,status,details){
   declarations++;bump(byRelation,relation);bump(byKind,kind);bump(byStatus,status);
   if(status==='physicalScopeVerified')verified++;
   else bump(pendingByKind,JSON.stringify([relation,kind,status]));
   relations.push({relation,kind,status,...details,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
  }
  for(const [kind,keys] of Object.entries(value.dependencies||{}))for(const key of keys){const endpoint=indexed(kind,key);add('dependency',kind,endpoint.status,{endpoint});}
  for(const kind of value.internalCopies||[]){const target=scope(r.path,kind);copyOccurrences+=target.copyOccurrences;add('internalCopyScope',kind,target.status,{target});}
  for(const [kind,pairs] of Object.entries(value.otherSources||{}))for(const [left,right] of Object.entries(pairs)){
   const from=indexed(kind,left),to=indexed(kind,right),status=from.status==='physicalScopeVerified'&&to.status==='physicalScopeVerified'?'physicalScopeVerified':'otherSourcePairPending';
   add('otherSourcePair',kind,status,{from,to});
  }
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,relations,ownership:'notEstablished',runtimeEligible:false,executable:false});
 }
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&declarations===Object.values(byStatus).reduce((n,v)=>n+v,0),'functionalMainMetadataCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 return seal({schemaVersion:'dnd-upstream-functional-main-metadata-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,declarations,physicalScopesVerified:verified,physicalScopesPending:declarations-verified,copyOccurrences,uniqueScopes:scopeCache.size,byRelation,byKind,byStatus,pendingByKind,semanticEndpointsResolved:0,copyTransformsExecuted:0},records,scope:'privateMainMetadataEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildMainMetadataEvidence};
