'use strict';
// Lookup of a single declared item-to-table relationship, never a global alias or a loot roll.
const {digest}=require('./integrated-review');
const {prepareLinkedLootReview,applyLinkedLootReview}=require('./functional-linked-loot-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const text=v=>typeof v==='string'&&v.trim().length>0;
const key=(...v)=>JSON.stringify(v);
function createLinkedLootSession(plan,manifest,report,decisions){
 const {worksheet,decisionsTemplate}=prepareLinkedLootReview(plan,manifest,report);
 const disposition=applyLinkedLootReview(plan,manifest,report,decisions??decisionsTemplate);
 const claims=new Map(worksheet.candidates.map(c=>[key(c.coordinate,c.source,c.legacyName),c]));
 const dispositions=new Map(disposition.records.map(r=>[r.claimId,r]));
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 const edges=new Map();
 for(const row of report.records.filter(r=>r.shape==='linkedLootDeclaration'&&r.status==='structuralShapeVerified')){
  const declaration=ledger.get(row.coordinate);
  assert(declaration&&declaration.inputFingerprint===row.inputFingerprint&&declaration.sourceId===key('main',null),'functionalLinkedLootContextDeclarationMismatch');
  for(const e of row.linkedLootEdges){
   const edgeKey=key(row.coordinate,e.source,e.name,e.table);
   assert(!edges.has(edgeKey),'functionalLinkedLootContextDuplicateEdge');
   const exact=e.status==='endpointWitnessesVerified';
   const claim=exact?null:claims.get(key(row.coordinate,e.source,e.name));
   assert(exact||claim,'functionalLinkedLootContextClaimMismatch');
   const decision=claim?dispositions.get(claim.claimId):null;
   let output,table,mode='pending',reason='endpointEvidencePending';
   if(exact||decision?.lookup){
    assert(e.tableStatus==='physicalTableVerified'&&e.tables.length===1,'functionalLinkedLootContextTableMismatch');
    table=e.tables[0];
    const t=ledger.get(table.coordinate);
    assert(t&&table.sourceId===key('main',e.source)&&t.sourceId===table.sourceId&&t.inputFingerprint===table.inputFingerprint&&t.status===table.ledgerStatus,'functionalLinkedLootContextTableMismatch');
    if(exact){
     assert(e.itemStatus==='reviewVariantOutputVerified'&&e.endpointEvidenceStatus==='exactEndpointWitness'&&e.outputs.length===1,'functionalLinkedLootContextOutputMismatch');
     output=e.outputs[0];
     const l=ledger.get(output.template),b=ledger.get(output.base);
     assert(l&&b&&l.sourceId===key('main',e.source)&&l.outputs.some(o=>o.id===output.id&&o.packId===output.packId&&o.fingerprint===output.outputFingerprint),'functionalLinkedLootContextOutputMismatch');
     mode='exact';reason='editionReviewPending';
    }else{
     assert(claim.eligible&&claim.edges.some(x=>x.edgeFingerprint===digest(e))&&decision.lookup.tables.some(t=>digest(t)===digest(table)),'functionalLinkedLootContextClaimMismatch');
     output=decision.lookup.output;mode='reviewedLocalWitness';reason='editionReviewPending';
    }
   }else if(decision?.decision?.disposition==='decline')reason='lookupDeclined';
   else if(claim.eligible)reason='lookupDecisionPending';
   const edge=seal({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,source:e.source,name:e.name,tableName:e.table,edgeFingerprint:digest(e),mode,reason,...(claim?{claimFingerprint:claim.fingerprint}:{}),...(output?{output:clone(output),table:clone(table)}:{})});
   edges.set(edgeKey,edge);
  }
 }
 assert(edges.size===worksheet.summary.edges,'functionalLinkedLootContextCoverageMismatch');
 const summary={edges:edges.size,exact:[...edges.values()].filter(e=>e.mode==='exact').length,reviewedLocalWitness:[...edges.values()].filter(e=>e.mode==='reviewedLocalWitness').length,pending:[...edges.values()].filter(e=>e.mode==='pending').length};
 assert(summary.exact===worksheet.summary.exactEdges&&summary.reviewedLocalWitness===disposition.summary.acceptedEdges,'functionalLinkedLootContextCoverageMismatch');
 const prepared=seal({schemaVersion:'dnd-upstream-linked-loot-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,evidence:report.fingerprint,disposition:disposition.fingerprint},summary,edges:[...edges.values()].map(({coordinate,source,name,tableName,fingerprint,mode})=>({coordinate,source,name,tableName,fingerprint,mode})),semanticClosure:'notEstablished',aliasEstablished:false,runtimeEligible:false,executable:false});
 const contextFingerprint=prepared.fingerprint;
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-linked-loot-request.v1'&&request.contextFingerprint===contextFingerprint&&['2014','2024'].includes(request.rulesEra)&&[request.coordinate,request.source,request.name,request.tableName].every(text),'functionalLinkedLootContextRequestInvalid');
  const edge=edges.get(key(request.coordinate,request.source,request.name,request.tableName)),review=request.editionReview;
  if(review!==undefined)assert(edge&&edge.mode!=='pending'&&review&&review.edgeFingerprint===edge.fingerprint&&review.contextFingerprint===contextFingerprint&&review.rulesEra===request.rulesEra&&typeof review.compatible==='boolean'&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference),'functionalLinkedLootContextEditionMismatch');
  let status='contextPending',reason='declarationNotFound',lookup;
  if(edge){
   reason=edge.reason;
   if(reason==='lookupDeclined')status='contextNotSatisfied';
   if(edge.mode!=='pending'){
    if(!review)reason='editionReviewPending';
    else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
    else{status='contextSatisfied';reason='reviewedDeclaredRelationship';lookup={mode:edge.mode,declarationCoordinate:edge.coordinate,declarationInputFingerprint:edge.inputFingerprint,output:clone(edge.output),table:clone(edge.table)};}
   }
  }
  return seal({schemaVersion:'dnd-upstream-linked-loot-result.v1',contextFingerprint,requestFingerprint:digest(request),status,reason,...(lookup?{lookup}:{}),aliasEstablished:false,writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared,evaluate};
}
module.exports={createLinkedLootSession};
