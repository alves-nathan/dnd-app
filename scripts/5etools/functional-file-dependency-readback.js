'use strict';
// Called only after typed packs and reference endpoints have been verified
// against the bound plan, ledger and raw snapshots by raw readback.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const key=(origin,source,kind)=>JSON.stringify([origin,source,kind]);
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function buildFileDependencyReadback(plan,manifest,items,roots,referenceEndpoints,snapshots){
 // Fixed public categories; arbitrary upstream kinds and IDs stay private.
 const canonicalKinds=new Set(['class','subclass','classFeature','subclassFeature','spell','feat','optionalfeature','item','baseitem','magicvariant','monster','race','subrace','background','condition']);
 const knownDiagnostics=new Set(['homebrewReviewRequired','homebrewClassStructuralReviewPending','homebrewClassEndpointPending','homebrewClassFeatureOwnerMismatch','homebrewClassGraphNotClosed','homebrewClassSourceBindingPending','homebrewIdentityPending','homebrewSpellNoResolvedClassPending','homebrewCopySemanticsReviewPending','homebrewCopyVersionOrTemplatePending','homebrewItemTypePending','homebrewCreatureStructurePending','homebrewOriginStructurePending','homebrewVariantBasePending','homebrewVariantBaseEndpointPending','homebrewVariantNoMaterializedBase','homebrewFileDependencyPending','homebrewSourceBindingPending','homebrewCandidateStagingPending','homebrewConversionPending','unsupportedVariantTransform','unsupportedSize','invalidAbilityScore','invalidComponents','invalidItemReference','unknownSchool','weaponDamageUnresolved','weaponDamageTypeUnresolved','invalidFeatureType','invalidEntries','copyOrVariantPending','publicationRelationshipPending','homebrewInputMismatch','homebrewCopyEditionPending','homebrewCopyCycle','homebrewCopyDepthPending','homebrewCopyInputPending','homebrewCopyApprovalPending','homebrewCopyMainEndpointPending','homebrewCopyQualifierPending','homebrewCopyNamespaceCollision','homebrewCopyDeclarationPending','homebrewCopyLineageMismatch','invalidIdentity','invalidEntity','missingTarget','ambiguousTarget','unsupportedMod','unsupportedModMode','unsupportedModPath']);
 const repairTargets=new Map();
 const rows=new Map(plan.rows.map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),refs=new Map(referenceEndpoints.map(r=>[coord(r),r])),byId=new Map(items.map(i=>[i.id,i])),targets=new Map(),groups=new Map();
 for(const r of roots.records){
  const d=rows.get(coord(r));if(!d||d.disposition!=='included'||typeof d.sourceId!=='string')continue;
  const [origin,source]=JSON.parse(d.sourceId);
  if(origin!==r.origin||typeof source!=='string'||r.origin==='homebrew'&&!d.homebrewReview)continue;
  const k=key(origin,source,r.kind),list=targets.get(k)||[];list.push(r);targets.set(k,list);
 }
 for(const item of items){
  const review=item.metadata?.homebrewDependencyReview;
  if(!review)continue;
  assert(item.provenance?.origin==='homebrew'&&review.runtimeEligible===false&&review.activation==='review-required'&&Array.isArray(review.edges),'functionalFileDependencyReadbackReviewInvalid');
  const k=JSON.stringify([item.provenance.path,item.source.rulesEra]),edgeFingerprint=digest(review.edges);
  let g=groups.get(k);
  // Every consumer's complete edge list is still independently hashed.
  // The first consumer's digest is retained as the private group witness.
  if(g)assert(g.edgeFingerprint===edgeFingerprint&&g.review.scopeStatus===review.scopeStatus,'functionalFileDependencyReadbackGroupMismatch');
  else{g={path:item.provenance.path,era:item.source.rulesEra,review,edgeFingerprint,consumerIds:[]};groups.set(k,g);}
  g.consumerIds.push(item.id);
 }
 const summary={consumerItems:0,groups:groups.size,edges:0,byStatus:{},targetOccurrences:{},consumerItemsByStatus:{},runtimeEligible:false};
 const results=[];
 for(const g of [...groups.values()].sort((a,b)=>cmp(a.path,b.path)||cmp(a.era,b.era))){
  summary.consumerItems+=g.consumerIds.length;
  const edges=g.review.edges.map(e=>{
   summary.edges++;
   const roots=(targets.get(key(e.origin,e.source,e.kind))||[]).filter(r=>e.origin!=='homebrew'||r.path===e.targetPath);
   const counts={},witnesses=[];
   // Scope counts may differ when physical roots are not indexed by the
   // same resolver. Do not claim complete coverage in that case.
   const exact=g.review.scopeStatus==='scopeReady'&&['mainSelectedScope','mainIncludeScope','homebrewSelectedScope','homebrewIncludeScope'].includes(e.status)&&Number.isSafeInteger(e.selectedOccurrences)&&e.selectedOccurrences>0&&roots.length===e.selectedOccurrences;
   if(exact)for(const r of roots){
    const k=coord(r),d=rows.get(k),l=ledger.get(k),ref=refs.get(k);
    assert(l&&l.sourceId===d.sourceId&&l.inputFingerprint===d.valueFingerprint&&Array.isArray(l.outputs),'functionalFileDependencyReadbackLedgerMismatch');
    const direct=l.outputs.map(o=>byId.get(o.id)).filter(i=>i&&!i.metadata?.variantTemplateKey&&!i.metadata?.versionOrigin&&i.provenance?.entityKey===r.key&&i.provenance?.blob===r.blob&&i.provenance?.path===r.path&&i.provenance?.index===r.index&&(r.origin==='main'?i.provenance.origin==='5etools':i.provenance.origin==='homebrew'&&i.source.id===d.homebrewReview.sourceId));
    let status;
    if(direct.length===1)status=direct[0].source.rulesEra===g.era?'directOutput':'editionReview';
    else if(direct.length>1)status='ambiguousDirectOutput';
    else if(ref&&l.referenceOutput?.id===ref.id&&ref.key===r.key)status=ref.usage==='definitionSupport'?'definitionEvidence':ref.usage==='consultation'?'consultationEvidence':'mechanicalReferenceEvidence';
    else if(l.outputs.length)status='derivedOrNonMatchingOutput';
    else status='outputless';
    bump(counts,status);bump(summary.targetOccurrences,status);
    if(status==='outputless'&&snapshots){
     let target=repairTargets.get(k);
     if(!target){
      const value=require('./functional-pending-materialization').readPendingValue(d,snapshots[d.origin],plan.commits[d.origin]);
      assert(!l.outputs.length&&!l.referenceOutput&&digest(value)===d.valueFingerprint,'functionalFileDependencyRepairTargetMismatch');
      target={coordinate:k,origin:d.origin,path:d.path,kind:d.kind,index:d.index,blob:d.blob,sourceId:d.sourceId,inputFingerprint:d.valueFingerprint,identityKey:r.key,ledgerStatus:l.status,diagnostics:[...new Set(l.diagnostics??[])].sort(cmp),pendingWork:l.pendingWork??[],value,consumers:[],approval:false,runtimeEligible:false,executable:false};
      repairTargets.set(k,target);
     }
     target.consumers.push({path:g.path,era:g.era,field:e.field,kind:e.kind,source:e.source,consumerIds:[...g.consumerIds].sort(cmp)});
    }
    witnesses.push({coordinate:k,inputFingerprint:d.valueFingerprint,status,...(ref&&l.referenceOutput?.id===ref.id?{referenceId:ref.id}:{}),...(direct.length===1?{itemId:direct[0].id}:{})});
   }
   const covered=(counts.directOutput||0)+(counts.definitionEvidence||0)+(counts.consultationEvidence||0)+(counts.mechanicalReferenceEvidence||0);
   const status=!exact?'scopeEvidenceMismatch':covered!==roots.length?'outputOrEditionPending':e.field==='includes'?'includeSemanticsPending':covered===(counts.directOutput||0)?'directEndpointsReviewPending':'referenceEndpointsReviewPending';
   bump(summary.byStatus,status);
   return {field:e.field,kind:e.kind,source:e.source,origin:e.origin,targetPath:e.targetPath,expectedOccurrences:e.selectedOccurrences??0,matchedOccurrences:roots.length,status,counts,witnesses:witnesses.sort((a,b)=>cmp(a.coordinate,b.coordinate)),semanticClosure:'notEstablished',runtimeEligible:false};
  });
  // Count each consumer once per distinct status, not once per target.
  for(const status of new Set(edges.map(e=>e.status)))bump(summary.consumerItemsByStatus,status,g.consumerIds.length);
  results.push({path:g.path,era:g.era,consumerIds:g.consumerIds.sort(cmp),edges});
 }
 const repairRecords=[...repairTargets.values()].sort((a,b)=>cmp(a.coordinate,b.coordinate));
 const repairSummary={uniqueTargets:repairRecords.length,affectedConsumers:0,byOrigin:{},byKind:{},byLedgerStatus:{},byDiagnostic:{},runtimeEligible:false};
 const affected=new Set();
 for(const r of repairRecords){
  bump(repairSummary.byOrigin,r.origin);
  bump(repairSummary.byKind,canonicalKinds.has(r.kind)?r.kind:'other');
  bump(repairSummary.byLedgerStatus,['homebrewPending','conversionPending','validationBlocked','partialReview','auxiliaryPending','mechanicalReferencePending'].includes(r.ledgerStatus)?r.ledgerStatus:'other');
  for(const code of new Set(r.diagnostics.map(c=>knownDiagnostics.has(c)?c:'other')))bump(repairSummary.byDiagnostic,code);
  for(const link of r.consumers)for(const id of link.consumerIds)affected.add(id);
 }
 repairSummary.affectedConsumers=affected.size;
 if(snapshots)assert(repairRecords.reduce((n,r)=>n+r.consumers.length,0)===(summary.targetOccurrences.outputless||0),'functionalFileDependencyRepairCoverageMismatch');
 const repairBody={schemaVersion:'dnd-upstream-file-dependency-repair-inputs.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary:repairSummary,records:repairRecords,scope:'privateOutputlessDependencyRepairOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 const repairInputs=snapshots?{...repairBody,fingerprint:digest(repairBody)}:undefined;
 if(repairInputs)summary.repairInputs=repairSummary;
 const body={schemaVersion:'dnd-upstream-file-dependency-readback.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,groups:results,...(repairInputs?{repairInputs}:{}),scope:'privateDependencyEndpointEvidenceOnly',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildFileDependencyReadback};
