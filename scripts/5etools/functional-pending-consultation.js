'use strict';
// Offline, private consultation of selected outputless evidence only.
// No cached payload, import pack, alias, approval or runtime grant.
const {materializePending,writePrivatePending,readPendingValue}=require('./functional-pending-materialization');
const {digest}=require('./integrated-review');
const {createHash}=require('node:crypto');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const clone=x=>JSON.parse(JSON.stringify(x));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function titleOf(record){
 const value=record.value;
 if(value!==null&&typeof value==='object'&&!Array.isArray(value)){
  for(const k of ['name','caption','title','abbreviation','id'])if(typeof value[k]==='string'&&value[k].trim())return value[k].trim();
 }
 return record.kind+(record.index===null?'':' #'+(record.index+1));
}
// Shared read-only query interface for snapshot and persisted evidence.
function queryIndex(entries,byCoordinate,readValue){
 entries.sort((a,b)=>cmp(a.metadata.title.toLowerCase(),b.metadata.title.toLowerCase())||cmp(a.metadata.coordinate,b.metadata.coordinate));
 return {
  search({query='',sourceId,kind,status,origin,limit=50,offset=0}={}){
   assert(typeof query==='string'&&[sourceId,kind,status,origin].every(v=>v===undefined||typeof v==='string')&&Number.isSafeInteger(limit)&&limit>=1&&limit<=200&&Number.isSafeInteger(offset)&&offset>=0,'functionalPendingConsultationQueryInvalid');
   const q=query.trim().toLowerCase(),results=[];let total=0;
   for(const {metadata:m,key} of entries){
    if(sourceId!==undefined&&m.sourceId!==sourceId||kind!==undefined&&m.kind!==kind||status!==undefined&&m.status!==status||origin!==undefined&&m.origin!==origin||q&&!key.includes(q))continue;
    if(total>=offset&&results.length<limit)results.push(clone(m));
    total++;
   }
   return {total,results,approval:false,runtimeEligible:false,executable:false};
  },
  get(coordinate){
   assert(typeof coordinate==='string','functionalPendingConsultationQueryInvalid');
   const e=byCoordinate.get(coordinate);if(!e)return null;
   return {...clone(e.metadata),value:clone(readValue(e))};
  }
 };
}
function indexMetadata(record){
 const {value,...rest}=record;
 const metadata=clone({...rest,title:titleOf(record),approval:false,runtimeEligible:false,executable:false});
 return {metadata,key:[metadata.title,metadata.kind,metadata.sourceId].join(' ').toLowerCase()};
}
function createPendingConsultation(plan,manifest,snapshots,reconciliation,{file,root}={}){
 assert((file===undefined&&root===undefined)||(typeof file==='string'&&typeof root==='string'),'functionalPendingConsultationOutputInvalid');
 const byCoordinate=new Map(),entries=[],byKind=Object.create(null),coverageHash=createHash('sha256');
 const observeRecord=(record,row)=>{
  assert(!byCoordinate.has(record.coordinate),'functionalPendingConsultationDuplicateCoordinate');
  const entry={...indexMetadata(record),descriptor:clone(row)},metadata=entry.metadata;
  entries.push(entry);byCoordinate.set(metadata.coordinate,entry);
  byKind[metadata.kind]=(byKind[metadata.kind]||0)+1;
  coverageHash.update(JSON.stringify([metadata.coordinate,metadata.inputFingerprint,metadata.status])+'\n');
 };
 // The materializer validates every selected outputless row and the complete
 // denominator. The observer is internal; no consultation object escapes
 // until the complete stream and footer have been verified.
 const options={observeRecord};
 const materialization=file===undefined?materializePending(plan,manifest,snapshots,reconciliation,undefined,options):writePrivatePending(file,root,plan,manifest,snapshots,reconciliation,options);
 assert(entries.length===materialization.rows&&byCoordinate.size===materialization.rows,'functionalPendingConsultationCoverageMismatch');
 const commits=clone(plan.commits);
 const body={schemaVersion:'dnd-upstream-pending-consultation-evidence.v1',commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},indexedRows:entries.length,byKind,materializationSha256:materialization.sha256,coverageSha256:coverageHash.digest('hex'),approval:false,complete:false,runtimeEligible:false,executable:false};
 const summary={...body,fingerprint:digest(body)};
 return {materialization,summary,...queryIndex(entries,byCoordinate,e=>readPendingValue(e.descriptor,snapshots[e.descriptor.origin],commits[e.descriptor.origin]))};
}

// Kind names can be arbitrary upstream root keys. Never log them.
function publicPendingConsultationSummary(s){
 return s?{indexedRows:s.indexedRows,materializationSha256:s.materializationSha256,coverageSha256:s.coverageSha256,fingerprint:s.fingerprint,approval:false,complete:false,runtimeEligible:false,executable:false}:undefined;
}
module.exports={createPendingConsultation,publicPendingConsultationSummary,queryIndex,indexMetadata};
