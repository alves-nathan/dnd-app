'use strict';
// Pinned Renderer.redirect: a declared one-step redirect is evidence, not
// an effective selection, migration authorization or spell grant.
const {digest}=require('./integrated-review');
const {parseUid}=require('./tag-uid-preview');
const {readPendingValue}=require('./functional-pending-materialization');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const path='data/generated/gendata-tag-redirects.json',page='spells.html';
const text=v=>typeof v==='string'&&v.trim().length>0;
const hash=(name,source)=>[name,source].map(v=>encodeURIComponent(v.toLowerCase()).toLowerCase()).join('_');
function buildSpellRedirectEvidence(plan,manifest,snapshot,roots,items,typed,edges){
 const rows=plan.rows.filter(r=>r.origin==='main'&&r.path===path&&r.kind===page);
 const summary={tableEntries:0,redirectsVerified:0,redirectsPending:0,structuredReferences:0,migratedReverseWitnesses:0,migratedReverseRecords:0,byStatus:{},byReferenceStatus:{}};
 if(!rows.length)return {summary,records:[],references:[],reverseWitnesses:[],tableStatus:'notObserved',semanticClosure:'notEstablished',runtimeEligible:false};
 assert(rows.length===1&&rows[0].rootArray===false,'functionalSpellRedirectCoordinateMismatch');
 const row=rows[0],coordinate=JSON.stringify(['main',path,page,null]),ledger=manifest.ledger.filter(l=>l.coordinate===coordinate);
 assert(ledger.length===1&&ledger[0].inputFingerprint===row.valueFingerprint&&ledger[0].sourceId===row.sourceId,'functionalSpellRedirectLedgerMismatch');
 const table=readPendingValue(row,snapshot,plan.commits.main);
 assert(table&&typeof table==='object'&&!Array.isArray(table),'functionalSpellRedirectTableInvalid');
 const rootIndex=new Map(),outputIndex=new Map(),itemById=new Map(items.map(i=>[i.id,i]));
 function push(map,k,v){const a=map.get(k)??[];a.push(v);map.set(k,a);}
 for(const r of roots.records){
  if(r.origin!=='main'||r.kind!=='spell')continue;
  const [kind,name,source]=JSON.parse(r.key);
  if(kind==='spell'&&text(name)&&text(source))push(rootIndex,hash(name,source),r);
 }
 for(const i of items){
  const p=i.provenance;
  if(i.kind!=='spell'||p?.origin!=='5etools'||i.metadata?.versionOrigin)continue;
  const [kind,name,source]=JSON.parse(p.entityKey);
  if(kind==='spell'&&text(name)&&text(source))push(outputIndex,hash(name,source),i);
 }
 function endpoint(h){
  const rs=rootIndex.get(h)??[],os=outputIndex.get(h)??[];
  if(rs.length!==1||os.length!==1)return null;
  const r=rs[0],i=os[0],p=i.provenance;
  if(p.path!==r.path||p.index!==r.index||p.blob!==r.blob||p.entityKey!==r.key||p.commit!==plan.commits.main)return null;
  return {itemId:i.id,coordinate:JSON.stringify(['main',r.path,r.kind,r.index]),itemFingerprint:digest(i),rulesEra:i.source.rulesEra};
 }
 const records=[],verified=new Map();
 for(const [from,value] of Object.entries(table)){
  summary.tableEntries++;
  const to=typeof value==='string'?value:null;
  let status,source,target;
  if(!text(from)||!text(to)||from===to)status='unsupportedRedirect';
  else if(Object.hasOwn(table,to))status='redirectChainPending';
  else{source=endpoint(from);target=endpoint(to);status=source&&target?'qualifiedRedirectVerified':'endpointPending';}
  bump(summary.byStatus,status);
  const record={fromHash:from,witnessFingerprint:digest(value),status,...(source?{source}:{}),...(target?{target}:{}),semanticClosure:'notEstablished',runtimeEligible:false};
  records.push(record);
  if(status==='qualifiedRedirectVerified'){summary.redirectsVerified++;verified.set(from,record);}else summary.redirectsPending++;
 }
 const references=[],byOwnerTarget=new Map(),redirectFingerprints=new WeakMap();
 function cachedRedirectFingerprint(r){let fp=redirectFingerprints.get(r);if(!fp){fp=digest(r);redirectFingerprints.set(r,fp);}return fp;}
 for(const e of edges){
  if(e.family!=='structuredSpell'||e.relation!=='additionalSpell'||typeof e.raw!=='string'||itemById.get(e.fromId)?.provenance?.origin!=='5etools')continue;
  const parsed=parseUid('spell',e.raw.split('|'),{spellQualifier:true});
  if(parsed.status||!text(parsed.target?.name)||!text(parsed.target?.source))continue;
  const r=verified.get(hash(parsed.target.name,parsed.target.source));
  if(!r)continue;
  summary.structuredReferences++;
  const status=e.targetId===r.source.itemId&&['resolvedIdentity','defaultIdentityCandidate'].includes(e.status)?'redirectWitnessBound':'sourceReferencePending';
  bump(summary.byReferenceStatus,status);
  const record={ownerId:e.fromId,path:e.path,rawFingerprint:digest(e.raw),context:e.context,sourceReferenceStatus:e.status,redirectFingerprint:cachedRedirectFingerprint(r),sourceId:r.source.itemId,targetId:r.target.itemId,status,...(parsed.qualifier?{qualifier:parsed.qualifier}:{}),effectiveRedirect:'notEstablished',runtimeEligible:false};
  references.push(record);
  if(status==='redirectWitnessBound')push(byOwnerTarget,JSON.stringify([e.fromId,r.target.itemId]),record);
 }
 const reverseWitnesses=[];
 for(const r of typed.alternativeSpellForward.records){
  if(r.status!=='selectorOrMigrationPending')continue;
  const candidates=byOwnerTarget.get(JSON.stringify([r.ownerId,r.spellId]))??[];
  if(!candidates.length)continue;
  summary.migratedReverseRecords++;summary.migratedReverseWitnesses+=candidates.length;
  reverseWitnesses.push({forwardFingerprint:digest(r),spellId:r.spellId,ownerId:r.ownerId,witnessFingerprints:candidates.map(digest).sort(cmp),status:'declaredMigrationCorroborated',effectiveRedirect:'notEstablished',grantAuthorized:false,runtimeEligible:false});
 }
 records.sort((a,b)=>cmp(a.fromHash,b.fromHash));references.sort((a,b)=>cmp(a.ownerId,b.ownerId)||cmp(a.path,b.path));reverseWitnesses.sort((a,b)=>cmp(a.forwardFingerprint,b.forwardFingerprint));
 assert(summary.tableEntries===summary.redirectsVerified+summary.redirectsPending&&summary.structuredReferences===references.length&&summary.migratedReverseRecords===reverseWitnesses.length,'functionalSpellRedirectAccountingMismatch');
 return {summary,tableStatus:'physicalTableVerified',tableEvidence:{coordinate,blob:row.blob,inputFingerprint:row.valueFingerprint,ledgerStatus:ledger[0].status},records,references,reverseWitnesses,semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={buildSpellRedirectEvidence};
