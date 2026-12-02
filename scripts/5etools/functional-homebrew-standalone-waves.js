'use strict';
// Partition the entire remaining independent review route, not just a
// repeatedly enlarged prefix. Proposals remain unapproved and private.
const {digest}=require('./integrated-review');
const {buildHomebrewReviewQueue}=require('./functional-homebrew-review-queue');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function prepareStandaloneReviewWaves(draft,worksheet,priorIds=[],{maxSourcesPerEra=64,maxRootRowsPerEra=5000}={}){
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>0,'functionalStandaloneWaveBudgetInvalid');
 const queue=buildHomebrewReviewQueue(draft,worksheet),prior=new Set(priorIds),candidates=new Map(worksheet.candidates.map(c=>[c.selectionId,c]));
 for(const id of prior)assert(candidates.get(id)?.status==='reviewRequired','functionalStandaloneWavePriorInvalid');
 const waves=[],oversized=[],selected=[],byEra={};
 for(const era of ['2014','2024']){
  const eligible=queue.groups.filter(g=>g.route==='standaloneReview'&&g.editionCandidate===era&&!g.members.some(m=>prior.has(m.selectionId))).sort((a,b)=>b.rootRows-a.rootRows||b.classRows-a.classRows||cmp(a.groupId,b.groupId));
  const buckets=[];
  const stats={eligibleSources:eligible.length,eligibleRootRows:0,waves:0,scheduledSources:0,scheduledRootRows:0,oversizedSources:0,oversizedRootRows:0,firstWaveSources:0,firstWaveRootRows:0};
  for(const g of eligible){
   const m=g.members[0],c=candidates.get(m.selectionId);
   assert(g.members.length===1&&c?.status==='reviewRequired'&&c.sourceId===m.sourceId&&c.fingerprint===m.sourceFingerprint&&c.path===g.path&&c.blob===g.blob&&c.fileDeclarationCount===1&&c.fileIndexCount===1&&c.fileMetadataFingerprint&&!c.identityBasis&&c.dependencies.length===0,'functionalStandaloneWaveGroupMismatch');
   const member={selectionId:m.selectionId,sourceId:m.sourceId,sourceFingerprint:m.sourceFingerprint,path:g.path,blob:g.blob,editionCandidate:era,rootRows:g.rootRows,classRows:g.classRows,approved:false,classification:null,rulesEra:null};
   stats.eligibleRootRows+=g.rootRows;
   if(g.rootRows>maxRootRowsPerEra){oversized.push(member);stats.oversizedSources++;stats.oversizedRootRows+=g.rootRows;continue;}
   let bucket=buckets.find(b=>b.members.length<maxSourcesPerEra&&b.rootRows+g.rootRows<=maxRootRowsPerEra);
   if(!bucket){bucket={editionCandidate:era,members:[],rootRows:0,classRows:0};buckets.push(bucket);}
   bucket.members.push(member);bucket.rootRows+=g.rootRows;bucket.classRows+=g.classRows;
   stats.scheduledSources++;stats.scheduledRootRows+=g.rootRows;
  }
  for(const [index,b] of buckets.entries()){
   const decisions=b.members.map(m=>({sourceId:m.sourceId,fingerprint:m.sourceFingerprint,mainCommit:draft.commits.main,homebrewCommit:draft.commits.homebrew,approved:false,reviewer:'',evidence:'',classification:null,rulesEra:null,usagePolicy:'localReviewOnly'}));
   const body={...b,ordinal:index+1,decisionsTemplate:{schemaVersion:'dnd-upstream-functional-review-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions},approval:false,runtimeEligible:false,executable:false};
   waves.push({...body,fingerprint:digest(body)});
  }
  if(buckets.length){selected.push(...buckets[0].members);stats.firstWaveSources=buckets[0].members.length;stats.firstWaveRootRows=buckets[0].rootRows;}
  stats.waves=buckets.length;byEra[era]=stats;
  assert(stats.scheduledSources+stats.oversizedSources===stats.eligibleSources&&stats.scheduledRootRows+stats.oversizedRootRows===stats.eligibleRootRows,'functionalStandaloneWaveCoverageMismatch');
 }
 const all=[...waves.flatMap(w=>w.members),...oversized];
 assert(new Set(all.map(m=>m.selectionId)).size===all.length&&new Set(all.map(m=>m.sourceId)).size===all.length&&all.every(m=>!prior.has(m.selectionId))&&waves.every(w=>w.members.length<=maxSourcesPerEra&&w.rootRows<=maxRootRowsPerEra),'functionalStandaloneWaveCoverageMismatch');
 const priorStandalone=queue.groups.filter(g=>g.route==='standaloneReview'&&g.members.some(m=>prior.has(m.selectionId))).length;
 assert(all.length+priorStandalone===(queue.summary.byRoute.standaloneReview?.sources??0),'functionalStandaloneWaveCoverageMismatch');
 const body={schemaVersion:'dnd-upstream-standalone-review-waves.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,queue:queue.fingerprint},priorSelectionIds:[...prior].sort(),waves,oversized,selected,summary:{byEra,priorStandalone,remainingSources:all.length,remainingRootRows:all.reduce((n,m)=>n+m.rootRows,0),waveCount:waves.length,firstWaveSources:selected.length,firstWaveRootRows:selected.reduce((n,m)=>n+m.rootRows,0),maxSourcesPerEra,maxRootRowsPerEra},scope:'privateStandaloneReviewWavesOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
// The ordinal is an explicit rehearsal choice, not accumulated approval.
function selectStandaloneRehearsalWaves(proposal,ordinals={}){
 const {fingerprint,...body}=proposal;
 assert(proposal.schemaVersion==='dnd-upstream-standalone-review-waves.v1'&&proposal.approval===false&&proposal.executable===false&&digest(body)===fingerprint,'functionalStandaloneWaveSelectionBindingMismatch');
 assert(Object.keys(ordinals).every(k=>['2014','2024'].includes(k)),'functionalStandaloneWaveOrdinalInvalid');
 const selected=[],byEra={};
 for(const era of ['2014','2024']){
  const available=proposal.waves.filter(w=>w.editionCandidate===era);
  const ordinal=ordinals[era]??1;
  assert(Number.isSafeInteger(ordinal)&&ordinal>0&&(available.length?ordinal<=available.length:ordinal===1),'functionalStandaloneWaveOrdinalInvalid');
  const wave=available[ordinal-1];
  if(wave){
   selected.push(...wave.members);
   // Stable membership identity independent of the application commit,
   // worksheet seal or private reviewer decision.
   const membershipFingerprint=digest(wave.members.map(m=>[m.selectionId,m.blob,m.editionCandidate,m.rootRows]).sort((a,b)=>cmp(a[0],b[0])));
   byEra[era]={ordinal,availableWaves:available.length,sources:wave.members.length,rootRows:wave.rootRows,membershipFingerprint};
  }else byEra[era]={ordinal:null,availableWaves:0,sources:0,rootRows:0};
 }
 assert(new Set(selected.map(m=>m.selectionId)).size===selected.length&&selected.every(m=>m.approved===false),'functionalStandaloneWaveCoverageMismatch');
 return {selected,summary:{byEra,sources:selected.length,rootRows:selected.reduce((n,m)=>n+m.rootRows,0),syntheticOnly:true,runtimeEligible:false}};
}
function summarizeStandaloneWaveResult(selection,plan,manifest){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(digest(pb)===pf&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(plan.commits)===digest(manifest.commits),'functionalStandaloneWaveResultBindingMismatch');
 const members=new Map(selection.selected.map(m=>[m.selectionId,m])),seen=new Set(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 const make=()=>({sources:0,selectedRows:0,approvedRows:0,canonicalRows:0,canonicalItems:0,referenceRows:0,pendingFallbackReferenceRows:0,outputlessRows:0,outputlessApprovedRows:0,outputlessUnboundRows:0,outputlessByKind:{},outputlessByDiagnostic:{},pendingMechanicalByKind:{},pendingMechanicalByDiagnostic:{},byStatus:{}});
 const byEra={'2014':make(),'2024':make()};
 const statuses=new Set(['convertedReview','partialReview','homebrewPending','auxiliaryPending','consultationReview','definitionSupportReview','mechanicalReferencePending','validationBlocked','conversionPending']);
 for(const r of plan.rows){
  const m=members.get(r.sourceId);if(!m)continue;
  assert(r.origin==='homebrew'&&r.disposition==='included','functionalStandaloneWaveResultScopeMismatch');
  const l=ledger.get(JSON.stringify([r.origin,r.path,r.kind,r.index])),t=byEra[m.editionCandidate];
  assert(l&&l.sourceId===r.sourceId&&l.inputFingerprint===r.valueFingerprint&&statuses.has(l.status)&&Array.isArray(l.outputs)&&!(l.outputs.length&&l.referenceOutput),'functionalStandaloneWaveResultLedgerMismatch');
  t.selectedRows++;t.byStatus[l.status]=(t.byStatus[l.status]||0)+1;
  if(r.homebrewReview){
   assert(r.homebrewReview.sourceId===m.sourceId&&r.homebrewReview.path===m.path&&r.homebrewReview.blob===m.blob&&r.homebrewReview.rulesEra===m.editionCandidate,'functionalStandaloneWaveResultScopeMismatch');
   t.approvedRows++;seen.add(m.selectionId);
  }
  if(l.outputs.length){t.canonicalRows++;t.canonicalItems+=l.outputs.length;}
  else if(l.referenceOutput){t.referenceRows++;if(l.status==='homebrewPending'&&l.referenceOutput.usage==='mechanicalReferencePending')t.pendingFallbackReferenceRows++;}
  else{
   t.outputlessRows++;
   if(r.homebrewReview)t.outputlessApprovedRows++;else t.outputlessUnboundRows++;
   const kind=['class','subclass','classFeature','subclassFeature','spell','feat','optionalfeature','item','baseitem','magicvariant','monster','race','subrace','background','condition','_meta','itemType','itemProperty','itemMastery','language','skill','sense','legendaryGroup'].includes(r.kind)?r.kind:'other';
   t.outputlessByKind[kind]=(t.outputlessByKind[kind]||0)+1;
   const known=new Set(['publicationRelationshipPending','homebrewClassStructuralReviewPending','homebrewClassPublicationStructurePending','homebrewClassEndpointPending','homebrewClassSourceBindingPending','homebrewClassGraphNotClosed','homebrewClassFeatureOwnerMismatch','homebrewSpellNoResolvedClassPending','homebrewItemTypePending','homebrewItemTypeUidPending','homebrewItemTypeEditionPending','homebrewItemTypeAmbiguousPending','homebrewItemTypeDefinitionPending','homebrewItemTypeCustomIneligible','homebrewItemTypeCustomUnqualifiedUid','homebrewItemTypeCustomNonDirect','homebrewItemTypeCustomNonGeneric','homebrewItemTypeCustomUnobserved','homebrewItemTypeCustomAmbiguous','homebrewItemTypeCustomMainDefinitionPending','homebrewItemTypeCustomShapePending','homebrewItemTypeCustomBindingPending','homebrewItemTypeCustomScopePending','homebrewItemTypeCustomProjectionPending','homebrewOriginPublicationStructurePending','homebrewVariantNoMaterializedBase','homebrewVariantBasePending','homebrewVariantBaseEndpointPending','unsupportedVariantTransform','unsupportedVariantSelector','homebrewOriginStructurePending','homebrewReviewRequired','homebrewIdentityPending','unknownSchool','homebrewSpellSchoolMissing','homebrewSpellSchoolMalformed','homebrewSpellSchoolFullNamePending','homebrewSpellSchoolCustomCodePending','homebrewSpellAccessBlocked_classAccessQualifierPending','homebrewSpellAccessBlocked_classAccessEndpointPending','homebrewSpellAccessBlocked_classAccessEditionPending','homebrewSpellAccessBlocked_duplicateClassAccess','homebrewSpellAccessBlocked_targetNotEmitted','homebrewSpellAccessBlocked_ambiguousIdentity','homebrewSpellAccessBlocked_missingUpstreamIdentity','homebrewSpellAccessBlocked_provenanceMismatch','homebrewSpellAccessBlocked_sourceRequired','homebrewSpellAccessBlocked_unsupportedExpression','homebrewSpellAccessBlocked_homebrewDependencyScopePending','homebrewSpellAccessBlocked_homebrewDependencyNamespaceCollision','homebrewSpellAccessBlocked_other','weaponDamageUnresolved','homebrewFileDependencyPending','homebrewFeaturePublicationStructurePending','homebrewItemPublicationStructurePending','homebrewSpellPublicationStructurePending','homebrewDependencyKindUnobserved','homebrewDependencyTargetReviewRequired','homebrewDependencySourcePending']);
   for(const code of new Set((l.diagnostics??[]).map(c=>known.has(c)?c:'other')))t.outputlessByDiagnostic[code]=(t.outputlessByDiagnostic[code]||0)+1;
  }
  // Keep diagnostics visible after consultation fallback. Representation
  // is not mechanical conversion and must not hide a failed projection.
  if(!l.outputs.length&&l.status==='homebrewPending'&&r.homebrewReview){
   const kind=['class','subclass','classFeature','subclassFeature','spell','feat','optionalfeature','item','baseitem','magicvariant','monster','race','subrace','background','condition','_meta','itemType','itemProperty','itemMastery','language','skill','sense','legendaryGroup'].includes(r.kind)?r.kind:'other';
   t.pendingMechanicalByKind[kind]=(t.pendingMechanicalByKind[kind]||0)+1;
   const known=new Set(['publicationRelationshipPending','homebrewClassStructuralReviewPending','homebrewClassPublicationStructurePending','homebrewClassEndpointPending','homebrewClassSourceBindingPending','homebrewClassGraphNotClosed','homebrewClassFeatureOwnerMismatch','homebrewSpellNoResolvedClassPending','homebrewItemTypePending','homebrewItemTypeUidPending','homebrewItemTypeEditionPending','homebrewItemTypeAmbiguousPending','homebrewItemTypeDefinitionPending','homebrewItemTypeCustomIneligible','homebrewItemTypeCustomUnqualifiedUid','homebrewItemTypeCustomNonDirect','homebrewItemTypeCustomNonGeneric','homebrewItemTypeCustomUnobserved','homebrewItemTypeCustomAmbiguous','homebrewItemTypeCustomMainDefinitionPending','homebrewItemTypeCustomShapePending','homebrewItemTypeCustomBindingPending','homebrewItemTypeCustomScopePending','homebrewItemTypeCustomProjectionPending','homebrewOriginPublicationStructurePending','homebrewVariantNoMaterializedBase','homebrewVariantBasePending','homebrewVariantBaseEndpointPending','unsupportedVariantTransform','unsupportedVariantSelector','homebrewOriginStructurePending','homebrewReviewRequired','homebrewIdentityPending','unknownSchool','homebrewSpellSchoolMissing','homebrewSpellSchoolMalformed','homebrewSpellSchoolFullNamePending','homebrewSpellSchoolCustomCodePending','homebrewSpellAccessBlocked_classAccessQualifierPending','homebrewSpellAccessBlocked_classAccessEndpointPending','homebrewSpellAccessBlocked_classAccessEditionPending','homebrewSpellAccessBlocked_duplicateClassAccess','homebrewSpellAccessBlocked_targetNotEmitted','homebrewSpellAccessBlocked_ambiguousIdentity','homebrewSpellAccessBlocked_missingUpstreamIdentity','homebrewSpellAccessBlocked_provenanceMismatch','homebrewSpellAccessBlocked_sourceRequired','homebrewSpellAccessBlocked_unsupportedExpression','homebrewSpellAccessBlocked_homebrewDependencyScopePending','homebrewSpellAccessBlocked_homebrewDependencyNamespaceCollision','homebrewSpellAccessBlocked_other','weaponDamageUnresolved','homebrewFileDependencyPending','homebrewFeaturePublicationStructurePending','homebrewItemPublicationStructurePending','homebrewSpellPublicationStructurePending','homebrewDependencyKindUnobserved','homebrewDependencyTargetReviewRequired','homebrewDependencySourcePending']);
   for(const code of new Set((l.diagnostics??[]).map(c=>known.has(c)?c:'other')))t.pendingMechanicalByDiagnostic[code]=(t.pendingMechanicalByDiagnostic[code]||0)+1;
  }
 }
 for(const id of seen)byEra[members.get(id).editionCandidate].sources++;
 // Sources with zero bound rows are separately visible; don't report them as
 // exercised merely because they received a synthetic decision.
 for(const era of ['2014','2024']){
  const t=byEra[era];t.requestedSources=selection.summary.byEra[era].sources;
  t.sourcesWithoutBoundRows=t.requestedSources-t.sources;
  assert(t.selectedRows===t.canonicalRows+t.referenceRows+t.outputlessRows,'functionalStandaloneWaveResultLedgerMismatch');
 }
 return {selection:selection.summary,byEra,syntheticOnly:true,complete:false,runtimeEligible:false};
}
module.exports={prepareStandaloneReviewWaves,selectStandaloneRehearsalWaves,summarizeStandaloneWaveResult};
