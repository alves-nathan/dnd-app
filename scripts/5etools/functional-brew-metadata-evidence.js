'use strict';
// Physical Brew metadata projection; index basename alone never establishes ownership.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const metaPath='_generated/index-meta.json',timePath='_generated/index-timestamps.json';
// BrewIndexGenerator v0.17.38 uses the newest source dateReleased,
// converted to Unix seconds. Accept only unambiguous calendar dates; an
// unsupported or malformed release date cannot silently establish evidence.
function publicationTimestampStatus(sources,timestamp){
 const dates=sources.map(s=>s.dateReleased).filter(v=>v!==undefined&&v!==null&&v!=='');
 if(!dates.length)return Object.hasOwn(timestamp,'p')?'fieldMismatch':null;
 const seconds=[];
 for(const date of dates){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return 'fieldContractPending';
  const millis=Date.parse(date+'T00:00:00.000Z');
  if(!Number.isFinite(millis)||new Date(millis).toISOString().slice(0,10)!==date||millis<0)return 'fieldContractPending';
  seconds.push(millis/1000);
 }
 return timestamp.p===Math.max(...seconds)?'fieldVerified':'fieldMismatch';
}
function buildBrewMetadataEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalBrewMetadataBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>i.route==='consultation'&&i.category==='homebrewMetadataIndexSupport');
 const snapshot=snapshots.homebrew,rows=new Map(plan.rows.filter(r=>r.origin==='homebrew').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),cache=new Map(),byBasename=new Map(),seen=new Set(),records=[],byStatus={},byFieldStatus={};
 if(candidates.length)assert(snapshot?.commit===plan.commits.homebrew,'functionalBrewMetadataSnapshotMismatch');
 function read(path,kind){
  const coordinate=JSON.stringify(['homebrew',path,kind,null]),r=rows.get(coordinate),l=ledger.get(coordinate);
  if(!r)return null;
  assert(r.rootArray===false&&r.index===null,'functionalBrewMetadataTargetMismatch');
  const value=readPendingValue(r,snapshot,plan.commits.homebrew,()=>{
   if(!cache.has(path))cache.set(path,snapshot.readJson(path));
   return cache.get(path);
  });
  assert(l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalBrewMetadataTargetMismatch');
  return {value,witness:{coordinate,blob:r.blob,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status}};
 }
 // Use all tracked content paths, not an index-selected first match.
 // The timestamp index is an independently checked witness, not an authority.
 if(candidates.length)for(const path of snapshot.files.keys()){
  const parts=path.split('/');
  if(parts.length<2||parts[0].startsWith('_')||!path.endsWith('.json'))continue;
  const name=parts[parts.length-1],list=byBasename.get(name)||[];
  list.push(path);byBasename.set(name,list);
 }
 let verified=0,fields=0,fieldsVerified=0;
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate);
  assert(r&&!seen.has(row.coordinate)&&r.path===metaPath&&r.sourceId===JSON.stringify(['homebrew',null])&&r.disposition==='sharedSupportPending'&&r.lane==='supportMetadata'&&r.rootArray===false&&r.index===null&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalBrewMetadataBindingMismatch');
  const source=read(metaPath,r.kind),value=source.value;
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)==='homebrewMetadataIndexSupport','functionalBrewMetadataDeclarationMismatch');
  const paths=(byBasename.get(r.kind)||[]).slice().sort(cmp);
  const checks=[],witnesses=[source.witness];
  function check(field,status){
   fields++;if(status==='fieldVerified')fieldsVerified++;
   bump(byFieldStatus,JSON.stringify([field,status]));checks.push({field,status});
  }
  let status=paths.length===0?'basenameMissing':paths.length>1?'basenameAmbiguous':'metadataPending';
  if(paths.length===1){
   const path=paths[0],timestamp=read(timePath,path),target=read(path,'_meta');
   if(timestamp)witnesses.push(timestamp.witness);
   if(target)witnesses.push(target.witness);
   const m=target?.value;
   if(!target)status='targetPlanCoverageMissing';
   else if(!rec(m)||!Array.isArray(m.sources)||!m.sources.length||!m.sources.every(rec))status='targetDeclarationShapeMissing';
   else{
    const compare=(field,actual,expected)=>check(field,digest(actual??null)===digest(expected??null)?'fieldVerified':'fieldMismatch');
    compare('names',value.n,m.sources.map(s=>s.full??null));
    compare('abbreviations',value.a,m.sources.map(s=>s.abbreviation??null));
    check('edition',m.edition==='classic'||m.edition==='one'?(value.e===(m.edition==='one'?1:0)?'fieldVerified':'fieldMismatch'):'fieldContractPending');
    // Optional status and partner flag are validated only when declared by
    // the generated index; absence is not interpreted as a negative claim.
    if(Object.hasOwn(value,'s'))compare('status',value.s,m.status);
    if(Object.hasOwn(value,'p'))check('partnered',value.p===1?(m.sources.some(s=>s.partnered===true)?'fieldVerified':'fieldMismatch'):'fieldContractPending');
    if(!timestamp)check('timestampPath','fieldWitnessMissing');
    else if(classifyNeutralSupport(rows.get(timestamp.witness.coordinate),timestamp.value,snapshot)==='homebrewTimestampIndexSupport'){
     check('timestampPath','fieldVerified');
     compare('dateAdded',timestamp.value.a,m.dateAdded);
     compare('dateLastModified',timestamp.value.m,m.dateLastModified);
     // Independent contract from pinned BrewIndexGenerator; also detect
     // omitted p when a valid source release date exists.
     const publication=publicationTimestampStatus(m.sources,timestamp.value);
     if(publication)check('publicationTimestamp',publication);
    }else check('timestampPath','fieldWitnessMissing');
    status=checks.every(c=>c.status==='fieldVerified')?'physicalMetadataVerified':'metadataFieldPending';
   }
  }
  seen.add(row.coordinate);bump(byStatus,status);if(status==='physicalMetadataVerified')verified++;
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,paths,checks,witnesses,status,ownership:'notEstablished',runtimeEligible:false,executable:false});
 }
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&seen.size===Object.values(byStatus).reduce((n,v)=>n+v,0),'functionalBrewMetadataCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 return seal({schemaVersion:'dnd-upstream-functional-brew-metadata-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,physicalMetadataVerified:verified,physicalMetadataPending:seen.size-verified,fields,fieldsVerified,fieldsPending:fields-fieldsVerified,byStatus,byFieldStatus,consultationRuntimeEstablished:0},records,scope:'privateBrewMetadataEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildBrewMetadataEvidence,publicationTimestampStatus};
