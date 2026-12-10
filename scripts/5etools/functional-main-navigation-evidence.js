'use strict';
// Generated navigation evidence, never a runtime index or a claim that the
// original book text or mechanical rules have been reconciled.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const indexPath='data/generated/bookref-dmscreen-index.json',dmPath='data/generated/bookref-dmscreen.json',quickPath='data/generated/bookref-quick.json';
const categories=new Map([['dmScreenIndexSupport','dependencySupport'],['dmScreenMetadataSupport','consultation'],['publicationReferenceSupport','consultation']]);
function buildMainNavigationEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalMainNavigationBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>categories.get(i.category)===i.route);
 const snapshot=snapshots.main,rows=new Map(plan.rows.filter(r=>r.origin==='main').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),cache=new Map(),seen=new Set(),records=[],byCategory={},byRelation={},byStatus={};
 if(candidates.length)assert(snapshot?.commit===plan.commits.main,'functionalMainNavigationSnapshotMismatch');
 function read(path,kind,index=null){
  const coordinate=JSON.stringify(['main',path,kind,index]),r=rows.get(coordinate);
  if(!r)return null;
  const value=readPendingValue(r,snapshot,plan.commits.main,()=>{
   if(!cache.has(path))cache.set(path,snapshot.readJson(path));
   return cache.get(path);
  }),l=ledger.get(coordinate);
  assert(l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalMainNavigationTargetMismatch');
  return {value,witness:{coordinate,blob:r.blob,inputFingerprint:r.valueFingerprint,ledgerStatus:l.status,sourceId:r.sourceId}};
 }
 const meta=candidates.length?read(indexPath,'_meta'):null;
 const dmRef=candidates.length?read(dmPath,'reference'):null,dmData=candidates.length?read(dmPath,'data'):null;
 const quickRef=candidates.length?read(quickPath,'reference'):null,quickData=candidates.length?read(quickPath,'data'):null;
 const volumes=['bookref-quick','bookref-dmscreen'];
 const get=(doc,id)=>rec(doc?.value)&&Object.hasOwn(doc.value,id)?doc.value[id]:undefined;
 const witnesses=(...docs)=>docs.filter(Boolean).map(x=>x.witness);
 const unique=(values)=>new Set(values).size===values.length;
 function volumeCheck(id,ref,data){
  if(!ref||!data)return 'boundVolumeMissing';
  const v=get(ref,id),sections=get(data,id);
  if(!rec(v)||v.id!==id||!text(v.name)||!Array.isArray(v.contents)||!Array.isArray(sections)||v.contents.length!==sections.length||!sections.length)return 'volumeShapeMismatch';
  for(let p=0;p<sections.length;p++){
   const h=v.contents[p],s=sections[p];
   if(!rec(h)||!text(h.name)||!Array.isArray(h.headers)||!h.headers.length||!h.headers.every(text)||!unique(h.headers)||!rec(s)||s.type!=='entries'||!Array.isArray(s.entries)||s.entries.length!==h.headers.length||!s.entries.every((e,i)=>rec(e)&&e.type==='section'&&e.name===h.headers[i]))return 'volumeHeaderMismatch';
  }
  return 'physicalNavigationVerified';
 }
 let edges=0,verified=0;
 const indexIds=new Map();
 for(const r of rows.values())if(candidates.length&&r.path===indexPath&&r.kind==='data'&&r.rootArray===true){
  const x=read(r.path,r.kind,r.index).value;
  if(rec(x)&&Number.isSafeInteger(x.id))indexIds.set(x.id,(indexIds.get(x.id)||0)+1);
 }
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate);
  assert(r&&!seen.has(row.coordinate)&&r.sourceId===JSON.stringify(['main',null])&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalMainNavigationBindingMismatch');
  const source=read(r.path,r.kind,r.index),value=source.value;
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)===item.category,'functionalMainNavigationDeclarationMismatch');
  seen.add(row.coordinate);bump(byCategory,item.category);
  const relations=[];
  function add(relation,claim,status,targetWitnesses){
   edges++;bump(byRelation,relation);bump(byStatus,status);
   if(status==='physicalNavigationVerified')verified++;
   relations.push({relation,claim,status,witnesses:targetWitnesses,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
  }
  if(item.category==='dmScreenIndexSupport'){
   const m=meta?.value,id=m?.id?.[value.b],name=m?.name?.[value.b],section=m?.section?.[value.s];
   const ref=get(dmRef,id),body=get(dmData,id),header=ref?.contents?.[value.p],entry=body?.[value.p];
   let status='physicalNavigationVerified';
   if(!meta||!dmRef||!dmData)status='boundVolumeMissing';
   else if(indexIds.get(value.id)!==1)status='duplicateIndexId';
   else if(!volumes.includes(id)||ref?.id!==id||ref?.name!==name||!text(section)||header?.name!==section)status='indexMetadataMismatch';
   else if(!Array.isArray(header.headers)||header.headers.filter(h=>h===value.h).length!==1||entry?.type!=='entries'||!Array.isArray(entry.entries)||entry.entries.filter(e=>rec(e)&&e.type==='section'&&e.name===value.h).length!==1)status='indexHeaderMismatch';
   add('dmScreenNavigation',{indexId:value.id,volumeId:id??null,section:section??null,chapter:value.p,header:value.h},status,witnesses(meta,dmRef,dmData));
  }else if(item.category==='dmScreenMetadataSupport'){
   const m=value,ids=Object.keys(m.id),names=Object.keys(m.name);
   const idMapValid=digest([...ids].sort())===digest([...names].sort())&&unique(Object.values(m.id));
   for(const k of [...new Set([...ids,...names])].sort()){
    const id=m.id[k],ref=get(dmRef,id);
    add('metadataVolume',{indexKey:k,volumeId:id??null},!dmRef?'boundVolumeMissing':idMapValid&&volumes.includes(id)&&ref?.id===id&&ref?.name===m.name[k]?'physicalNavigationVerified':'indexMetadataMismatch',witnesses(dmRef));
   }
   const sectionNames=volumes.flatMap(id=>Array.isArray(get(dmRef,id)?.contents)?get(dmRef,id).contents.map(x=>x?.name):[]);
   for(const [k,name] of Object.entries(m.section))add('metadataSection',{indexKey:k,section:name},!dmRef?'boundVolumeMissing':sectionNames.includes(name)?'physicalNavigationVerified':'indexMetadataMismatch',witnesses(dmRef));
  }else{
   const ref=r.path===quickPath?quickRef:dmRef,data=r.path===quickPath?quickData:dmData;
   const expected=r.path===quickPath?['bookref-quick']:volumes;
   const keys=rec(value)?Object.keys(value):[];
   for(const id of [...new Set([...expected,...keys])].sort()){
    let status=expected.includes(id)?volumeCheck(id,ref,data):'volumeShapeMismatch';
    if(status==='physicalNavigationVerified'&&id==='bookref-quick'){
     if(!quickRef||!quickData||!dmRef||!dmData)status='boundVolumeMissing';
     else if(digest(get(quickRef,id)??null)!==digest(get(dmRef,id)??null)||digest(get(quickData,id)??null)!==digest(get(dmData,id)??null))status='quickReferenceDivergence';
    }
    add('publicationVolume',{volumeId:id},status,id==='bookref-quick'?witnesses(quickRef,quickData,dmRef,dmData):witnesses(ref,data));
   }
  }
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,relations,ownership:'notEstablished',runtimeEligible:false,executable:false});
 }
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&edges===Object.values(byStatus).reduce((n,v)=>n+v,0),'functionalMainNavigationCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 return seal({schemaVersion:'dnd-upstream-functional-main-navigation-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,edges,physicalNavigationVerified:verified,physicalNavigationPending:edges-verified,byCategory,byRelation,byStatus,consultationRuntimeEstablished:0},records,scope:'privateMainNavigationEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildMainNavigationEvidence};
