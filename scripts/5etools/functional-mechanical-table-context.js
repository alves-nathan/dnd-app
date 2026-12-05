'use strict';
// Deterministic private table readback. The caller chooses the edition and
// supplies the roll, never infer a ruleset, generate a roll or mutate state.
const {digest}=require('./integrated-review');
const {inspectMechanicalValue}=require('./functional-mechanical-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const clone=v=>JSON.parse(JSON.stringify(v));
const text=v=>typeof v==='string'&&v.trim().length>0;
const contracts={challengeRatingRow:{path:'data/msbcr.json',kind:'cr',category:'challengeRatingSupport'},rollInterval:{path:'data/loot.json',kind:'dragonMundaneItems',category:'lootTableSupport'},indexedTrinket:{path:'data/life.json',kind:'lifeTrinket',category:'lifeTrinketSupport'}};
function createMechanicalTableSession(inputs,evidence){
 const {fingerprint:inf,...ib}=inputs,{fingerprint:ef,...eb}=evidence;
 assert(inputs.schemaVersion==='dnd-upstream-functional-attribution-specialist-inputs.v1'&&digest(ib)===inf&&inputs.approval===false&&inputs.runtimeEligible===false&&evidence.schemaVersion==='dnd-upstream-functional-mechanical-support-evidence.v1'&&digest(eb)===ef&&evidence.bindings.specialistInputs===inf&&evidence.bindings.inputPlan===inputs.bindings.inputPlan&&evidence.bindings.manifest===inputs.bindings.manifest&&digest(evidence.commits)===digest(inputs.commits)&&evidence.approval===false&&evidence.runtimeEligible===false,'functionalMechanicalTableBindingMismatch');
 const raw=new Map();
 for(const i of inputs.items)for(const r of i.records){assert(!raw.has(r.coordinate),'functionalMechanicalTableDuplicateInput');raw.set(r.coordinate,{item:i,row:r});}
 const tables=new Map();
 for(const [shape,c] of Object.entries(contracts)){
  const collections=evidence.collections.filter(x=>x.shape===shape);
  if(!collections.length)continue;
  assert(collections.length===1,'functionalMechanicalTableDuplicateCollection');
  const collection=collections[0];
  if(collection.status!=='collectionStructureVerified')continue;
  const rows=evidence.records.filter(r=>r.shape===shape).map(r=>{
   const v=raw.get(r.coordinate),p=v?.row;
   assert(p&&v.item.route==='mechanicalSupport'&&v.item.category===c.category&&r.workId===v.item.workId&&r.workFingerprint===v.item.fingerprint&&r.category===c.category&&p.origin==='main'&&p.path===c.path&&p.kind===c.kind&&Number.isSafeInteger(p.index)&&p.index>=0&&p.coordinate===JSON.stringify(['main',p.path,p.kind,p.index])&&p.inputFingerprint===r.inputFingerprint&&digest(p.value)===p.inputFingerprint&&r.status==='structuralShapeVerified'&&digest(inspectMechanicalValue(shape,p.value))===digest(r.evidence),'functionalMechanicalTableRowMismatch');
   return {index:p.index,coordinate:p.coordinate,inputFingerprint:p.inputFingerprint,value:clone(p.value)};
  }).sort((a,b)=>a.index-b.index);
  assert(rows.length===collection.observedRows&&rows.length===collection.expectedRows&&rows.every((r,i)=>r.index===i),'functionalMechanicalTableCoverageMismatch');
  if(shape==='challengeRatingRow'){
   const ratings=['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))];
   assert(rows.length===ratings.length&&rows.every((r,i)=>r.value._cr===ratings[i]),'functionalMechanicalTableCoverageMismatch');
  }else if(shape==='indexedTrinket')assert(rows.length===100,'functionalMechanicalTableCoverageMismatch');
  else assert(rows.length>0&&rows[0].value.min===1&&rows[rows.length-1].value.max===100&&rows.every((r,i)=>i===0||r.value.min===rows[i-1].value.max+1),'functionalMechanicalTableCoverageMismatch');
  const table={shape,rows,collectionFingerprint:digest(collection)};
  tables.set(shape,{...table,fingerprint:digest(table)});
 }
 const summary={tables:tables.size,rows:[...tables.values()].reduce((n,t)=>n+t.rows.length,0),byShape:Object.fromEntries([...tables].map(([s,t])=>[s,t.rows.length]))};
 const body={schemaVersion:'dnd-upstream-mechanical-table-context.v1',inputsFingerprint:inf,evidenceFingerprint:ef,summary,tables:[...tables.values()].map(t=>({shape:t.shape,fingerprint:t.fingerprint,rows:t.rows.length})),semanticClosure:'notEstablished',runtimeEligible:false,executable:false};
 const prepared={...body,fingerprint:digest(body)};
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-mechanical-table-request.v1'&&request.contextFingerprint===prepared.fingerprint&&Object.hasOwn(contracts,request.shape)&&['2014','2024'].includes(request.rulesEra),'functionalMechanicalTableRequestInvalid');
  const table=tables.get(request.shape);
  const review=request.editionReview;
  if(review!==undefined)assert(table&&review.tableFingerprint===table.fingerprint&&review.rulesEra===request.rulesEra&&typeof review.compatible==='boolean'&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference),'functionalMechanicalTableEditionReviewMismatch');
  let row,reason='tableUnavailable',status='contextPending';
  if(request.shape==='challengeRatingRow')assert(typeof request.rating==='string'&&request.roll===undefined,'functionalMechanicalTableRequestInvalid');
  else assert(Number.isSafeInteger(request.roll)&&request.roll>=1&&request.roll<=100&&request.rating===undefined,'functionalMechanicalTableRequestInvalid');
  if(table){
   if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{
    row=request.shape==='challengeRatingRow'?table.rows.find(r=>r.value._cr===request.rating):request.shape==='indexedTrinket'?table.rows[request.roll-1]:table.rows.find(r=>r.value.min<=request.roll&&r.value.max>=request.roll);
    status=row?'contextSatisfied':'contextNotSatisfied';reason=row?'reviewedTableValueMatched':'ratingNotFound';
   }
  }
  const result={schemaVersion:'dnd-upstream-mechanical-table-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(request),shape:request.shape,status,reason,...(row?{coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,value:clone(row.value)}:{}),writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false};
  return {...result,fingerprint:digest(result)};
 }
 return {prepared,evaluate};
}
module.exports={createMechanicalTableSession};
