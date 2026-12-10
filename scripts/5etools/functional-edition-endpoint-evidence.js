'use strict';
// Attribute unknown edition endpoints to retained edition evidence. Never
// resolve the edition using a related owner, chronology, or a name match.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const era=v=>['2014','2024'].includes(v);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function buildEditionEndpointEvidence(items,edges,grants){
 const pending=new Map();
 function observe(id,role){
  const i=items.get(id);
  if(i&&era(i.source?.rulesEra))return;
  const k=id??null,r=pending.get(k)??{itemId:k,occurrences:0,byRole:{}};
  r.occurrences++;bump(r.byRole,role);pending.set(k,r);
 }
 for(const e of edges){
  observe(e.fromId,'typedFrom');observe(e.resolvedItemId,'typedTarget');
 }
 for(const r of grants.records){
  observe(r.recipientId,'grantRecipient');observe(r.ownerId,'grantOwner');observe(r.featureId,'grantFeature');observe(r.declaringOwnerId,'grantDeclarer');
 }
 const records=[],summary={endpoints:pending.size,occurrences:0,byReason:{},byOrigin:{},byKind:{}};
 for(const r of pending.values()){
  const i=items.get(r.itemId),p=i?.provenance,e=i?.metadata?.sourceEditionEvidence;
  const reason=!i?'endpointMissing':e?.status==='conflict'?'conflictingEditionEvidence':e?.status==='unknown'?'editionEvidenceAbsent':e?.status==='explicit'?'editionProjectionMismatch':'editionEvidenceNotRetained';
  const origin=p?.origin==='5etools'?'main':p?.origin==='homebrew'?'homebrew':'unknown';
  const kind=i?.kind??'missing';
  records.push({...r,origin,kind,reason,...(i?{itemFingerprint:digest(i),sourceId:i.source?.id??null,editionEvidence:e??null}:{}),semanticClosure:'notEstablished',runtimeEligible:false});
  summary.occurrences+=r.occurrences;bump(summary.byReason,reason);bump(summary.byOrigin,origin);bump(summary.byKind,kind);
 }
 records.sort((a,b)=>cmp(a.itemId??'',b.itemId??''));
 assert(records.length===summary.endpoints&&Object.values(summary.byReason).reduce((n,x)=>n+x,0)===summary.endpoints,'functionalEditionEndpointAccountingMismatch');
 return {summary,records,scope:'unknownEndpointEvidenceOnly',semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={buildEditionEndpointEvidence};
