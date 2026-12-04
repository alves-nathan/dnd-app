'use strict';
// Directional edition review of exact physical relationships, never a
// blanket edition equivalence or automatic source/feature approval.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const era=v=>['2014','2024'].includes(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const grantId=r=>JSON.stringify(['crossOwnerGrant',r.recipientId,r.field,r.index]);
const edgeId=e=>JSON.stringify(['typedEdge',e.fromId,e.relation,e.path,e.targetId]);
const knownRelations=new Set(['classOwner','subclassOwner','featureGrant','progressionFeature','spellClass','spellClassVariant','originParent','variantBase','speciesOwner']);
function createEditionReviewSession(report){
 const {fingerprint,...body}=report;
 assert(report.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&digest(body)===fingerprint&&report.runtimeEligible===false&&report.executable===false&&report.semanticClosure==='notEstablished'&&Array.isArray(report.edges)&&Array.isArray(report.crossOwnerGrantContract?.records),'functionalEditionReviewBindingMismatch');
 const records=[],ids=new Set(),summary={typedEdges:report.edges.length,crossOwnerGrants:report.crossOwnerGrantContract.records.length,sameEra:0,reviewRequired:0,unknownEra:0,mixedEra:0,eligibleContext:0,byRelation:{}};
 function add(id,relation,witness,eras,structure,contextEra,eligible){
  assert(!ids.has(id),'functionalEditionReviewDuplicateRelationship');ids.add(id);
  const known=eras.every(era);
  if(known&&new Set(eras).size===1){summary.sameEra++;return;}
  const status=known?'mixedEra':'unknownEra';
  const mayReview=known&&structure==='structureVerified'&&era(contextEra)&&eligible;
  const allowedDispositions=['keepPending','declineCompatibility',...(mayReview?['allowBoundedRelationContext']:[])];
  const r=seal({id,relation,witnessFingerprint:digest(witness),eras,contextEra:contextEra??null,status,structure,allowedDispositions,semanticClosure:'notEstablished',runtimeEligible:false});
  records.push(r);summary.reviewRequired++;summary[status]++;
  if(mayReview)summary.eligibleContext++;
  const counts=summary.byRelation[relation]??={reviewRequired:0,mixedEra:0,unknownEra:0,eligibleContext:0};
  counts.reviewRequired++;counts[status]++;if(mayReview)counts.eligibleContext++;
 }
 for(const e of report.edges){
  const s=e.classLinkContract??e.remainingLinkContract;
  add(edgeId(e),e.relation,e,[e.fromEra??null,e.targetEra??null],s?.status??'structurePending',e.fromEra,knownRelations.has(e.relation)&&e.status==='resolvedIdentity');
 }
 for(const r of report.crossOwnerGrantContract.records){
  add(grantId(r),'crossOwnerGrant',r,[r.recipientEra,r.ownerEra??null,r.featureEra,r.declaringOwnerEra??null],r.status,r.recipientEra,r.literalDeclaration===true);
 }
 assert(summary.sameEra+summary.reviewRequired===summary.typedEdges+summary.crossOwnerGrants&&summary.reviewRequired===summary.unknownEra+summary.mixedEra,'functionalEditionReviewAccountingMismatch');
 records.sort((a,b)=>cmp(a.id,b.id));
 const worksheet=seal({schemaVersion:'dnd-upstream-edition-review.v1',reportFingerprint:fingerprint,summary,records,scope:'privateDirectionalRelationshipReview',semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 const expected=new Map(records.map(r=>[r.id,JSON.parse(JSON.stringify(r))])),wf=worksheet.fingerprint;
 const template={schemaVersion:'dnd-upstream-edition-decisions.v1',worksheetFingerprint:wf,decisions:records.map(r=>({id:r.id,recordFingerprint:r.fingerprint,disposition:null,contextEra:null,reviewer:'',reason:'',ruleReference:''}))};
 function apply(doc){
  assert(doc?.schemaVersion===template.schemaVersion&&doc.worksheetFingerprint===wf&&Array.isArray(doc.decisions),'functionalEditionDecisionBindingMismatch');
  const selected=new Map();
  for(const d of doc.decisions){
   const r=expected.get(d?.id);
   assert(r&&!selected.has(d.id)&&r.fingerprint===d.recordFingerprint,'functionalEditionDecisionBindingMismatch');
   assert(d.disposition===null?d.contextEra===null:r.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason)&&text(d.ruleReference)&&(d.disposition==='allowBoundedRelationContext'?d.contextEra===r.contextEra:d.contextEra===null),'functionalEditionDispositionInvalid');
   selected.set(d.id,d.disposition===null?null:{disposition:d.disposition,contextEra:d.contextEra,reviewer:d.reviewer,reason:d.reason,ruleReference:d.ruleReference});
  }
  const counts={reviewRequired:expected.size,allowedContext:0,declined:0,retainedOrUndecided:0,semanticPending:expected.size};
  const resultRecords=[...expected.values()].map(r=>{
   const decision=selected.get(r.id)??null;
   counts[decision?.disposition==='allowBoundedRelationContext'?'allowedContext':decision?.disposition==='declineCompatibility'?'declined':'retainedOrUndecided']++;
   return {id:r.id,recordFingerprint:r.fingerprint,witnessFingerprint:r.witnessFingerprint,decision,semanticClosure:'notEstablished',runtimeEligible:false};
  });
  assert(counts.allowedContext+counts.declined+counts.retainedOrUndecided===counts.reviewRequired,'functionalEditionReviewAccountingMismatch');
  return seal({schemaVersion:'dnd-upstream-edition-disposition.v1',reportFingerprint:fingerprint,worksheetFingerprint:wf,summary:counts,records:resultRecords,semanticClosure:'notEstablished',grantAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:{worksheet,decisionsTemplate:template},apply};
}
module.exports={createEditionReviewSession,grantId,edgeId};
