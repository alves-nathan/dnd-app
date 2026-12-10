'use strict';
// Explicit local linked-loot lookup disposition. Never register a global
// alias, rewrite an item, grant a relationship, or enable a runtime consumer.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const text=v=>typeof v==='string'&&v.trim().length>0;
const seal=body=>({...body,fingerprint:digest(body)});
const key=(...v)=>JSON.stringify(v);
function prepareLinkedLootReview(plan,manifest,report){
 const {fingerprint,...body}=report;
 assert(report.schemaVersion==='dnd-upstream-functional-mechanical-support-evidence.v1'&&digest(body)===fingerprint&&digest(report.commits)===digest(plan.commits)&&report.bindings.inputPlan===plan.fingerprint&&report.bindings.manifest===manifest.fingerprint&&report.scope==='privateMechanicalSupportEvidenceOnly'&&report.approval===false&&report.complete===false&&report.runtimeEligible===false&&report.executable===false,'functionalLinkedLootReviewBindingMismatch');
 const groups=new Map(),seen=new Set(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 let edges=0,exact=0,pending=0;
 for(const r of report.records.filter(r=>r.shape==='linkedLootDeclaration')){
  if(r.status!=='structuralShapeVerified')continue;
  for(const e of r.linkedLootEdges){
   const edgeKey=key(r.coordinate,e.source,e.name,e.table);
   assert(!seen.has(edgeKey)&&e.runtimeEligible===false&&e.semanticClosure==='notEstablished','functionalLinkedLootReviewEdgeMismatch');seen.add(edgeKey);edges++;
   if(e.status==='endpointWitnessesVerified'){exact++;continue;}
   assert(e.status==='endpointEvidencePending','functionalLinkedLootReviewEdgeMismatch');pending++;
   const k=key(r.coordinate,e.source,e.name),g=groups.get(k)||{coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,source:e.source,legacyName:e.name,edges:[],witness:e.nameWitness??null};
   assert(digest(g.witness)===digest(e.nameWitness??null),'functionalLinkedLootReviewEdgeMismatch');
   g.edges.push({table:e.table,tableStatus:e.tableStatus,endpointEvidenceStatus:e.endpointEvidenceStatus,tables:e.tables,edgeFingerprint:digest(e)});
   groups.set(k,g);
  }
 }
 assert(edges===report.summary.linkedLootEdges&&exact===(report.summary.linkedLootByStatus.endpointWitnessesVerified||0)&&pending===(report.summary.linkedLootByStatus.endpointEvidencePending||0),'functionalLinkedLootReviewAccountingMismatch');
 const candidates=[];
 let eligibleEdges=0;
 for(const [k,g] of groups){
  g.edges.sort((a,b)=>cmp(a.table,b.table));
  const w=g.witness;
  let eligible=false;
  if(w?.status==='prefixReviewOutputWitness'){
   const pair=w.pairs?.[0],out=w.outputs?.[0];
   assert(w.pairs?.length===1&&w.outputs?.length===1&&w.aliasEstablished===false&&w.runtimeEligible===false&&w.semanticClosure==='notEstablished'&&g.source==='DMG'&&pair.source===g.source&&pair.baseSource==='PHB'&&pair.template.sourceId===key('main','DMG')&&pair.base.sourceId===key('main','PHB'),'functionalLinkedLootReviewWitnessMismatch');
   const match=/^(.+) \+([123])$/.exec(g.legacyName);
   assert(match&&match[1]===pair.baseName&&pair.name==='+'+match[2]+' '+match[1],'functionalLinkedLootReviewWitnessMismatch');
   const t=ledger.get(pair.template.coordinate),b=ledger.get(pair.base.coordinate);
   assert(t&&b&&t.sourceId===pair.template.sourceId&&b.sourceId===pair.base.sourceId&&t.inputFingerprint===pair.template.inputFingerprint&&b.inputFingerprint===pair.base.inputFingerprint&&t.status===pair.template.ledgerStatus&&b.status===pair.base.ledgerStatus&&t.outputs.some(o=>o.id===out.id&&o.packId===out.packId&&o.fingerprint===out.outputFingerprint),'functionalLinkedLootReviewWitnessMismatch');
   eligible=g.edges.every(e=>e.endpointEvidenceStatus==='prefixReviewOutputWitness'&&e.tableStatus==='physicalTableVerified'&&e.tables.length===1&&e.tables.every(v=>{const l=ledger.get(v.coordinate);return l&&v.sourceId===key('main',g.source)&&l.sourceId===v.sourceId&&l.inputFingerprint===v.inputFingerprint&&l.status===v.ledgerStatus;}));
  }
  if(eligible)eligibleEdges+=g.edges.length;
  const record={...g,claimId:'loot-claim:'+digest(k),eligible,allowedDispositions:eligible?['keepPending','decline','acceptLocalLookupWitness']:['keepPending','decline'],scope:'linkedLootDeclarationOnly',approval:false,runtimeEligible:false};
  candidates.push(seal(record));
 }
 candidates.sort((a,b)=>cmp(a.claimId,b.claimId));
 const summary={edges,exactEdges:exact,pendingEdges:pending,claims:candidates.length,eligibleClaims:candidates.filter(c=>c.eligible).length,eligibleEdges,otherPendingEdges:pending-eligibleEdges};
 assert(candidates.reduce((n,c)=>n+c.edges.length,0)===pending,'functionalLinkedLootReviewAccountingMismatch');
 const worksheet=seal({schemaVersion:'dnd-upstream-linked-loot-review.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,mechanicalEvidence:report.fingerprint},candidates,summary,complete:false,runtimeEligible:false,executable:false});
 return {worksheet,decisionsTemplate:{schemaVersion:'dnd-upstream-linked-loot-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:candidates.map(c=>({claimId:c.claimId,claimFingerprint:c.fingerprint,disposition:null,reviewer:'',reason:''}))}};
}
function applyLinkedLootReview(plan,manifest,report,doc){
 const {worksheet}=prepareLinkedLootReview(plan,manifest,report);
 assert(doc?.schemaVersion==='dnd-upstream-linked-loot-decisions.v1'&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions),'functionalLinkedLootReviewDecisionMismatch');
 const candidates=new Map(worksheet.candidates.map(c=>[c.claimId,c])),decisions=new Map();
 for(const d of doc.decisions){
  const c=candidates.get(d?.claimId);
  assert(c&&!decisions.has(d.claimId)&&d.claimFingerprint===c.fingerprint,'functionalLinkedLootReviewDecisionMismatch');
  assert(d.disposition===null||c.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason),'functionalLinkedLootReviewDispositionInvalid');
  decisions.set(d.claimId,d.disposition===null?null:{claimId:d.claimId,claimFingerprint:d.claimFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason});
 }
 const records=worksheet.candidates.map(c=>({claimId:c.claimId,claimFingerprint:c.fingerprint,edges:c.edges.length,decision:decisions.get(c.claimId)??null,...(decisions.get(c.claimId)?.disposition==='acceptLocalLookupWitness'?{lookup:{coordinate:c.coordinate,source:c.source,legacyName:c.legacyName,output:c.witness.outputs[0],tables:c.edges.map(e=>e.tables[0]),scope:'linkedLootDeclarationOnly'}}:{}),aliasEstablished:false,semanticClosure:'notEstablished',runtimeEligible:false}));
 const accepted=records.filter(r=>r.lookup),declined=records.filter(r=>r.decision?.disposition==='decline'),acceptedEdges=accepted.reduce((n,r)=>n+r.edges,0);
 return seal({schemaVersion:'dnd-upstream-linked-loot-disposition.v1',commits:plan.commits,bindings:{...worksheet.bindings,worksheet:worksheet.fingerprint},records,summary:{...worksheet.summary,acceptedClaims:accepted.length,acceptedEdges,declinedClaims:declined.length,undecidedOrRetainedClaims:records.length-accepted.length-declined.length,semanticPendingEdges:worksheet.summary.pendingEdges},scope:'privateLinkedLootLookupDispositionOnly',aliasEstablished:false,semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
module.exports={prepareLinkedLootReview,applyLinkedLootReview};
