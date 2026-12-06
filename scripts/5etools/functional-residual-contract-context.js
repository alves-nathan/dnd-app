'use strict';
// Residual partialReview contracts. Read-only inspection, not migration,
// grant authorization, diagnostic repair or a semantic closure decision.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {partialAction}=require('./functional-contract-work-queue');
const {createCrossOwnerContextSession}=require('./functional-cross-owner-context');
const assert=(ok,c='functionalResidualContractBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const text=v=>typeof v==='string'&&v.trim().length>0;
const era=v=>['2014','2024'].includes(v);
const clone=v=>JSON.parse(JSON.stringify(v));
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
const selected=new Set(['crossOwnerGrant','itemIdentityMigration','itemConversion','conversionDiagnostic','itemTypeDefinition']);
const grantFields={inheritedCrossOwnerGrantPending:'inheritedFeatureGrantReferences',explicitCrossOwnerGrantPending:'explicitCrossOwnerFeatureGrantReferences'};
function buildResidualContractContext(plan,manifest,items,snapshots,typed,rows=new Map(plan.rows.map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),outputs=new Map(manifest.ledger.flatMap(l=>l.outputs.map(o=>[o.id,{o,l,r:rows.get(l.coordinate)}])))){
 const byId=new Map(items.map(i=>[i.id,i])),grants=new Map(),proposalCounts=new Map();
 assert(byId.size===items.length);
 for(const g of typed.crossOwnerGrantContract.records){
  const k=JSON.stringify([g.recipientId,g.field]),list=grants.get(k)||[];list.push(g);grants.set(k,list);
 }
 for(const i of items){const id=i.metadata?.classificationReconciliation?.target?.id;if(text(id))proposalCounts.set(id,(proposalCounts.get(id)||0)+1);}
 function endpoint(id){
  const i=byId.get(id),b=outputs.get(id),r=b?.r,p=i?.provenance;
  if(!i||!b||!r||r.disposition!=='included'||p?.origin!==(r.origin==='main'?'5etools':'homebrew')||p.path!==r.path||p.index!==r.index||p.blob!==r.blob||p.commit!==plan.commits[r.origin]||b.l.inputFingerprint!==r.valueFingerprint)return null;
  return {id,coordinate:b.l.coordinate,inputFingerprint:r.valueFingerprint,outputFingerprint:b.o.fingerprint,rulesEra:i.source?.rulesEra,kind:i.kind};
 }
 let lastKey,lastDoc,crossSession;
 function physical(r){
  return readPendingValue(r,snapshots[r.origin],plan.commits[r.origin],()=>{const k=JSON.stringify([r.origin,r.path]);if(k!==lastKey){lastKey=k;lastDoc=snapshots[r.origin].readJson(r.path);}return lastDoc;});
 }
 const records=[],index=new Map(),summary={physicalRows:0,obligations:0,outputRecords:0,fields:0,byAction:{},byStatus:{},byKind:{},ownersWithoutFields:0,semanticClosureEstablished:0,runtimeEligible:false};
 for(const l of manifest.ledger){
  if(l.status!=='partialReview')continue;
  const work=l.diagnostics.filter(code=>selected.has(partialAction(code)));
  if(!work.length)continue;
  const row=rows.get(l.coordinate);assert(row?.disposition==='included'&&row.valueFingerprint===l.inputFingerprint&&l.outputs.length);
  const raw=physical(row);summary.physicalRows++;
  for(const code of work){
   const action=partialAction(code);summary.obligations++;bump(summary.byAction,action);
   for(const o of l.outputs){
    const i=byId.get(o.id),owner=endpoint(o.id);assert(owner&&owner.coordinate===l.coordinate);
    const fields=[];
    function add(kind,status,evidence,projection){
     const field=seal({kind,status,action,diagnostic:code,ownerId:i.id,ownerOutputFingerprint:o.fingerprint,evidence,...(projection?{projection}:{}),runtimeEligible:false});
     assert(!index.has(field.fingerprint));index.set(field.fingerprint,{field,owner});fields.push(field);summary.fields++;bump(summary.byKind,kind);bump(summary.byStatus,status);
    }
    if(action==='crossOwnerGrant'){
     const field=grantFields[code],retained=i.payload?.mechanics?.[field]??[],matches=grants.get(JSON.stringify([i.id,field]))||[];
     assert(Array.isArray(retained)&&matches.length===retained.length);
     for(const g of matches){
      assert(retained[g.index]&&digest(retained[g.index])===g.grantFingerprint&&g.recipientId===i.id);
      const feature=endpoint(g.featureId),originalOwner=endpoint(g.ownerId),declaringOwner=endpoint(g.declaringOwnerId);
      const ready=g.status==='structureVerified'&&g.literalDeclaration&&g.eraCompatibility!=='reviewRequired'&&era(owner.rulesEra)&&[feature,originalOwner,declaringOwner].every(x=>x?.rulesEra===owner.rulesEra)&&Number.isSafeInteger(g.level)&&g.level>=1&&g.level<=20&&text(g.classId);
      add('crossOwnerDeclaration',ready?'lookupReady':'contextPending',{grantFingerprint:g.grantFingerprint,field,index:g.index},ready?{type:'crossOwnerDeclaration',recipientId:i.id,classId:g.classId,recipientKind:g.recipientKind,level:g.level,feature,originalOwner,declaringOwner}:null);
     }
    }else if(action==='itemIdentityMigration'||action==='itemConversion'){
     const p=i.metadata?.classificationReconciliation,t=p?.target,retained=i.payload?.mechanics?.upstreamItem;
     if(p){
      const ready=p.schemaVersion==='dnd-item-kind-reconciliation.v1'&&p.status==='proposal'&&p.basis==='upstreamMundanePredicate'&&p.rarity==='unknown'&&p.migrationAuthorized===false&&p.from?.id===i.id&&p.from.kind===i.kind&&p.from.canonicalKey===i.identity?.canonicalKey&&i.kind==='magicItem'&&retained?.rarity==='unknown'&&digest(retained)===row.valueFingerprint&&raw.rarity==='unknown'&&text(t?.id)&&t.id!==i.id&&['equipment','weapon','armor'].includes(t.kind)&&text(t.canonicalKey)&&t.payload&&proposalCounts.get(t.id)===1&&!byId.has(t.id);
      add('itemMigrationProposal',ready?'lookupReady':'contextPending',{proposalFingerprint:digest(p)},ready?{type:'unappliedIdentityProposal',from:clone(p.from),target:{id:t.id,kind:t.kind,canonicalKey:t.canonicalKey,payloadFingerprint:digest(t.payload)},collisionScope:'currentReviewOutputsOnly'}:null);
     }
    }else if(action==='itemTypeDefinition'){
     const e=i.metadata?.homebrewCustomItemTypeReview,d=e?.definition,dr=rows.get(d?.coordinate),dl=ledger.get(d?.coordinate);
     const ready=e?.status==='customDefinitionCategoryReview'&&e.runtimeEligible===false&&e.inputFingerprint===row.valueFingerprint&&dr?.disposition==='included'&&dr.origin==='homebrew'&&dr.kind==='itemType'&&dr.valueFingerprint===d.inputFingerprint&&dr.homebrewReview?.rulesEra===owner.rulesEra&&dl?.inputFingerprint===d.inputFingerprint&&dl.referenceOutput?.usage==='definitionSupport'&&digest(d.value)===d.inputFingerprint&&raw.type===e.uid&&i.kind==='equipment'&&i.payload.equipmentCategory===d.value.name;
     add('customTypeDefinition',ready?'lookupReady':'contextPending',{definitionFingerprint:digest(e??null)},ready?{type:'literalCustomTypeDefinition',uid:e.uid,name:d.value.name,endpoint:{id:dl.referenceOutput.id,coordinate:d.coordinate,inputFingerprint:d.inputFingerprint,outputFingerprint:dl.referenceOutput.fingerprint,rulesEra:owner.rulesEra}}:null);
    }else{
     // Keep the exact selected input and emitted output bound. A surviving
     // variant never proves that failed base candidates were repaired.
     add('conversionDiagnostic','contextPending',{inputFingerprint:row.valueFingerprint,physicalKind:row.kind,outputFingerprint:o.fingerprint,variantEvidenceFingerprint:digest(i.metadata?.homebrewVariantReview??null)});
    }
    if(!fields.length)summary.ownersWithoutFields++;
    records.push({action,diagnostic:code,coordinate:l.coordinate,inputFingerprint:row.valueFingerprint,ownerId:i.id,ownerOutputFingerprint:o.fingerprint,rulesEra:owner.rulesEra,fields});summary.outputRecords++;
   }
  }
 }
 assert(summary.fields===index.size&&summary.obligations===Object.values(summary.byAction).reduce((n,v)=>n+v,0));
 const prepared=seal({schemaVersion:'dnd-upstream-residual-contract-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,typedDependencies:typed.fingerprint},summary,records,complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-residual-contract-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.fieldFingerprint)&&era(q.rulesEra),'functionalResidualContractRequestInvalid');
  const match=index.get(q.fieldFingerprint),field=match?.field,review=q.review;
  if(review!==undefined)assert(field&&review.fieldFingerprint===field.fingerprint&&review.ownerOutputFingerprint===field.ownerOutputFingerprint&&review.projectionFingerprint===digest(field.projection??null)&&review.rulesEra===q.rulesEra&&review.scope==='residualEvidenceLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalResidualContractReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(field){
   if(field.status!=='lookupReady')reason='residualEvidencePending';
   else if(match.owner.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else if(field.kind==='crossOwnerDeclaration'){
    if(!q.classContext)reason='classContextRequired';
    else{
     const c=q.classContext;
     assert(text(c.instanceId)&&Array.isArray(c.classInstances)&&typeof c.classInventoryComplete==='boolean','functionalResidualContractRequestInvalid');
     crossSession??=createCrossOwnerContextSession(typed);
     const evaluated=crossSession.evaluate({schemaVersion:'dnd-upstream-cross-owner-context-request.v1',reportFingerprint:typed.fingerprint,rulesEra:q.rulesEra,classInventoryComplete:c.classInventoryComplete,classInstances:c.classInstances,grants:[{recipientId:field.ownerId,field:field.evidence.field,index:field.evidence.index,grantFingerprint:field.evidence.grantFingerprint,instanceId:c.instanceId}]});
     const decision=evaluated.results[0];status=decision.status;reason=decision.reason;
     if(status==='contextSatisfied')result=clone(field.projection);
    }
   }else{status='contextSatisfied';reason='reviewedResidualEvidence';result=clone(field.projection);}
  }
  return seal({schemaVersion:'dnd-upstream-residual-contract-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,migrationAuthorized:false,diagnosticClosureAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared,evaluate};
}
module.exports={buildResidualContractContext};
