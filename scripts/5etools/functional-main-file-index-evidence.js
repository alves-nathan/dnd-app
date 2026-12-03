'use strict';
// Physical file-index endpoint evidence only, not source identity or semantic closure.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const contracts=new Map([
 ['data/bestiary/index.json',{family:'creatures',prefix:'bestiary-',kinds:['monster']}],
 ['data/bestiary/fluff-index.json',{family:'creatureFluff',prefix:'fluff-bestiary-',kinds:['monsterFluff']}],
 ['data/class/index.json',{family:'classes',prefix:'class-',kinds:['class','subclass','classFeature','subclassFeature']}],
 ['data/class/fluff-index.json',{family:'classFluff',prefix:'fluff-class-',kinds:['classFluff','subclassFluff']}],
 ['data/spells/index.json',{family:'spells',prefix:'spells-',kinds:['spell']}],
 ['data/spells/fluff-index.json',{family:'spellFluff',prefix:'fluff-spells-',kinds:['spellFluff']}]
]);
function buildMainFileIndexEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalMainFileIndexBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>i.route==='dependencySupport'&&i.category==='mainFileIndexSupport');
 const rows=new Map(plan.rows.filter(r=>r.origin==='main').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),byPath=new Map(),cache=new Map(),seen=new Set();
 for(const r of rows.values()){const list=byPath.get(r.path)||[];list.push(r);byPath.set(r.path,list);}
 const snapshot=snapshots.main,records=[],byFamily={},byStatus={},targetKinds={},pendingByFamily={};
 function targetEvidence(path,contract){
  const cacheKey=JSON.stringify([path,contract.family]);
  if(cache.has(cacheKey))return cache.get(cacheKey);
  const blob=snapshot.files.get(path);
  if(!blob){const result={path,status:'targetMissing',blob:null,observations:[]};cache.set(cacheKey,result);return result;}
  const json=snapshot.readJson(path),observations=[];
  let expected=0,missing=0,wrongShape=false,presentKinds=0;
  const observed=byPath.get(path)||[];
  const relevant=observed.filter(r=>contract.kinds.includes(r.kind));
  for(const kind of contract.kinds){
   if(!rec(json)||!Object.hasOwn(json,kind))continue;
   presentKinds++;
   if(!Array.isArray(json[kind])){wrongShape=true;continue;}
   expected+=json[kind].length;
   for(let index=0;index<json[kind].length;index++){
    const coordinate=JSON.stringify(['main',path,kind,index]),r=rows.get(coordinate),l=ledger.get(coordinate);
    if(!r){missing++;continue;}
    assert(r.blob===blob&&r.rootArray===true&&r.valueFingerprint===digest(json[kind][index])&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalMainFileIndexTargetMismatch');
    observations.push({coordinate,kind,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status});
   }
  }
  assert(relevant.length===observations.length,'functionalMainFileIndexTargetMismatch');
  const status=wrongShape?'targetShapeUnsupported':!expected?'targetNoExpectedRoots':missing?'targetPlanCoverageMissing':'physicalEndpointVerified';
  const result={path,blob,status,expectedRoots:expected,missingRoots:missing,presentKinds,observations};cache.set(cacheKey,result);return result;
 }
 if(candidates.length)assert(snapshot?.commit===plan.commits.main,'functionalMainFileIndexSnapshotMismatch');
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate),contract=contracts.get(row.path);
  assert(contract&&r&&!seen.has(row.coordinate)&&r.sourceId===JSON.stringify(['main',null])&&r.disposition==='sharedSupportPending'&&r.lane==='supportValue'&&r.rootArray===false&&r.index===null&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalMainFileIndexBindingMismatch');
  const value=readPendingValue(r,snapshot,plan.commits.main);
  assert(value===row.value&&typeof value==='string'&&value.startsWith(contract.prefix)&&value.endsWith('.json')&&value.length>contract.prefix.length+5&&!value.includes('/')&&!value.includes(String.fromCharCode(92)),'functionalMainFileIndexDeclarationMismatch');
  seen.add(row.coordinate);
  const target=targetEvidence(row.path.slice(0,row.path.lastIndexOf('/')+1)+value,contract);
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,indexKey:r.kind,family:contract.family,relation:'fileIndex',target,ownership:'notEstablished',semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
  bump(byFamily,contract.family);bump(byStatus,target.status);
  if(target.status!=='physicalEndpointVerified')bump(pendingByFamily,JSON.stringify([contract.family,target.status,target.presentKinds>0?'expectedKindPresent':'expectedKindAbsent']));
 }
 for(const target of cache.values())for(const o of target.observations)bump(targetKinds,o.kind);
 const expected=candidates.reduce((n,i)=>n+i.rowCount,0);
 assert(seen.size===expected,'functionalMainFileIndexCoverageMismatch');
 records.sort((a,b)=>a.coordinate<b.coordinate?-1:a.coordinate>b.coordinate?1:0);
 const verified=byStatus.physicalEndpointVerified||0;
 return seal({schemaVersion:'dnd-upstream-functional-main-file-index-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,physicalEndpointsVerified:verified,physicalEndpointsPending:seen.size-verified,uniqueTargets:cache.size,byFamily,byStatus,targetKinds,pendingByFamily,semanticEndpointsResolved:0},records,scope:'privateFileIndexEndpointEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildMainFileIndexEvidence};
