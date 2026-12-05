'use strict';
// Literal source-code occurrence evidence over the observed input plan.
// Not a reference resolver: no inferred defaults, alias, source migration,
// exclusion or runtime activation, including for zero observed matches.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {scan,category,parseUid}=require('./tag-uid-preview');
const {collectStructuredUidSources}=require('./functional-identity-structured-uids');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const sealed=r=>{const {fingerprint,...body}=r;return digest(body)===fingerprint;};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const ptr=v=>String(v).replace(/~/g,'~0').replace(/\//g,'~1');
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const text=v=>typeof v==='string'&&v.trim().length>0;
const sourceFields=new Set(['source','classSource','subclassSource','raceSource','baseSource','itemSource','featSource','spellSource','backgroundSource','monsterSource','optionalfeatureSource','findWith']);
const metadataFields=new Set(['dependencies','includes','otherSources']);
function buildIdentityReferenceReview(plan,manifest,snapshots,identity){
 assert(sealed(plan)&&sealed(manifest)&&sealed(identity)&&plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&identity.schemaVersion==='dnd-upstream-source-identity-evidence.v1'&&manifest.bindings.inputPlan===plan.fingerprint&&identity.bindings.inputPlan===plan.fingerprint&&digest(plan.commits)===digest(manifest.commits)&&digest(plan.commits)===digest(identity.commits)&&identity.approval===false&&identity.runtimeEligible===false&&plan.executable===false&&manifest.runtimeEligible===false,'functionalIdentityReferenceBindingMismatch');
 const candidates=new Map(),codes=new Map(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 assert(ledger.size===manifest.ledger.length&&ledger.size===plan.rows.length,'functionalIdentityReferenceCoverageMismatch');
 for(const r of identity.records){
  const [origin,code]=JSON.parse(r.selectionId);
  assert(origin==='homebrew'&&text(code)&&!candidates.has(r.selectionId)&&sealed(r)&&r.decision==='unresolved'&&r.approval===false&&r.runtimeEligible===false,'functionalIdentityReferenceCandidateMismatch');
  const c={identity:r,code,occurrences:[],seen:new Set()};
  candidates.set(r.selectionId,c);
  const list=codes.get(norm(code))||[];list.push(c);codes.set(norm(code),list);
 }
 assert(candidates.size===identity.summary.pendingSources,'functionalIdentityReferenceCoverageMismatch');
 const summary={sources:candidates.size,rowsScanned:0,selectedRowsScanned:0,matchedRows:0,occurrences:0,caseCandidateOccurrences:0,exactOccurrences:0,withOccurrences:0,withoutOccurrences:0,malformedMarkupStrings:0,unsupportedReferenceTags:0,depthLimitedValues:0,structuredUids:{parsed:0,unsupported:0,defaulted:0,selectors:0},sourceReviewRoutes:{},byChannel:{},byOrigin:{},byDisposition:{}};
 let lastFile,json;
 const seenRows=new Set();
 for(const r of plan.rows){
  const k=coordinate(r),l=ledger.get(k);
  assert(l&&!seenRows.has(k)&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalIdentityReferenceLedgerMismatch');seenRows.add(k);
  const snap=snapshots[r.origin],file=JSON.stringify([r.origin,r.path]);
  const value=readPendingValue(r,snap,plan.commits[r.origin],()=>{
   if(file!==lastFile){json=snap.readJson(r.path);lastFile=file;}
   return json;
  });
  summary.rowsScanned++;if(r.disposition==='included')summary.selectedRowsScanned++;
  let matched=false;
  const emit=(code,channel,p,extra={})=>{
   if(!text(code))return;
   const list=codes.get(norm(code));if(!list)return;
   for(const c of list){
    const match=code===c.code?'exactLiteral':'normalizedCandidate';
    const occurrence={coordinate:k,inputFingerprint:r.valueFingerprint,origin:r.origin,disposition:r.disposition,channel,path:p,code,match,...extra};
    const id=digest(occurrence);
    if(c.seen.has(id))continue;c.seen.add(id);c.occurrences.push(occurrence);matched=true;
    summary.occurrences++;summary[match==='exactLiteral'?'exactOccurrences':'caseCandidateOccurrences']++;
    for(const [o,v] of [[summary.byChannel,channel],[summary.byOrigin,r.origin],[summary.byDisposition,r.disposition]])o[v]=(o[v]||0)+1;
   }
  };
  function walk(v,p,field,depth){
   if(depth>100){summary.depthLimitedValues++;return;}
   if(typeof v==='string'){
    if(sourceFields.has(field))emit(v,'structuredSourceField',p);
    if(v.includes('{@')){
     const parsed=scan(v);
     if(parsed.error){summary.malformedMarkupStrings++;return;}
     for(const n of parsed.nodes){
      if(category(n.tag)!=='reference')continue;
      const uid=parseUid(n.tag,n.parts,{allowDisplay:true});
      if(uid.status){summary.unsupportedReferenceTags++;continue;}
      // Only literal source positions, never the parser's inferred defaults.
      const slots=n.tag==='subclass'?[[2,'classSource'],[3,'source']]:n.tag==='classFeature'?[[2,'classSource'],[4,'source']]:n.tag==='subclassFeature'?[[2,'classSource'],[4,'subclassSource'],[6,'source']]:[[1,'source']];
      for(const [i,role] of slots)if(n.parts[i])emit(n.parts[i],'explicitInlineSource',p,{tag:n.tag,start:n.start,slot:i,role});
     }
    }
    return;
   }
   if(Array.isArray(v)){v.forEach((x,i)=>walk(x,p+'/'+i,field,depth+1));return;}
   if(v===null||typeof v!=='object')return;
   for(const [f,x] of Object.entries(v)){
    const at=p+'/'+ptr(f);
    // Metadata maps are examined as literal keys/values, not dependency resolution.
    if(metadataFields.has(f)&&x&&typeof x==='object'&&!Array.isArray(x))for(const [kind,entries] of Object.entries(x)){
     const kp=at+'/'+ptr(kind);
     if(Array.isArray(entries))entries.forEach((entry,i)=>emit(entry,'metadataSourceList',kp+'/'+i));
     else if(entries&&typeof entries==='object')for(const [code,target] of Object.entries(entries)){
      emit(code,'metadataSourceMapKey',kp+'/'+ptr(code));emit(target,'metadataSourceMapValue',kp+'/'+ptr(code));
     }
    }
    walk(x,at,f,depth+1);
   }
  }
  walk(value,'',r.kind,0);
  const uids=collectStructuredUidSources(value,r.kind,(code,p,extra)=>emit(code,'explicitStructuredUidSource',p,extra));
  for(const k of Object.keys(summary.structuredUids))summary.structuredUids[k]+=uids[k];
  if(matched)summary.matchedRows++;
 }
 const records=[...candidates.values()].map(c=>{
  const occurrences=c.occurrences.sort((a,b)=>cmp(a.coordinate,b.coordinate)||cmp(a.path,b.path)||cmp(a.channel,b.channel)||cmp(digest(a),digest(b)));
  summary[occurrences.length?'withOccurrences':'withoutOccurrences']++;
  const mainCandidates=c.identity.mainNamespaceCandidates??[],brewCandidates=c.identity.brewNamespaceCandidates??[];
  const evidence={mainNamespaceCandidates:mainCandidates,brewNamespaceCandidates:brewCandidates,indexEntries:c.identity.indexEntries?.length??0,declarations:c.identity.declarations?.length??0,exactMainOccurrences:0,exactBrewOccurrences:0,normalizedOccurrences:0};
  for(const o of occurrences){
   if(o.match==='normalizedCandidate')evidence.normalizedOccurrences++;
   else evidence[o.origin==='main'?'exactMainOccurrences':'exactBrewOccurrences']++;
  }
  const route=c.identity.selectedRows.length?'selectedRootIdentityReview':mainCandidates.length?'namespaceCollisionReview':evidence.declarations||evidence.indexEntries?'literalDeclarationReview':evidence.exactBrewOccurrences?'brewReferenceEvidenceReview':occurrences.length?'otherReferenceEvidenceReview':'unobservedInCoveredChannelsReview';
  summary.sourceReviewRoutes[route]=(summary.sourceReviewRoutes[route]||0)+1;
  return seal({selectionId:c.identity.selectionId,identityFingerprint:c.identity.fingerprint,selectedRows:c.identity.selectedRows.length,occurrences,evidence,route,allowedDispositions:['keepPending','retainUnresolvedEvidence'],identityEstablished:false,approval:false,runtimeEligible:false});
 }).sort((a,b)=>cmp(a.selectionId,b.selectionId));
 assert(summary.rowsScanned===plan.rows.length&&summary.occurrences===records.reduce((n,r)=>n+r.occurrences.length,0)&&summary.withOccurrences+summary.withoutOccurrences===summary.sources&&Object.values(summary.sourceReviewRoutes).reduce((n,v)=>n+v,0)===summary.sources,'functionalIdentityReferenceCoverageMismatch');
 const worksheet=seal({schemaVersion:'dnd-upstream-identity-reference-review.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,identityEvidence:identity.fingerprint},coverage:'observedPlanStructuredFieldsMetadataMapsAndExplicitInlineAndBoundedStructuredUidSlotsOnly',absenceEstablished:false,summary,records,complete:false,runtimeEligible:false,executable:false});
 return {worksheet,decisionsTemplate:{schemaVersion:'dnd-upstream-identity-reference-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:records.map(r=>({selectionId:r.selectionId,recordFingerprint:r.fingerprint,disposition:null,reviewer:'',reason:''}))}};
}
function applyIdentityReferenceReview(prepared,doc){
 const w=prepared.worksheet;
 assert(w.schemaVersion==='dnd-upstream-identity-reference-review.v1'&&sealed(w)&&w.absenceEstablished===false&&w.runtimeEligible===false&&doc?.schemaVersion==='dnd-upstream-identity-reference-decisions.v1'&&doc.worksheetFingerprint===w.fingerprint&&Array.isArray(doc.decisions),'functionalIdentityReferenceDecisionMismatch');
 const byId=new Map(w.records.map(r=>[r.selectionId,r])),choices=new Map();
 for(const d of doc.decisions){
  const r=byId.get(d?.selectionId);
  assert(r&&sealed(r)&&!choices.has(d.selectionId)&&d.recordFingerprint===r.fingerprint,'functionalIdentityReferenceDecisionMismatch');
  assert(d.disposition===null||r.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason),'functionalIdentityReferenceDispositionInvalid');
  choices.set(d.selectionId,d.disposition===null?null:{selectionId:d.selectionId,recordFingerprint:d.recordFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason});
 }
 const records=w.records.map(r=>({selectionId:r.selectionId,recordFingerprint:r.fingerprint,decision:choices.get(r.selectionId)??null,identityEstablished:false,approval:false,runtimeEligible:false}));
 const retained=records.filter(r=>r.decision?.disposition==='retainUnresolvedEvidence').length;
 return seal({schemaVersion:'dnd-upstream-identity-reference-disposition.v1',commits:w.commits,bindings:{...w.bindings,worksheet:w.fingerprint},records,summary:{...w.summary,retainedUnresolved:retained,identityPending:w.records.length},scope:'privateIdentityEvidenceOnly',absenceEstablished:false,identityMigration:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildIdentityReferenceReview,applyIdentityReferenceReview};
