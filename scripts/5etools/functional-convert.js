'use strict';
// Private review packs, never an active runtime bundle. Real converters are
// reused until their scope is expanded; every input receives a disposition.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {digest}=require('./integrated-review');
const {openSnapshot,buildInventory}=require('./inventory');
const {verifyPinnedInputs}=require('./functional-corpus');
const {buildFunctionalInputPlan,buildVerifiedReferencePacks}=require('./functional-input-plan');
const {converters}=require('./pilot-coverage');
const {validateReferencePacks}=require('./functional-reference-pack');
const {versionAuthorization,verifyVersionOutput}=require('./functional-version-scope');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sha=x=>createHash('sha256').update(x).digest('hex');
const coord=(origin,p,k,i)=>JSON.stringify([origin,p,k,i]);
const bytes=v=>JSON.stringify(v,null,2)+'\n';
const seal=b=>({...b,fingerprint:digest(b)});
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const sorted=a=>[...a].sort(cmp);
const originFor=p=>p.origin==='5etools'?'main':p.origin==='homebrew'?'homebrew':null;
// Routing is a backlog, not proof of completion. Unknown diagnostics stay
// with conversion; a new diagnostic cannot silently be assigned downstream.
const deferredReviewOwners=Object.freeze({
 inheritedCrossOwnerGrantPending:'19D',explicitCrossOwnerGrantPending:'19D',
 alternativeSpellAccessPending:'19C/19D',itemKindMigrationPending:'19B/19D',
 itemKindCollisionReviewPending:'19B/19D',itemKindEvidenceConflictPending:'19A',
 itemKindProjectionPending:'19A',
 homebrewFeaturePrerequisiteReviewPending:'19C/19D',homebrewFeatureGrantReviewPending:'19C/19D',
 homebrewItemPublicationRelationshipPending:'19D',homebrewSpellPublicationRelationshipPending:'19D',homebrewFeaturePublicationRelationshipPending:'19D',homebrewOptionalFeatureTypeReviewPending:'19C/19D',homebrewOptionalFeatureOwnerPending:'19D',homebrewOptionalFeatureOwnerContextReviewPending:'19D',homebrewOptionalFeatureSelectorCandidatePending:'19C/19D',homebrewFeatureReferencePending:'19A.3/19D',
 homebrewCustomItemTypeReviewPending:'19C/19D',homebrewItemMechanicsReviewPending:'19C/19D',homebrewItemReferencePending:'19A.3/19D',
 homebrewSpellAccessReviewPending:'19C/19D',homebrewSpellReferencePending:'19A.3/19D',
 homebrewIncludeCollectionReviewPending:'19D',homebrewDependencyDefinitionReviewPending:'19C/19D',homebrewDependencyMaterializationPending:'19A.3/19D',homebrewDependencyEndpointsReviewPending:'19C/19D',homebrewCopySemanticsReviewPending:'19C/19D',homebrewVariantSemanticsReviewPending:'19C/19D',
 homebrewClassPublicationRelationshipPending:'19D',homebrewClassGraphReviewPending:'19C/19D',homebrewClassReferencePending:'19A.3/19D',homebrewOriginPublicationRelationshipPending:'19D',homebrewOriginSemanticsReviewPending:'19C/19D',homebrewOriginReferencePending:'19A.3/19D',
 homebrewCreatureSemanticsReviewPending:'19C/19D',homebrewCreatureReferencePending:'19A.3/19D',homebrewCreatureLegendaryGroupPending:'19A.3/19D'
});
function pendingWorkFor(status,diagnostics,reference){
 if(status==='partialReview')return diagnostics.map(code=>({code,owner:Object.hasOwn(deferredReviewOwners,code)?deferredReviewOwners[code]:'19A'}));
 if(status==='mechanicalReferencePending')return [{code:'mechanicalReferencePending',owner:'19C/19D'}];
 if(status==='auxiliaryPending')return [{code:reference?'auxiliaryEvidencePreserved':'auxiliaryInputNotPreserved',owner:'19A'}];
 if(status==='conversionPending'||status==='validationBlocked')return [{code:status,owner:'19A'}];
 if(status==='homebrewPending')return (diagnostics.length?diagnostics:[status]).map(code=>({code,owner:'19A.3'}));
 return [];
}
const mainStageRawKinds={
 'a5.1':['spell'],'a5.2':['monster'],'a5.3':['baseitem','item','magicvariant'],'a5.4':['baseitem','item','magicvariant'],
 'a5.5':['feat','optionalfeature'],'a5.6':['race','subrace','background'],'a5.7':['class','subclass','classFeature','subclassFeature'],'a5.8':['condition']
};
function collectMainRuns(main,plan){
 const {buildFunctionalIndexed}=require('./functional-indexed-converter');
 const authorizeVersion=plan?versionAuthorization(plan):undefined;
 const selected=kind=>[...new Set(plan.rows.filter(r=>r.origin==='main'&&r.disposition==='included'&&r.lane==='resolverEntity'&&r.kind===kind).map(r=>JSON.parse(r.sourceId)[1]))].sort(cmp);
 const originRuns=plan?require('./functional-origin-feature-converter').buildFunctionalOriginFeatures(main,plan.rows.filter(r=>r.origin==='main'&&r.disposition==='included'&&r.lane==='resolverEntity'&&['feat','optionalfeature','race','subrace','background','condition'].includes(r.kind)),authorizeVersion):null;
 const itemRuns=plan?require('./functional-item-converter').buildFunctionalItems(main,plan.rows.filter(r=>r.origin==='main'&&r.disposition==='included'&&r.lane==='resolverEntity'&&['baseitem','item','magicvariant'].includes(r.kind))):null;
 return converters.map(c=>({stage:c.stage,kinds:c.kinds,result:plan&&['a5.1','a5.2'].includes(c.stage)?buildFunctionalIndexed(main,c.stage==='a5.1'?'spell':'monster',selected(c.stage==='a5.1'?'spell':'monster'),authorizeVersion):itemRuns&&c.stage==='a5.3'?itemRuns.equipment:itemRuns&&c.stage==='a5.4'?itemRuns.magic:originRuns&&c.stage==='a5.5'?originRuns.features:originRuns&&c.stage==='a5.6'?originRuns.origins:originRuns&&c.stage==='a5.8'?originRuns.conditions:plan&&c.stage==='a5.7'?require('./class-converter').buildFunctionalClasses(main,plan.rows.filter(r=>r.origin==='main'&&r.disposition==='included'&&r.lane==='resolverEntity'&&['class','subclass','classFeature','subclassFeature'].includes(r.kind))):require('./'+c.module).buildPilot(main)}));
}
// Results from real converters are not trusted until their exact provenance
// is joined to the input plan. Filtering never mutates the original packs.
function assembleReviewConversion(plan,runs,validate,referencePacks=null,{preservePhysicalFallback=false,preserveCanonicalFallback=false}={}){
 assert(plan?.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&typeof validate==='function','functionalConversionInputsInvalid');
 const {fingerprint,...body}=plan;
 assert(digest(body)===fingerprint,'functionalConversionPlanInvalid');
 const rows=new Map(),outputs=new Map(),diags=new Map(),packs=[],ids=new Set(),packIds=new Set(),stages=new Set();
 for(const r of plan.rows){
  const k=coord(r.origin,r.path,r.kind,r.index);
  assert(!rows.has(k),'functionalConversionDuplicateInput');
  rows.set(k,r);
 }
 const byFileIndex=new Map();
 for(const [key,r] of rows)if(r.rootArray){
  const k=JSON.stringify([r.origin,r.path,r.index]),list=byFileIndex.get(k)||[];
  list.push(key);byFileIndex.set(k,list);
 }
 for(const run of runs){
  const {stage,kinds,result}=run,runOrigin=run.origin??'main';
  assert(['main','homebrew'].includes(runOrigin)&&!stages.has(stage)&&Array.isArray(kinds)&&result.commit===plan.commits[runOrigin]&&result.activation==='review-required','functionalConversionRunMismatch');stages.add(stage);
  for(const d of result.diagnostics??[]){
   if(typeof d.code!=='string'||typeof d.path!=='string'||!Number.isSafeInteger(d.index))continue;
   const matches=(byFileIndex.get(JSON.stringify([runOrigin,d.path,d.index]))||[]).filter(k=>{
    const r=rows.get(k);
    return r.disposition==='included'&&(!d.kind||d.kind===r.kind)&&(!d.source||JSON.stringify([runOrigin,d.source])===r.sourceId)&&(d.kind||runOrigin!=='main'||!Object.hasOwn(mainStageRawKinds,stage)||mainStageRawKinds[stage].includes(r.kind));
   });
   // Without a raw kind, a path/index can match multiple collections.
   // Refuse ambiguous attribution rather than contaminating unrelated rows.
   assert(matches.length<=1,'functionalConversionDiagnosticAmbiguous');
   for(const k of matches){const s=diags.get(k)||new Set();s.add(d.code);diags.set(k,s);}
  }
  for(const pack of result.packs){
   assert(pack.templateVersion==='dnd-combat-import.v3'&&pack.contractRevision==='canonical-v3.1'&&pack.source?.status==='needsReview'&&pack.metadata?.activation==='review-required'&&typeof pack.id==='string'&&!packIds.has(pack.id),'functionalConversionPackInvalid');
   packIds.add(pack.id);
   const items=[];
   for(const item of pack.items){
    const p=item.provenance,origin=originFor(p??{});
    let kind;try{kind=JSON.parse(p.entityKey)[0];}catch{throw Error('functionalConversionProvenanceInvalid');}
    const k=coord(origin,p.path,kind,p.index),r=rows.get(k);
    assert(origin===runOrigin&&p.commit===plan.commits[runOrigin]&&r&&r.blob===p.blob&&(item.metadata?.versionOrigin?origin==='main'&&verifyVersionOutput(r,item):r.sourceId===JSON.stringify([origin,p.sourceCode]))&&kinds.includes(item.kind)&&item.source?.status==='needsReview'&&item.source.id===pack.source.id,'functionalConversionProvenanceMismatch');
    if(origin==='main')assert(item.source.id==='upstream:main:'+p.sourceCode,'functionalConversionProvenanceMismatch');
    else {
     const b=r.homebrewReview;
     assert(r.disposition==='included'&&b&&b.path===p.path&&b.blob===p.blob&&item.source.id===b.sourceId&&item.source.contentType===b.classification&&item.source.rulesEra===b.rulesEra&&
      item.identity.precedenceScope==='homebrew-source:'+b.sourceId&&item.source.precedenceScope===item.identity.precedenceScope&&(kind==='magicvariant'?require('./functional-homebrew-variants').verifyVariantOutput(r,item,rows,plan.commits):!item.metadata?.homebrewVariantReview&&item.id===require('./homebrew-policy').physicalCandidateId({kind,key:p.entityKey}))&&
      digest(item.metadata?.homebrewReview)===digest(b)&&(require('./functional-homebrew-origins').originKinds.has(kind)?require('./functional-homebrew-origins').verifyOriginOutput(r,item,rows,plan.commits):require('./functional-homebrew-copy').verifyCopyOutput(r,item,rows,plan.commits))&&(kind!=='monster'||require('./functional-homebrew-creatures').verifyCreatureOutput(r,item,rows,plan.commits))&&(!['explicitClassIdentityMissing','directClassListNotObserved'].includes(item.metadata?.homebrewSpellAccess?.policy)||kind==='spell'&&digest(item.payload?.mechanics?.upstreamSpellRecord??null)===r.valueFingerprint)&&item.metadata?.homebrewPolicy?.classificationProvisional===false&&pack.metadata.distribution==='blocked'&&pack.metadata.localOnly===true,'functionalHomebrewOutputBindingMismatch');
    }
    if(origin==='homebrew'&&['feat','optionalfeature','spell','item','baseitem'].includes(kind))assert(require('./functional-homebrew-converter').verifyDirectPublicationOutput(r,item),['feat','optionalfeature'].includes(kind)?'functionalHomebrewFeaturePublicationEvidenceMismatch':'functionalHomebrewPublicationEvidenceMismatch');
    if(origin==='homebrew'&&kind==='spell'){
     assert(require('./functional-homebrew-converter').verifySpellComponentsOutput(r,item),'functionalHomebrewSpellComponentsEvidenceMismatch');
     assert(require('./functional-homebrew-custom-spell-school').verifyCustomSchoolOutput(r,item,rows),'functionalHomebrewCustomSchoolEvidenceMismatch');
    }
    if(origin==='homebrew'&&['item','baseitem'].includes(kind)){
     assert(require('./functional-homebrew-magical-baseitem').verifyMagicalBaseItem(r,item),'functionalHomebrewMagicalBaseItemEvidenceMismatch');
     assert(require('./functional-homebrew-untyped-poison').verifyUntypedPoisonOutput(r,item),'functionalHomebrewUntypedPoisonEvidenceMismatch');
     assert(require('./functional-homebrew-converter').verifyWeaponDamageOutput(r,item),'functionalHomebrewWeaponDamageEvidenceMismatch');
     assert(require('./functional-homebrew-custom-currency').verifyCurrencyOutput(r,item,rows),'functionalHomebrewCurrencyEvidenceMismatch');
    }
    if(origin==='homebrew'&&require('./functional-homebrew-classes').classKinds.has(kind))assert(require('./functional-homebrew-classes').verifyClassPublicationOutput(r,item),'functionalHomebrewClassPublicationEvidenceMismatch');
    if(origin==='homebrew'&&kind==='optionalfeature'){
     const raw=item.payload?.mechanics?.upstreamFeature,evidence=item.metadata?.homebrewOptionalFeatureTypeReview;
     const reason=raw&&!item.metadata?.homebrewCopyReview?require('./feature-converter').unqualifiedOptionalFeatureType(raw):null;
     if(reason||evidence)assert(reason&&digest(raw)===r.valueFingerprint&&digest(evidence??null)===digest({reason,inputFingerprint:r.valueFingerprint,classification:'notEstablished',activation:'review-required',runtimeEligible:false})&&item.kind==='feature'&&item.payload.sourceType==='optionalFeature'&&Array.isArray(item.payload.mechanics.featureFamilies)&&item.payload.mechanics.featureFamilies.length===0&&item.metadata.reviewCodes.includes('homebrewOptionalFeatureTypeReviewPending')&&item.provenance.lineage.length===0,'functionalHomebrewOptionalFeatureTypeEvidenceMismatch');
    }
    assert(typeof item.id==='string'&&!ids.has(item.id),'functionalConversionDuplicateItem');
    ids.add(item.id);
    if(r.disposition!=='included')continue;
    assert(r.lane==='resolverEntity'||require('./functional-homebrew-physical-route').isRecoveredCanonicalRoot(r),'functionalConversionUnexpectedLane');
    items.push(item);
    const list=outputs.get(k)||[];list.push({id:item.id,packId:pack.id,fingerprint:digest(item),...(item.metadata?.versionOrigin?{versionOrigin:item.metadata.versionOrigin,sourceId:JSON.stringify([origin,p.sourceCode])}:{})});outputs.set(k,list);
   }
   if(items.length)packs.push({...pack,items:items.sort((a,b)=>cmp(a.id,b.id))});
  }
 }
 packs.sort((a,b)=>cmp(a.id,b.id));
 const fallbackCoordinates=require('./functional-homebrew-physical-route').reviewFallbackCoordinates(plan,new Set(outputs.keys()),{physical:preservePhysicalFallback,canonical:preserveCanonicalFallback});
 assert(!preservePhysicalFallback||referencePacks!==null,'functionalPhysicalFallbackReferenceMissing');
 assert(!preserveCanonicalFallback||referencePacks!==null,'functionalCanonicalFallbackReferenceMissing');
 const referenceOutputs=referencePacks===null?new Map():validateReferencePacks(plan,referencePacks,{fallbackCoordinates});
 const references=referencePacks??[];
 if(referencePacks!==null)for(const pack of packs)for(const item of pack.items)if(item.metadata?.homebrewSpellCustomSchoolReview){
  const p=item.provenance,r=rows.get(coord('homebrew',p.path,'spell',p.index));
  assert(require('./functional-homebrew-custom-spell-school').verifyCustomSchoolOutput(r,item,rows,referenceOutputs),'functionalHomebrewCustomSchoolEvidenceMismatch');
 }
 for(const pack of packs)for(const item of pack.items)if(item.metadata?.homebrewCustomItemTypeReview||item.metadata?.reviewCodes?.includes('homebrewCustomItemTypeReviewPending')){
  const p=item.provenance,r=rows.get(coord('homebrew',p.path,JSON.parse(p.entityKey)[0],p.index));
  assert(require('./functional-homebrew-custom-item-types').verifyCustomItemTypeOutput(r,item,rows,referencePacks===null?null:referenceOutputs),'functionalHomebrewCustomItemTypeEvidenceMismatch');
 }
 // Refine only after reference records have been independently input-bound.
 // Recompute canonical fingerprints before staging/ledger export, without
 // mutating the input runs. Do not remove a row-level blocker if any of its
 // generated items still lacks qualifying evidence.
 for(const pack of packs)for(const item of pack.items)if(item.metadata?.homebrewCustomCurrencyReview){
  const v=item.provenance,r=rows.get(coord('homebrew',v.path,JSON.parse(v.entityKey)[0],v.index));
  assert(require('./functional-homebrew-custom-currency').verifyCurrencyOutput(r,item,rows,referencePacks===null?null:referenceOutputs),'functionalHomebrewCurrencyEvidenceMismatch');
 }
 const definitionReview=require('./functional-homebrew-definition-dependencies').createDefinitionDependencyReview(plan,referenceOutputs,outputs);
 const includeReview=require('./functional-homebrew-include-collections').createIncludeCollectionReview(plan,packs.flatMap(p=>p.items));
 const qualified=new Map(),includeQualified=new Map();
 for(const pack of packs)pack.items=pack.items.map(item=>{
  const evidence=definitionReview(item);
  assert(!item.metadata?.homebrewDependencyDefinitionReview||digest(item.metadata.homebrewDependencyDefinitionReview)===digest(evidence),'functionalHomebrewDefinitionDependencyEvidenceMismatch');
  const includeEvidence=includeReview(item);
  assert(!item.metadata?.homebrewIncludeCollectionReview||digest(item.metadata.homebrewIncludeCollectionReview)===digest(includeEvidence),'functionalHomebrewIncludeCollectionEvidenceMismatch');
  assert(!evidence||!includeEvidence,'functionalHomebrewDependencyReviewOverlap');
  if(!evidence&&!includeEvidence)return item;
  const p=item.provenance,k=coord('homebrew',p.path,JSON.parse(p.entityKey)[0],p.index);
  if(includeEvidence){
   const updated={...item,metadata:{...item.metadata,homebrewIncludeCollectionReview:includeEvidence,homebrewDependencyReview:{...item.metadata.homebrewDependencyReview,materialization:'includeCollectionVerifiedReviewPending'},reviewCodes:sorted(new Set([...item.metadata.reviewCodes.filter(c=>c!=='homebrewDependencyMaterializationPending'),'homebrewIncludeCollectionReviewPending']))}};
   const out=outputs.get(k).find(o=>o.id===item.id);
   assert(out,'functionalHomebrewIncludeCollectionEvidenceMismatch');out.fingerprint=digest(updated);
   includeQualified.set(k,(includeQualified.get(k)||0)+1);return updated;
  }
  const updated={...item,metadata:{...item.metadata,homebrewDependencyDefinitionReview:evidence,homebrewDependencyReview:{...item.metadata.homebrewDependencyReview,materialization:'definitionEndpointsVerifiedReviewPending'},reviewCodes:sorted(new Set([...item.metadata.reviewCodes.filter(c=>c!=='homebrewDependencyMaterializationPending'),'homebrewDependencyDefinitionReviewPending']))}};
  const out=outputs.get(k).find(o=>o.id===item.id);
  assert(out,'functionalHomebrewDefinitionDependencyEvidenceMismatch');out.fingerprint=digest(updated);
  qualified.set(k,(qualified.get(k)||0)+1);return updated;
 });
 for(const [k,n] of qualified){
  const codes=diags.get(k)||new Set();
  if(n===outputs.get(k).length)codes.delete('homebrewDependencyMaterializationPending');
  codes.add('homebrewDependencyDefinitionReviewPending');diags.set(k,codes);
 }
 for(const [k,n] of includeQualified){
  const codes=diags.get(k)||new Set();
  if(n===outputs.get(k).length)codes.delete('homebrewDependencyMaterializationPending');
  codes.add('homebrewIncludeCollectionReviewPending');diags.set(k,codes);
 }
 // Validate the converter's local evidence before enriching from the
 // independently validated private metadata reference packs.
 const ownerModule=require('./functional-homebrew-optional-owners');
 const localItems=packs.flatMap(p=>p.items),optionalOwners=ownerModule.buildOptionalFeatureOwnerEvidence(localItems,rows);
 const subclassGrantVerifier=require('./functional-homebrew-cross-owner-grants').verifyHomebrewSubclassGrantProjection;
 const classItemsById=new Map(localItems.filter(i=>['subclass','feature'].includes(i.kind)).map(i=>[i.id,i]));
 for(const i of localItems)if(i.provenance.origin==='homebrew'&&i.kind==='subclass')assert(subclassGrantVerifier(i,classItemsById),'functionalHomebrewCrossOwnerGrantEvidenceMismatch');
 for(const i of localItems)if(i.provenance.origin==='homebrew')assert(digest(i.metadata?.homebrewOptionalFeatureOwnerReview??null)===digest(optionalOwners.get(i.id)??null),'functionalHomebrewOptionalOwnerEvidenceMismatch');
 const crossOwners=ownerModule.buildOptionalFeatureOwnerEvidence(localItems,rows,references);
 for(const pack of packs)pack.items=pack.items.map(item=>{
  const evidence=crossOwners.get(item.id);
  if(!evidence?.links.some(l=>l.dependencyWitness))return item;
  const p=item.provenance,k=coord('homebrew',p.path,'optionalfeature',p.index);
  const oldCodes=['homebrewOptionalFeatureOwnerPending','homebrewOptionalFeatureOwnerContextReviewPending','homebrewOptionalFeatureSelectorCandidatePending'];
  const code='homebrewOptionalFeatureOwnerContextReviewPending';
  const updated={...item,metadata:{...item.metadata,homebrewOptionalFeatureOwnerReview:evidence,reviewCodes:sorted(new Set([...item.metadata.reviewCodes.filter(c=>!oldCodes.includes(c)),code]))}};
  const out=outputs.get(k)?.find(o=>o.id===item.id);
  assert(out&&outputs.get(k).length===1,'functionalHomebrewOptionalOwnerEvidenceMismatch');
  out.fingerprint=digest(updated);
  const codes=diags.get(k)||new Set();for(const c of oldCodes)codes.delete(c);codes.add(code);diags.set(k,codes);
  return updated;
 });
 const all=packs.flatMap(p=>p.items),validationCodes={};
 const emittedById=new Map(all.map(i=>[i.id,i]));
 for(const i of all)if(i.metadata?.homebrewOriginParent){
  const b=i.metadata.homebrewOriginParent,target=emittedById.get(b.endpointId),p=target?.provenance;
  assert(target?.kind==='species'&&target.source.rulesEra===i.source.rulesEra&&p&&originFor(p)===b.origin&&p.commit===b.commit&&p.path===b.path&&p.index===b.index&&p.blob===b.blob&&p.entityKey===b.key,'functionalHomebrewOriginEndpointMismatch');
 }
 for(const i of all)if(i.metadata?.homebrewVariantReview){
  const b=i.metadata.homebrewVariantReview.base,target=emittedById.get(b.endpointId),p=target?.provenance;
  assert(target&&['weapon','armor','equipment'].includes(target.kind)&&!target.metadata?.variantTemplateKey&&target.source.rulesEra===i.source.rulesEra&&p&&originFor(p)===b.origin&&p.commit===b.commit&&p.path===b.path&&p.index===b.index&&p.blob===b.blob&&p.entityKey===b.key&&require('./functional-homebrew-variants').verifyVariantBaseEndpoint(b.raw,target,i.metadata.homebrewVariantReview),'functionalHomebrewVariantEndpointMismatch');
 }
 let valid=false;
 if(all.length){
  // A joint validation catches dependencies between different packs. Individual
  // validation uses only selected endpoints, never the old active catalog.
  const joint={templateVersion:'dnd-combat-import.v3',contractRevision:'canonical-v3.1',id:'upstream:private:joint-review',source:packs[0].source,metadata:{activation:'review-required'},items:all};
  const validation=validate(joint);
  valid=validation.ok===true;
  for(const issue of validation.issues??[])bump(validationCodes,issue.severity+':'+issue.code);
  if(valid){
   const externalItems=all.map(i=>({id:i.id,kind:i.kind,...(i.kind==='condition'?{conditionId:i.payload.conditionId}:{})}));
   for(const pack of packs){
    const localIds=new Set(pack.items.map(i=>i.id));
    const result=validate(pack,{externalItems:externalItems.filter(i=>!localIds.has(i.id))});
    if(result.ok!==true)valid=false;
    for(const issue of result.issues??[])if(issue.severity==='error')bump(validationCodes,'pack:'+issue.code);
   }
  }
 }

 const ledger=[],pendingByOwner=Object.create(null);let auxiliaryEvidenceRecords=0;
 const counts={selected:0,excluded:0,sourcePending:0,sharedSupportPending:0,convertedReview:0,partialReview:0,conversionPending:0,homebrewPending:0,auxiliaryPending:0,validationBlocked:0,consultationReview:0,definitionSupportReview:0,mechanicalReferencePending:0,emittedItems:all.length,exportedItems:valid?all.length:0,referenceRecords:referenceOutputs.size};
 for(const [key,r] of rows){
  const found=outputs.get(key)||[],diagnostics=sorted(diags.get(key)||[]),reference=referenceOutputs.get(key);
  assert(!reference||!found.length,'functionalReferenceMechanicalOverlap');
  let status=r.disposition;
  if(status==='included'){
   counts.selected++;
   if(found.length)status=!valid?'validationBlocked':diagnostics.length?'partialReview':'convertedReview';
   else if(reference){
    switch(reference.usage){
     case 'consultation':status='consultationReview';break;
     case 'definitionSupport':status='definitionSupportReview';break;
     case 'mechanicalReferencePending':status=fallbackCoordinates?.has(key)?'homebrewPending':'mechanicalReferencePending';break;
     case 'auxiliaryPending':status='auxiliaryPending';break;
     default:throw Error('functionalConversionReferenceUsageInvalid');
    }
   }
   else status=r.origin==='homebrew'?'homebrewPending':r.lane==='resolverEntity'?'conversionPending':'auxiliaryPending';
  }
  bump(counts,status);
  if(reference?.usage==='auxiliaryPending')auxiliaryEvidenceRecords++;
  const pendingWork=pendingWorkFor(status,diagnostics,reference);
  for(const owner of new Set(pendingWork.map(w=>w.owner)))bump(pendingByOwner,owner);
  ledger.push({coordinate:key,sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,lane:r.lane,status,...(pendingWork.length?{pendingWork}:{}),outputs:found.sort((a,b)=>cmp(a.id,b.id)),...(reference?{referenceOutput:reference}:{}),...(r.versions?{versions:r.versions.map(v=>({...v,outputs:found.filter(o=>o.versionOrigin?.containerIndex===v.containerIndex&&o.versionOrigin?.implementation===v.implementation).map(o=>o.id)}))}:{}),diagnostics});
 }
 assert(counts.selected===counts.convertedReview+counts.partialReview+counts.conversionPending+counts.homebrewPending+counts.auxiliaryPending+counts.validationBlocked+counts.consultationReview+counts.definitionSupportReview+counts.mechanicalReferencePending,'functionalConversionAccountingMismatch');
 const exported=valid?packs:[];
 const files=exported.map(pack=>({file:'pack-'+sha(pack.id)+'.v3.json',packId:pack.id,items:pack.items.length,sha256:sha(bytes(pack))}));
 const referenceFiles=references.map(pack=>({file:'reference-'+sha(pack.id)+'.json',packId:pack.id,records:pack.records.length,sha256:sha(bytes(pack))}));
 const coverage=require('./functional-coverage-report').buildCoverage(plan,ledger,counts);
 const manifest=seal({schemaVersion:'dnd-upstream-functional-conversion.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,corpus:plan.bindings.corpus,scope:plan.bindings.scope},converterStages:sorted(stages),counts,pendingReview:{auxiliaryEvidenceRecords,byOwner:pendingByOwner,complete:false},validation:{status:all.length?(valid?'stagingValid':'stagingBlocked'):'noOutputs',codes:validationCodes},files,referenceFiles,referenceValidation:referencePacks===null?'notRun':'inputBound',...(preservePhysicalFallback?{physicalFallback:'inputBound'}:{}),...(preserveCanonicalFallback?{canonicalFallback:'inputBound'}:{}),coverage,ledger,scope:'privateReviewPacksOnly',bootstrapRequired:true,activation:'review-required',runtimeEligible:false,complete:false,executable:false});
 return {manifest,packs:exported,referencePacks:references};
}
function convertSelectedCorpus(main,homebrew,inventory,draft,selection,validate,observe=()=>{}){
 verifyPinnedInputs(main,homebrew);
 observe('inputPlan');
 const plan=buildFunctionalInputPlan(main,homebrew,inventory,draft,selection);
 // Read the exact selected input values to verify the operational boundary.
 // The existing converters still need the immutable full Main snapshot for copy resolution.
 observe('mechanicalConversion');
 const runs=collectMainRuns(main,plan);
 if(plan.rows.some(r=>r.origin==='homebrew'&&r.disposition==='included'&&(r.lane==='resolverEntity'||require('./functional-homebrew-physical-route').isRecoveredCanonicalRoot(r))))runs.push(require('./functional-homebrew-converter').collectFunctionalHomebrew(main,homebrew,plan,runs,validate));
 observe('mechanicalRuns',runs);
 const emitted=new Set();
 for(const run of runs)if(run.origin==='homebrew')for(const pack of run.result.packs)for(const item of pack.items){
  const p=item.provenance,kind=JSON.parse(p.entityKey)[0];
  emitted.add(coord('homebrew',p.path,kind,p.index));
 }
 const fallbackCoordinates=require('./functional-homebrew-physical-route').reviewFallbackCoordinates(plan,emitted,{physical:true,canonical:true});
 observe('referenceConversion');
 const references=buildVerifiedReferencePacks(main,homebrew,inventory,draft,selection,plan,{fallbackCoordinates});
 observe('jointStaging');
 return assembleReviewConversion(plan,runs,validate,references,{preservePhysicalFallback:true,preserveCanonicalFallback:true});
}
function publicConversionSummary(m){
 return {schemaVersion:m.schemaVersion,commits:m.commits,counts:m.counts,pendingReview:m.pendingReview,coverage:m.coverage?{observed:m.coverage.observed,selected:m.coverage.selected,byFamily:m.coverage.byFamily}:undefined,validation:m.validation.status,packCount:m.files.length,referencePackCount:m.referenceFiles?.length??0,fingerprint:m.fingerprint,complete:false,runtimeEligible:false};
}
function writePrivateReviewConversion(result,out,root){
 const parent=fs.realpathSync(path.dirname(path.resolve(out))),repo=fs.realpathSync(root),relative=path.relative(repo,parent);
 assert(relative&&(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)),'functionalConversionOutputMustBeOutsideRepository');
 const dir=path.join(parent,path.basename(out));
 const {manifest,packs,referencePacks=[]}=result;
 assert(manifest.files.length===packs.length&&(manifest.referenceFiles??[]).length===referencePacks.length,'functionalConversionFileMismatch');
 const {fingerprint,...body}=manifest;
 assert(digest(body)===fingerprint&&manifest.runtimeEligible===false&&manifest.executable===false,'functionalConversionManifestInvalid');
 // Exclusive directory, manifest written last. On an ordinary write failure,
 // clean up only the directory created here; interrupted runs have no manifest.
 fs.mkdirSync(dir,{mode:0o700});
 try{
  for(const [i,p] of packs.entries()){
   const f=manifest.files[i],raw=bytes(p);
   assert(f.file==='pack-'+sha(p.id)+'.v3.json'&&f.packId===p.id&&f.sha256===sha(raw)&&f.items===p.items.length,'functionalConversionFileMismatch');
   fs.writeFileSync(path.join(dir,f.file),raw,{flag:'wx',mode:0o600});
  }
  for(const [i,p] of referencePacks.entries()){
   const f=manifest.referenceFiles[i],raw=bytes(p);
   assert(f.file==='reference-'+sha(p.id)+'.json'&&f.packId===p.id&&f.sha256===sha(raw)&&f.records===p.records.length,'functionalConversionReferenceFileMismatch');
   fs.writeFileSync(path.join(dir,f.file),raw,{flag:'wx',mode:0o600});
  }
  fs.writeFileSync(path.join(dir,'manifest.json'),bytes(manifest),{flag:'wx',mode:0o600});
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
 return dir;
}
// Use the same production staging validator, compiling only trusted local TS
// modules. No upstream JavaScript is loaded or executed.
function loadStagingValidator(root){
 const ts=require('typescript'),src=path.join(root,'src')+path.sep,prior=require.extensions['.ts'];
 require.extensions['.ts']=(mod,file)=>{
  assert(file.startsWith(src),'functionalConversionUnexpectedTsModule');
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},fileName:file}).outputText,file);
 };
 try{return require(path.join(root,'src/compendium/importV3Staging.ts')).stageImportV3;}
 finally{if(prior)require.extensions['.ts']=prior;else delete require.extensions['.ts'];}
}
function run(args,{observe=()=>{},print=console.log}={}){
 assert(args.length===5,'Usage: node functional-convert.js MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON NEW_OUTPUT_DIR');
 const [mainDir,brewDir,draftPath,selectionPath,out]=args,root=path.resolve(__dirname,'../..');
 const lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const draft=read(draftPath),selectionDoc=read(selectionPath),selection=selectionDoc.selection??selectionDoc;
 const app=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
 assert(app===draft.commits.application,'functionalConversionApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const main=openSnapshot(mainDir,lock.main.commit,{batchJson:true}),brew=openSnapshot(brewDir,lock.homebrew.commit,{batchJson:true});
 observe('loadValidator');
 const result=convertSelectedCorpus(main,brew,buildInventory(main,brew,lock.asOf),draft,selection,loadStagingValidator(root),observe);
 observe('writeReview');
 writePrivateReviewConversion(result,out,root);
 print(JSON.stringify(publicConversionSummary(result.manifest)));
 return result.manifest;
}
module.exports={collectMainRuns,assembleReviewConversion,convertSelectedCorpus,publicConversionSummary,writePrivateReviewConversion,loadStagingValidator,run};
if(require.main===module){try{run(process.argv.slice(2));process.exitCode=2;}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalConversionFailed');process.exitCode=1;}}
