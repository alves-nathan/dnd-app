'use strict';
// Evaluate contextual eligibility only; no authorization to grant, spend,
// apply effects, mutate a character or transfer an original feature owner.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const era=v=>['2014','2024'].includes(v);
const level=v=>Number.isSafeInteger(v)&&v>=1&&v<=20;
const key=r=>JSON.stringify([r.recipientId,r.field,r.index]);
const grantKey=r=>JSON.stringify([r.recipientId,r.featureId]);
function createCrossOwnerContextSession(report){
 const {fingerprint,...body}=report;
 assert(report.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&digest(body)===fingerprint&&report.runtimeEligible===false&&report.executable===false&&report.semanticClosure==='notEstablished','functionalCrossOwnerContextBindingMismatch');
 const c=report.crossOwnerGrantContract;
 assert(c&&c.runtimeEligible===false&&c.semanticClosure==='notEstablished'&&digest(c.summary)===digest(report.summary.crossOwnerGrantContract)&&c.records.length===c.summary.grants,'functionalCrossOwnerContextBindingMismatch');
 const records=new Map(),multiplicity=new Map();
 for(const r of c.records){
  assert(!records.has(key(r))&&r.runtimeEligible===false&&r.semanticClosure==='notEstablished','functionalCrossOwnerContextBindingMismatch');
  records.set(key(r),JSON.parse(JSON.stringify(r)));
  const k=grantKey(r);multiplicity.set(k,(multiplicity.get(k)||0)+1);
 }
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-cross-owner-context-request.v1'&&request.reportFingerprint===fingerprint&&era(request.rulesEra)&&Array.isArray(request.classInstances)&&Array.isArray(request.grants)&&typeof request.classInventoryComplete==='boolean','functionalCrossOwnerContextRequestInvalid');
  const instances=new Map();
  for(const x of request.classInstances){
   assert(text(x?.instanceId)&&text(x.classId)&&level(x.level)&&era(x.rulesEra)&&!instances.has(x.instanceId)&&(x.subclassId===null||x.subclassId===undefined||text(x.subclassId)),'functionalCrossOwnerContextInstanceInvalid');
   instances.set(x.instanceId,x);
  }
  const seen=new Set(),results=[],summary={requested:0,contextSatisfied:0,contextNotSatisfied:0,contextPending:0,byReason:{}};
  for(const g of request.grants){
   const k=key(g),r=records.get(k),requestKey=JSON.stringify([k,g.instanceId]);
   assert(r&&!seen.has(requestKey)&&r.grantFingerprint===g.grantFingerprint&&text(g.instanceId),'functionalCrossOwnerContextGrantMismatch');
   seen.add(requestKey);
   const instance=instances.get(g.instanceId);
   let status='contextPending',reason;
   if(r.status!=='structureVerified')reason='structurePending';
   else if(r.eraCompatibility==='reviewRequired'||r.recipientEra!==request.rulesEra||r.featureEra!==request.rulesEra)reason='editionPolicyPending';
   else if(!r.literalDeclaration)reason='grantOptionsPending';
   else if(multiplicity.get(grantKey(r))!==1)reason='duplicateDeclarationPending';
   else if(!request.classInventoryComplete)reason='classInventoryIncomplete';
   else if(!instance){status='contextNotSatisfied';reason='classInstanceAbsent';}
   else if(instance.rulesEra!==request.rulesEra)reason='classInstanceEditionPending';
   else if(instance.classId!==r.classId){status='contextNotSatisfied';reason='recipientClassMismatch';}
   else if(!level(r.level))reason='grantLevelPending';
   else if(instance.level<r.level){status='contextNotSatisfied';reason='levelNotReached';}
   else if(r.recipientKind==='subclass'&&instance.subclassId===undefined)reason='subclassSelectionUnknown';
   else if(r.recipientKind==='subclass'&&instance.subclassId!==r.recipientId){status='contextNotSatisfied';reason='recipientSubclassMismatch';}
   else if(r.recipientKind==='class'&&r.recipientId!==instance.classId||!['class','subclass'].includes(r.recipientKind))reason='recipientKindPending';
   else{status='contextSatisfied';reason='literalRecipientLevelContextMatched';}
   summary.requested++;summary[status]++;summary.byReason[reason]=(summary.byReason[reason]||0)+1;
   results.push({recipientId:r.recipientId,featureId:r.featureId,originalOwnerId:r.ownerId,field:r.field,index:r.index,grantFingerprint:r.grantFingerprint,instanceId:g.instanceId,status,reason,semanticClosure:'notEstablished',grantAuthorized:false,runtimeEligible:false});
  }
  const out={schemaVersion:'dnd-upstream-cross-owner-context-result.v1',reportFingerprint:fingerprint,requestFingerprint:digest(request),summary,results,scope:'hypotheticalClassContextOnly',semanticClosure:'notEstablished',grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false};
  return {...out,fingerprint:digest(out)};
 }
 return {evaluate};
}
module.exports={createCrossOwnerContextSession};
