'use strict';
// Unknown source and shared support observations are not named-source
// decisions. Neighboring source codes are evidence, never ownership proof.
const {digest}=require('./integrated-review');
const {buildCoverage}=require('./functional-coverage-report');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const fileKey=r=>JSON.stringify([r.origin,r.path]);
const seal=b=>({...b,fingerprint:digest(b)});
const bump=(o,k,n=1)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+n;
function buildAttributionWorksheet(plan,manifest){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&digest(pb)===pf&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.scope==='privateReviewPacksOnly'&&manifest.complete===false&&manifest.runtimeEligible===false&&manifest.executable===false&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits),'functionalAttributionBindingMismatch');
 assert(digest(buildCoverage(plan,manifest.ledger,manifest.counts))===digest(manifest.coverage),'functionalAttributionCoverageMismatch');
 const neighbors=new Map(),files=new Map(),groups=new Map(),byOrigin={main:0,homebrew:0},byAction={},byContext={};
 let namedPending=0,unattributedPending=0,sharedSupport=0;
 for(const r of plan.rows){
  const id=JSON.parse(r.sourceId),fk=fileKey(r);
  assert(Array.isArray(id)&&id.length===2&&id[0]===r.origin&&Object.hasOwn(byOrigin,r.origin)&&(id[1]===null||typeof id[1]==='string'&&id[1].length>0),'functionalAttributionSourceInvalid');
  if(files.has(fk))assert(files.get(fk)===r.blob,'functionalAttributionBlobMismatch');
  files.set(fk,r.blob);
  if(id[1]!==null){
   const n=neighbors.get(fk)||new Map(),key=r.sourceId,entry=n.get(key)||{sourceId:key,observed:0,byDisposition:{}};
   entry.observed++;bump(entry.byDisposition,r.disposition);n.set(key,entry);neighbors.set(fk,n);
   if(r.disposition==='sourcePending')namedPending++;
  }
 }
 for(const r of plan.rows){
  const id=JSON.parse(r.sourceId),unknown=id[1]===null;
  if(r.disposition==='sharedSupportPending')assert(unknown,'functionalAttributionSharedSourceInvalid');
  if(!unknown||!['sourcePending','sharedSupportPending'].includes(r.disposition))continue;
  const action=r.disposition==='sourcePending'?'identifySource':'supportAttribution';
  if(action==='identifySource')unattributedPending++;else sharedSupport++;
  const key=JSON.stringify([r.origin,r.path,r.blob,r.kind,r.lane,r.attribution,action]),g=groups.get(key)||{origin:r.origin,path:r.path,blob:r.blob,kind:r.kind,lane:r.lane,attribution:r.attribution,action,rows:[]};
  g.rows.push({coordinate:coord(r),inputFingerprint:r.valueFingerprint,rootArray:r.rootArray});groups.set(key,g);
  bump(byOrigin,r.origin);bump(byAction,action);
 }
 const candidates=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([key,g])=>{
  const neighboringSources=[...(neighbors.get(fileKey(g))||new Map()).values()].sort((a,b)=>cmp(a.sourceId,b.sourceId));
  const context=neighboringSources.length===0?'noNamedNeighbor':neighboringSources.length===1?'oneNamedNeighbor':'multipleNamedNeighbors';
  const rows=g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate));bump(byContext,context,rows.length);
  return {...g,groupId:'attribution:'+digest(key),rowFingerprint:digest(rows),context,neighboringSources,rows,decision:'unresolved'};
 });
 assert(namedPending+unattributedPending===manifest.counts.sourcePending&&sharedSupport===manifest.counts.sharedSupportPending&&candidates.reduce((n,g)=>n+g.rows.length,0)===unattributedPending+sharedSupport,'functionalAttributionDenominatorMismatch');
 const summary={groups:candidates.length,rows:unattributedPending+sharedSupport,namedPending,unattributedPending,sharedSupport,byOrigin,byAction,byContext};
 return seal({schemaVersion:'dnd-upstream-functional-attribution-worksheet.v1',commits:plan.commits,inputPlan:pf,manifest:mf,summary,candidates,scope:'privateAttributionEvidenceOnly',ownership:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildAttributionWorksheet};
