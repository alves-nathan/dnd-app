'use strict';
// Raw mechanical support contracts, not rule evaluation or consumer approval.
// Formulas are opaque strings. Never eval, compile, or invoke upstream code.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const int=x=>Number.isSafeInteger(x)&&x>=0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const crKeys=['_cr','pb','ac','hpMin','hpMax','attackBonus','dprMin','dprMax','saveDc'];
const crOrder=['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))];
const formulaKeys=['ac','hp','dpr','attackBonus'];
const contracts=new Map([
 ['data/msbcr.json',{kind:'cr',category:'challengeRatingSupport',array:true,shape:'challengeRatingRow'}],
 ['data/monsterfeatures.json',{kind:'monsterfeatures',category:'creatureFeatureParameterSupport',array:true,shape:'creatureFeatureParameter'}],
 ['data/life.json',{kind:'lifeTrinket',category:'lifeTrinketSupport',array:true,shape:'indexedTrinket'}],
 ['data/loot.json',{kind:'dragonMundaneItems',category:'lootTableSupport',array:true,shape:'rollInterval'}],
 ['data/magicvariants.json',{kind:'linkedLootTables',category:'lootTableSupport',array:false,shape:'linkedLootDeclaration'}]
]);
const categories=new Set([...contracts.values()].map(c=>c.category));
function inspectMechanicalValue(shape,v){
 if(shape==='challengeRatingRow'){
  if(!rec(v)||Object.keys(v).length!==crKeys.length||!crKeys.every(k=>Object.hasOwn(v,k))||!crOrder.includes(v._cr)||!crKeys.slice(1).every(k=>int(v[k]))||v.hpMin<1||v.hpMin>v.hpMax||v.dprMin>v.dprMax||v.pb<1||v.ac<1||v.saveDc<1)return null;
  return {rating:v._cr,numericFields:8};
 }
 if(shape==='creatureFeatureParameter'){
  if(!rec(v)||!['name','example','effect'].every(k=>text(v[k]))||!formulaKeys.some(k=>Object.hasOwn(v,k))||!Object.entries(v).every(([k,x])=>['name','example','effect',...formulaKeys].includes(k)?text(x):k==='hasNumberParam'&&typeof x==='boolean'))return null;
  return {formulaFields:formulaKeys.filter(k=>Object.hasOwn(v,k)),parameterFlag:v.hasNumberParam??false,formulaExecution:'notExecuted'};
 }
 if(shape==='indexedTrinket')return text(v)?{textPresent:true}:null;
 if(shape==='rollInterval')return rec(v)&&Object.keys(v).length===3&&int(v.min)&&int(v.max)&&v.min>=1&&v.max>=v.min&&v.max<=100&&text(v.item)?{min:v.min,max:v.max}:null;
 if(shape==='linkedLootDeclaration'){
  if(!rec(v)||!Object.keys(v).length||!Object.entries(v).every(([source,items])=>text(source)&&rec(items)&&Object.keys(items).length&&Object.entries(items).every(([name,tables])=>text(name)&&Array.isArray(tables)&&tables.length&&tables.every(text)&&new Set(tables).size===tables.length)))return null;
  return {sourceCount:Object.keys(v).length,itemCount:Object.values(v).reduce((n,x)=>n+Object.keys(x).length,0),tableReferences:Object.values(v).reduce((n,x)=>n+Object.values(x).reduce((m,t)=>m+t.length,0),0),endpointsResolved:0};
 }
 return null;
}
function buildMechanicalSupportEvidence(plan,manifest,snapshots,inputs,variantOutputs){
 assert(inputs.bindings.inputPlan===plan.fingerprint&&inputs.bindings.manifest===manifest.fingerprint,'functionalMechanicalSupportBindingMismatch');
 const candidates=inputs.items.filter(i=>i.route==='mechanicalSupport'&&categories.has(i.category)),snapshot=snapshots.main;
 const rows=new Map(plan.rows.filter(r=>r.origin==='main').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),cache=new Map(),seen=new Set(),records=[],byShape={},byStatus={},byCategory={},collections=[];
 if(candidates.length)assert(snapshot?.commit===plan.commits.main,'functionalMechanicalSupportSnapshotMismatch');
 const readFile=p=>{if(!cache.has(p))cache.set(p,snapshot.readJson(p));return cache.get(p);};
 const linkedLootByStatus={},linkedLootItemByStatus={},linkedLootTableByStatus={},linkedLootNameEvidenceByStatus={},linkedLootEndpointEvidenceByStatus={};
 let linkedLootEdges=0;
 function linkedLoot(value){
  // Validate readback bindings before using any output identity. The
  // index contains only exact template/base review outputs.
  if(variantOutputs)require('./functional-main-variant-output-evidence').bindVariantOutputs(plan,manifest,variantOutputs);
  const itemIndex=new Map(),tableIndex=new Map(),key=(source,name)=>JSON.stringify([source,name]);
  for(const o of variantOutputs?.records||[]){
   const k=key(o.source,o.name),list=itemIndex.get(k)||[];list.push(o);itemIndex.set(k,list);
  }
  const path='data/loot.json',blob=snapshot.files.get(path),raw=blob?readFile(path).magicItems:undefined;
  if(Array.isArray(raw))for(const [index,v] of raw.entries()){
   const coordinate=JSON.stringify(['main',path,'magicItems',index]),r=rows.get(coordinate),l=ledger.get(coordinate);
   if(!r)continue;
   assert(r.blob===blob&&r.rootArray===true&&r.valueFingerprint===digest(v)&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalMechanicalSupportLootTargetMismatch');
   if(!rec(v)||!text(v.source)||!text(v.name)||!Array.isArray(v.table)||!v.table.length||r.sourceId!==JSON.stringify(['main',v.source]))continue;
   const k=key(v.source,v.name),list=tableIndex.get(k)||[];
   list.push({coordinate,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status});tableIndex.set(k,list);
  }
  const claims=Object.entries(value).flatMap(([source,items])=>Object.keys(items).filter(name=>variantOutputs&&!itemIndex.has(key(source,name))).map(name=>({source,name})));
  const nameEvidence=claims.length?require('./functional-linked-loot-name-evidence').buildLinkedLootNameEvidence(plan,manifest,snapshot,variantOutputs,claims):new Map();
  const edges=[];
  for(const [source,items] of Object.entries(value))for(const [name,tables] of Object.entries(items)){
   const outputs=itemIndex.get(key(source,name))||[];
   const itemStatus=!variantOutputs?'readbackNotProvided':outputs.length===1?'reviewVariantOutputVerified':outputs.length?'variantOutputAmbiguous':'variantOutputMissing';
   bump(linkedLootItemByStatus,itemStatus);
   const nameWitness=itemStatus==='variantOutputMissing'?nameEvidence.get(key(source,name)):undefined;
   if(itemStatus==='variantOutputMissing')bump(linkedLootNameEvidenceByStatus,nameWitness?.status??'prefixPairMissing');
   for(const table of tables){
    const matches=tableIndex.get(key(source,table))||[],tableStatus=matches.length===1?'physicalTableVerified':matches.length?'tableAmbiguous':'tableMissing';
    const status=itemStatus==='reviewVariantOutputVerified'&&tableStatus==='physicalTableVerified'?'endpointWitnessesVerified':'endpointEvidencePending';
    const endpointEvidenceStatus=status==='endpointWitnessesVerified'?'exactEndpointWitness':tableStatus==='physicalTableVerified'&&nameWitness?.status==='prefixReviewOutputWitness'?'prefixReviewOutputWitness':'endpointEvidencePending';
    linkedLootEdges++;bump(linkedLootTableByStatus,tableStatus);bump(linkedLootByStatus,status);bump(linkedLootEndpointEvidenceByStatus,endpointEvidenceStatus);
    edges.push({source,name,table,itemStatus,tableStatus,status,endpointEvidenceStatus,...(nameWitness?{nameWitness}:{}),outputs:outputs.map(o=>({id:o.id,packId:o.packId,template:o.template,base:o.base,outputFingerprint:o.outputFingerprint})),tables:matches,semanticClosure:'notEstablished',runtimeEligible:false});
   }
  }
  return edges;
 }
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate),c=contracts.get(row.path),l=ledger.get(row.coordinate);
  assert(r&&c&&c.category===item.category&&r.kind===c.kind&&r.rootArray===c.array&&r.sourceId===JSON.stringify(['main',null])&&r.disposition===(c.array?'sourcePending':'sharedSupportPending')&&r.lane===(c.array?'otherCollection':'supportValue')&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId&&l.status===r.disposition&&!seen.has(row.coordinate),'functionalMechanicalSupportBindingMismatch');
  const value=readPendingValue(r,snapshot,plan.commits.main,()=>readFile(r.path));
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)===item.category,'functionalMechanicalSupportDeclarationMismatch');
  const evidence=inspectMechanicalValue(c.shape,value),status=evidence?'structuralShapeVerified':'shapeUnsupported';
  seen.add(row.coordinate);bump(byShape,c.shape);bump(byStatus,status);bump(byCategory,item.category);
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,shape:c.shape,status,...(evidence?{evidence}:{}),...(evidence&&c.shape==='linkedLootDeclaration'?{linkedLootEdges:linkedLoot(value)}:{}),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 }
 // Collection checks only run on a complete, verified selected array.
 // Missing rows, duplicate ratings or gaps stay visible without fabricating entries.
 for(const [path,c] of contracts){
  if(!cache.has(path)||!c.array)continue;
  const raw=readFile(path)[c.kind],list=records.filter(r=>r.shape===c.shape);
  const complete=Array.isArray(raw)&&raw.length===list.length&&list.every(r=>r.status==='structuralShapeVerified');
  let status='collectionCoveragePending';
  if(complete){
   if(c.shape==='challengeRatingRow')status=raw.length===crOrder.length&&raw.every((v,i)=>v._cr===crOrder[i])?'collectionStructureVerified':'collectionContractMismatch';
   else if(c.shape==='rollInterval')status=raw.length>0&&raw[0].min===1&&raw[raw.length-1].max===100&&raw.every((v,i)=>i===0||v.min===raw[i-1].max+1)?'collectionStructureVerified':'collectionContractMismatch';
   else if(c.shape==='indexedTrinket')status=raw.length===100?'collectionStructureVerified':'collectionContractMismatch';
   else status=new Set(raw.map(v=>v.name)).size===raw.length?'collectionStructureVerified':'collectionContractMismatch';
  }
  collections.push({shape:c.shape,status,observedRows:list.length,expectedRows:Array.isArray(raw)?raw.length:null,semanticClosure:'notEstablished',runtimeEligible:false});
 }
 records.sort((a,b)=>a.coordinate<b.coordinate?-1:a.coordinate>b.coordinate?1:0);
 const verified=byStatus.structuralShapeVerified||0,collectionByStatus={};
 for(const c of collections)bump(collectionByStatus,c.status);
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&records.length===seen.size,'functionalMechanicalSupportCoverageMismatch');
 const body={schemaVersion:'dnd-upstream-functional-mechanical-support-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:inputs.fingerprint,...(variantOutputs?{variantOutputs:variantOutputs.fingerprint}:{})},summary:{rows:seen.size,shapeVerified:verified,shapePending:seen.size-verified,byShape,byStatus,byCategory,collectionByStatus,linkedLootEdges,linkedLootByStatus,linkedLootItemByStatus,linkedLootTableByStatus,linkedLootNameEvidenceByStatus,linkedLootEndpointEvidenceByStatus,formulaEvaluations:0,consumerContractsEstablished:0},records,collections,scope:'privateMechanicalSupportEvidenceOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={inspectMechanicalValue,buildMechanicalSupportEvidence};
