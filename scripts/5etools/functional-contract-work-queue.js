'use strict';
// Actionable private backlog over exact physical rows. Work assignments are
// not resolution evidence; diagnostic disappearance alone is not closure.
const {digest}=require('./integrated-review');
const {family}=require('./functional-coverage-report');
const seal=b=>({...b,fingerprint:digest(b)});
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=(...v)=>JSON.stringify(v);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const target=new Set(['partialReview','mechanicalReferencePending']);
const owners=new Set(['19A','19A.3/19D','19B/19D','19C/19D','19D']);
const actions={
 alternativeSpellAccessPending:'spellAccessAndChoice',
 inheritedCrossOwnerGrantPending:'crossOwnerGrant',
 explicitCrossOwnerGrantPending:'crossOwnerGrant',
 itemKindMigrationPending:'itemIdentityMigration',
 itemKindCollisionReviewPending:'itemIdentityMigration',
 itemKindEvidenceConflictPending:'itemConversion',
 itemKindProjectionPending:'itemConversion',
 homebrewCustomItemTypeReviewPending:'itemTypeDefinition',
 homebrewItemMechanicsReviewPending:'itemMechanicalContract',
 homebrewItemReferencePending:'qualifiedReference',
 homebrewSpellAccessReviewPending:'spellAccessAndChoice',
 homebrewSpellReferencePending:'qualifiedReference',
 homebrewClassGraphReviewPending:'classProgression',
 homebrewClassReferencePending:'qualifiedReference',
 homebrewOriginSemanticsReviewPending:'originChoiceAndGrant',
 homebrewOriginReferencePending:'qualifiedReference',
 homebrewCreatureSemanticsReviewPending:'creatureMechanicalContract',
 homebrewCreatureReferencePending:'qualifiedReference',
 homebrewCreatureLegendaryGroupPending:'qualifiedReference',
 homebrewFeaturePrerequisiteReviewPending:'prerequisiteAndChoice',
 homebrewFeatureGrantReviewPending:'featureGrant',
 homebrewFeatureReferencePending:'qualifiedReference',
 homebrewOptionalFeatureOwnerPending:'optionalFeatureOwner',
 homebrewOptionalFeatureOwnerContextReviewPending:'optionalFeatureOwner',
 homebrewOptionalFeatureSelectorCandidatePending:'optionalFeatureOwner',
 homebrewOptionalFeatureTypeReviewPending:'optionalFeatureOwner',
 homebrewVariantSemanticsReviewPending:'variantMechanicalContract',
 homebrewCopySemanticsReviewPending:'copyMechanicalContract',
 homebrewDependencyDefinitionReviewPending:'qualifiedDefinition',
 homebrewDependencyEndpointsReviewPending:'qualifiedReference',
 homebrewDependencyMaterializationPending:'qualifiedReference',
 homebrewIncludeCollectionReviewPending:'includeCollection',
 homebrewItemPublicationRelationshipPending:'publicationRelationship',
 homebrewSpellPublicationRelationshipPending:'publicationRelationship',
 homebrewFeaturePublicationRelationshipPending:'publicationRelationship',
 homebrewClassPublicationRelationshipPending:'publicationRelationship',
 homebrewOriginPublicationRelationshipPending:'publicationRelationship',
 homebrewCreaturePublicationRelationshipPending:'publicationRelationship'
};
const referenceActions=new Map([
 ['action','actionContract'],['status','conditionContract'],['disease','conditionContract'],['reward','rewardGrant'],['itemGroup','itemGroupSelection'],['vehicle','vehicleContract'],['vehicleUpgrade','vehicleContract'],['trap','hazardContract'],['hazard','hazardContract'],['object','objectContract'],['psionic','psionicContract'],['charoption','characterChoice'],['facility','facilityContract'],['deck','deckCardContract'],['card','deckCardContract'],['cult','creatureGrant'],['boon','rewardGrant'],['encounter','encounterContract'],['makebrewCreatureTrait','creatureConstruction'],['makebrewCreatureAction','creatureConstruction'],['monsterTemplate','creatureConstruction'],['legendaryGroupTemplate','creatureConstruction'],['itemTypeAdditionalEntries','itemTypeDefinition'],['itemEntry','itemEntryContract'],...['individual','hoard','dragon','gems','artObjects','magicItems','dragonMundaneItems'].map(k=>[k,'lootTableContract'])
]);
const nextChecks={
 conversionDiagnostic:['inspectExactConverterDiagnostic','repairOrRetainExplicitly','verifyIndependentReadback'],
 referenceUnclassified:['classifyReferenceContract','implementTypedProjection','verifyConsumerOracle'],
 qualifiedReference:['qualifyNamespaceAndEdition','resolveEndpointOrRetainPending','verifyRelationshipConsumer'],
 publicationRelationship:['qualifyPublicationIdentity','verifyRelationshipConsumer'],
 itemIdentityMigration:['preserveLegacyIdentity','reviewMapping','verifyMigrationReadback']
};
function partialAction(code){return Object.hasOwn(actions,code)?actions[code]:'conversionDiagnostic';}
function checks(action){return nextChecks[action]||['defineTypedRuleAndEditionContract','implementProjectionOrConsumer','verifyIndependentOracle'];}
function buildContractWorkQueue(plan,manifest){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&digest(pb)===pf&&plan.executable===false&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits)&&manifest.complete===false&&manifest.runtimeEligible===false&&manifest.executable===false,'functionalContractWorkBindingMismatch');
 const inputs=new Map(plan.rows.map(r=>[key(r.origin,r.path,r.kind,r.index),r])),seen=new Set(),groups=new Map(),rows=[];
 assert(inputs.size===plan.rows.length&&manifest.ledger.length===inputs.size,'functionalContractWorkCoverageMismatch');
 const byStatus={},byOrigin={},byFamily={},byAction={},byOwner={},byDiagnostic=Object.create(null);
 let obligations=0,outputRefs=0;
 for(const l of manifest.ledger){
  const r=inputs.get(l.coordinate);
  assert(r&&!seen.has(l.coordinate)&&r.sourceId===l.sourceId&&r.valueFingerprint===l.inputFingerprint,'functionalContractWorkRowMismatch');
  seen.add(l.coordinate);
  if(!target.has(l.status))continue;
  assert(r.disposition==='included'&&Array.isArray(l.pendingWork)&&l.pendingWork.length>0&&Array.isArray(l.outputs)&&Array.isArray(l.diagnostics),'functionalContractWorkRowMismatch');
  if(l.status==='partialReview')assert(l.outputs.length>0&&!l.referenceOutput&&l.diagnostics.length===l.pendingWork.length&&new Set(l.diagnostics).size===l.diagnostics.length&&l.pendingWork.every(w=>l.diagnostics.includes(w.code)),'functionalContractWorkRowMismatch');
  else assert(!l.outputs.length&&l.referenceOutput?.usage==='mechanicalReferencePending'&&l.pendingWork.length===1&&l.pendingWork[0].code==='mechanicalReferencePending','functionalContractWorkRowMismatch');
  const f=family(r),work=[],codes=new Set(),ledgerFingerprint=digest(l);
  for(const w of l.pendingWork){
   assert(typeof w.code==='string'&&w.code.length&&owners.has(w.owner)&&!codes.has(w.code),'functionalContractWorkRowMismatch');
   codes.add(w.code);
   const action=l.status==='mechanicalReferencePending'?referenceActions.get(r.kind)||'referenceUnclassified':partialAction(w.code);
   const groupKey=key(r.origin,f,l.status,action,w.owner,w.code),g=groups.get(groupKey)||{origin:r.origin,family:f,status:l.status,action,owner:w.owner,diagnostic:w.code,checks:checks(action),rows:[]};
   const groupId=g.groupId??('contract-work:'+digest(groupKey));g.groupId=groupId;
   g.rows.push({coordinate:l.coordinate,inputFingerprint:l.inputFingerprint,ledgerFingerprint});groups.set(groupKey,g);
   work.push({groupId,action,owner:w.owner,diagnostic:w.code});
   bump(byAction,action);bump(byOwner,w.owner);bump(byDiagnostic,w.code);obligations++;
  }
  bump(byStatus,l.status);bump(byOrigin,r.origin);bump(byFamily,f);
  outputRefs+=l.outputs.length+(l.referenceOutput?1:0);
  rows.push({coordinate:l.coordinate,origin:r.origin,family:f,kind:r.kind,status:l.status,inputFingerprint:l.inputFingerprint,ledgerFingerprint,outputs:l.outputs.map(o=>({id:o.id,packId:o.packId,fingerprint:o.fingerprint})),...(l.referenceOutput?{referenceOutput:{...l.referenceOutput}}:{}),work,state:'pending'});
 }
 const packages=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([k,g])=>seal({...g,groupId:'contract-work:'+digest(k),rows:g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate)),state:'pending'}));
 assert(seen.size===inputs.size&&[...target].every(s=>(byStatus[s]||0)===manifest.counts[s])&&packages.reduce((n,g)=>n+g.rows.length,0)===obligations,'functionalContractWorkCoverageMismatch');
 const summary={physicalRows:rows.length,obligations,outputReferences:outputRefs,packages:packages.length,byStatus,byOrigin,byFamily,byAction,byOwner,byDiagnostic,countsAdditiveAcrossUnits:false,semanticClosureEstablished:0};
 return seal({schemaVersion:'dnd-upstream-functional-contract-work-queue.v1',commits:plan.commits,bindings:{inputPlan:pf,manifest:mf},summary,rows:rows.sort((a,b)=>cmp(a.coordinate,b.coordinate)),packages,complete:false,runtimeEligible:false,executable:false});
}
function compareContractWorkQueues(before,after){
 const valid=q=>{const {fingerprint,...body}=q;return q.schemaVersion==='dnd-upstream-functional-contract-work-queue.v1'&&digest(body)===fingerprint&&q.complete===false&&q.runtimeEligible===false&&q.executable===false;};
 assert(valid(before)&&valid(after)&&before.commits.main===after.commits.main&&before.commits.homebrew===after.commits.homebrew,'functionalContractWorkComparisonMismatch');
 const a=new Map(after.rows.map(r=>[r.coordinate,r])),b=new Map(before.rows.map(r=>[r.coordinate,r])),counts={},records=[];
 for(const coordinate of [...new Set([...b.keys(),...a.keys()])].sort(cmp)){
  const previous=b.get(coordinate),current=a.get(coordinate);
  const status=!previous?'newPending':!current?'noLongerInQueueRequiresProof':previous.inputFingerprint!==current.inputFingerprint?'inputChangedRequiresReview':digest(previous.work)!==digest(current.work)||previous.status!==current.status?'workChangedRequiresReview':digest(previous.outputs)!==digest(current.outputs)||digest(previous.referenceOutput??null)!==digest(current.referenceOutput??null)?'outputChangedStillPending':'unchangedPending';
  bump(counts,status);records.push({coordinate,status,...(previous?{before:previous.ledgerFingerprint}:{}),...(current?{after:current.ledgerFingerprint}:{})});
 }
 return seal({schemaVersion:'dnd-upstream-functional-contract-work-comparison.v1',bindings:{before:before.fingerprint,after:after.fingerprint},summary:{...counts,semanticClosureEstablished:0},records,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildContractWorkQueue,compareContractWorkQueues,partialAction};
