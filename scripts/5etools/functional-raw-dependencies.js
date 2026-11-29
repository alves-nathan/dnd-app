'use strict';
// Selected root identity inventory; raw markup and spell selectors are review
// evidence, never canonical grants. No inferred fallback across namespaces.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const {createReferenceIndex}=require('./reference-index');
const {inlineEdges,spellLists}=require('./tag-uid-preview');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
function selectedRootRecords(plan,snapshots){
 const records=[];let invalidIdentity=0,selectedRoots=0,lastFile=null,json;
 for(const r of plan.rows){
  if(r.disposition!=='included'||r.lane!=='resolverEntity'||r.rootArray!==true)continue;
  selectedRoots++;
  const snapshot=snapshots[r.origin];
  assert(snapshot&&snapshot.commit===plan.commits[r.origin]&&snapshot.files.get(r.path)===r.blob,'functionalRawDependencySnapshotMismatch');
  const file=JSON.stringify([r.origin,r.path]);
  if(file!==lastFile){json=snapshot.readJson(r.path);lastFile=file;}
  const value=json?.[r.kind]?.[r.index];
  assert(value!==undefined&&digest(value)===r.valueFingerprint,'functionalRawDependencyInputMismatch');
  let key;
  try{key=identity(r.kind,value);}
  catch(e){if(e?.code!=='invalidIdentity'&&e?.code!=='invalidEntity')throw e;invalidIdentity++;continue;}
  records.push({origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,key});
 }
 return {records,selectedRoots,invalidIdentity};
}
function buildRawDependencyReport(plan,manifest,packs,snapshots){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.executable===false&&digest(pb)===pf&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.runtimeEligible===false&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits),'functionalRawDependencyBindingMismatch');
 // Validate canonical IDs and fingerprints before using them as endpoints.
 const typed=require('./functional-typed-dependencies').buildTypedDependencyReport(manifest,packs);
 const items=packs.flatMap(p=>p.items),roots=selectedRootRecords(plan,snapshots),index=createReferenceIndex(roots.records,items);
 const edges=[],byStatus=Object.create(null),byFamily=Object.create(null);
 for(const item of items){
  const add=(family,e)=>{
   // The existing resolver reports missing upstream identity. Here the index
   // covers selected root records only; versions and unselected roots are not
   // evidence of global absence.
   const status=e.status==='missingUpstreamIdentity'?'missingSelectedRootIdentity':e.status;
   const edge={...e,status,family};edges.push(edge);bump(byStatus,status);bump(byFamily,family);
  };
  for(const e of inlineEdges(item,index)){
   if(['reference','special','unknown','malformed'].includes(e.category))add('inline',e);
  }
  for(const e of spellLists(item,index))add('structuredSpell',e);
 }
 edges.sort((a,b)=>cmp(a.fromId,b.fromId)||cmp(a.family,b.family)||cmp(a.path,b.path)||(a.start??-1)-(b.start??-1)||cmp(a.relation??'',b.relation??''));
 const summary={items:items.length,selectedRoots:roots.selectedRoots,indexedRoots:roots.records.length,invalidIdentity:roots.invalidIdentity,edges:edges.length,byStatus,byFamily,crossEra:edges.filter(e=>e.crossEra).length,resolvedIdentity:edges.filter(e=>e.status==='resolvedIdentity').length};
 const body={schemaVersion:'dnd-upstream-functional-raw-dependencies.v1',commits:plan.commits,inputPlan:pf,manifest:mf,typedDependencies:typed.fingerprint,scope:'selectedRootCanonicalEndpointReview',summary,edges,semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildRawDependencyReport,selectedRootRecords};
