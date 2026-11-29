'use strict';
// Private residual inventory of exact selected auxiliary observations; no
// classification or disposition is inferred from collection names.
const {digest}=require('./integrated-review');
const {prepareAuxiliaryDisposition}=require('./functional-auxiliary-disposition');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function buildResidualInventory(manifest){
 const {worksheet}=prepareAuxiliaryDisposition(manifest),groups=new Map();
 let rows=0,preserved=0;
 for(const g of worksheet.candidates){
  if(g.category!=='unclassifiedCollection')continue;
  const key=JSON.stringify([g.origin,g.path,g.kind,g.lane]),group=groups.get(key)||{origin:g.origin,path:g.path,kind:g.kind,lane:g.lane,sourceGroups:[],rows:0};
  const n=g.rows.length;rows+=n;preserved+=g.rows.filter(r=>r.referenceId).length;group.rows+=n;
  group.sourceGroups.push({sourceId:g.sourceId,groupId:g.groupId,rowFingerprint:g.rowFingerprint,rows:g.rows});groups.set(key,group);
 }
 const collections=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([,g])=>({...g,sourceGroups:g.sourceGroups.sort((a,b)=>cmp(a.groupId,b.groupId))}));
 assert(rows===collections.reduce((n,g)=>n+g.rows,0)&&preserved===rows,'functionalResidualCoverageMismatch');
 const byOrigin={main:0,homebrew:0},byFamily=Object.create(null);
 for(const g of collections)byOrigin[g.origin]+=g.rows;
 for(const g of worksheet.candidates)if(g.category==='unclassifiedCollection')byFamily[g.family]=(byFamily[g.family]||0)+g.rows.length;
 const summary={rows,preserved,collections:collections.length,sourceGroups:collections.reduce((n,g)=>n+g.sourceGroups.length,0),byOrigin,byFamily};
 const body={schemaVersion:'dnd-upstream-functional-residual-inventory.v1',commits:manifest.commits,manifest:manifest.fingerprint,worksheet:worksheet.fingerprint,summary,collections,scope:'unclassifiedSelectedAuxiliaryEvidenceOnly',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildResidualInventory};
