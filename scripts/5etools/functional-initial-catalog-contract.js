'use strict';
// Private initial-catalog contract: inventory and fail-closed readiness
// assessment, not a runtime bundle, installer, signature or activation.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {digest}=require('./integrated-review');
const {buildCoverage}=require('./functional-coverage-report');
const {prepareAuxiliaryDisposition,applyAuxiliaryDisposition}=require('./functional-auxiliary-disposition');
const {verifyReviewDirectory}=require('./functional-review-readback');
const {privateOutput}=require('./functional-homebrew-review-workflow');
const {openSnapshot,buildInventory}=require('./inventory');
const {verifyPinnedInputs}=require('./functional-corpus');
const {buildFunctionalInputPlan}=require('./functional-input-plan');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const seal=b=>({...b,fingerprint:digest(b)});
// Count disjoint physical input rows, not expanded item/variant outputs.
function consultationCoverage(plan,manifest,evidence){
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 const pending=new Set(['partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','mechanicalReferencePending']);
 const hash=createHash('sha256'),byKind=Object.create(null);
 const summary={selectedRows:0,canonicalReviewRows:0,referenceReviewRows:0,pendingOutputlessRows:0,unavailableRows:0,verifiedPendingConsultationRows:0,representedRows:0,reviewAccessibleRows:0,remainingSelectedRows:0};
 for(const r of plan.rows){
  if(r.disposition!=='included')continue;
  const coordinate=JSON.stringify([r.origin,r.path,r.kind,r.index]),l=ledger.get(coordinate);
  assert(l&&l.inputFingerprint===r.valueFingerprint&&Array.isArray(l.outputs)&&!(l.outputs.length&&l.referenceOutput),'functionalInitialCatalogConsultationCoverageMismatch');
  summary.selectedRows++;
  if(l.outputs.length&&manifest.validation.status==='stagingValid')summary.canonicalReviewRows++;
  else if(l.referenceOutput&&manifest.referenceValidation==='inputBound')summary.referenceReviewRows++;
  else if(!l.outputs.length&&!l.referenceOutput&&pending.has(l.status)){
   summary.pendingOutputlessRows++;
   hash.update(JSON.stringify([coordinate,r.valueFingerprint,l.status])+'\n');
   byKind[r.kind]=(byKind[r.kind]||0)+1;
  }else summary.unavailableRows++;
 }
 assert(summary.selectedRows===manifest.counts.selected,'functionalInitialCatalogConsultationCoverageMismatch');
 const coverageSha256=hash.digest('hex');
 if(evidence!==undefined){
  const {fingerprint,...body}=evidence;
  assert(evidence.schemaVersion==='dnd-upstream-pending-consultation-evidence.v1'&&digest(body)===fingerprint&&digest(evidence.commits)===digest(plan.commits)&&evidence.bindings?.inputPlan===plan.fingerprint&&evidence.bindings?.manifest===manifest.fingerprint&&evidence.approval===false&&evidence.complete===false&&evidence.runtimeEligible===false&&evidence.executable===false&&/^[a-f0-9]{64}$/.test(evidence.materializationSha256)&&evidence.coverageSha256===coverageSha256&&evidence.indexedRows===summary.pendingOutputlessRows&&digest(evidence.byKind)===digest(byKind),'functionalInitialCatalogConsultationEvidenceMismatch');
  summary.verifiedPendingConsultationRows=evidence.indexedRows;
 }
 summary.representedRows=summary.canonicalReviewRows+summary.referenceReviewRows;
 summary.reviewAccessibleRows=summary.representedRows+summary.verifiedPendingConsultationRows;
 summary.remainingSelectedRows=summary.selectedRows-summary.reviewAccessibleRows;
 return {...summary,scope:'privateReviewEvidenceOnly',pendingConsultation:evidence?'snapshotVerifiedIndex':'notEstablished',runtimeEligible:false};
}
// Verify the observed denominator independently of the selected consultation
// count. Unattributed evidence is never promoted into selected or usable data.
function observedCoverage(plan,manifest,consultation,evidence){
 const ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),expected=new Map();
 const summary={observedRows:plan.rows.length,selectedRows:consultation.selectedRows,selectedReviewAccessibleRows:consultation.reviewAccessibleRows,excludedRows:0,namedSourcePendingRows:0,unattributedPendingRows:0,verifiedUnattributedEvidenceRows:0,privatelyAccountedRows:0,remainingObservedRows:0};
 for(const r of plan.rows){
  const k=JSON.stringify([r.origin,r.path,r.kind,r.index]),l=ledger.get(k);
  if(r.disposition==='included')continue;
  assert(l&&l.status===r.disposition&&l.sourceId===r.sourceId&&!l.outputs.length&&!l.referenceOutput,'functionalInitialCatalogObservedCoverageMismatch');
  if(r.disposition==='excluded'){summary.excludedRows++;continue;}
  assert(['sourcePending','sharedSupportPending'].includes(r.disposition),'functionalInitialCatalogObservedCoverageMismatch');
  if(r.sourceId===JSON.stringify([r.origin,null]))expected.set(k,r);
  else {assert(r.disposition==='sourcePending','functionalInitialCatalogObservedCoverageMismatch');summary.namedSourcePendingRows++;}
 }
 summary.unattributedPendingRows=expected.size;
 assert(summary.selectedRows+summary.excludedRows+summary.namedSourcePendingRows+summary.unattributedPendingRows===summary.observedRows&&summary.excludedRows===manifest.counts.excluded&&summary.namedSourcePendingRows+summary.unattributedPendingRows===manifest.counts.sourcePending+manifest.counts.sharedSupportPending,'functionalInitialCatalogObservedCoverageMismatch');
 if(evidence!==undefined){
  const {fingerprint,...body}=evidence;
  assert(evidence.schemaVersion==='dnd-upstream-unattributed-private-evidence.v1'&&digest(body)===fingerprint&&digest(evidence.commits)===digest(plan.commits)&&evidence.bindings?.inputPlan===plan.fingerprint&&evidence.bindings?.manifest===manifest.fingerprint&&evidence.scope==='privateAttributionEvidenceOnly'&&evidence.ownership==='notEstablished'&&evidence.complete===false&&evidence.runtimeEligible===false&&evidence.executable===false&&Array.isArray(evidence.records)&&evidence.records.length===expected.size&&evidence.summary?.rows===expected.size&&evidence.summary.namedPending===summary.namedSourcePendingRows,'functionalInitialCatalogUnattributedEvidenceMismatch');
  const seen=new Set(),byStatus=Object.create(null),byOrigin=Object.create(null);
  for(const v of evidence.records){
   const r=expected.get(v.coordinate);
   assert(r&&!seen.has(v.coordinate)&&v.origin===r.origin&&v.path===r.path&&v.kind===r.kind&&v.index===r.index&&v.blob===r.blob&&v.sourceId===r.sourceId&&v.inputFingerprint===r.valueFingerprint&&v.status===r.disposition&&v.attribution===r.attribution&&v.ownership==='notEstablished'&&v.selected===false&&v.approval===false&&v.runtimeEligible===false&&v.executable===false&&Object.hasOwn(v,'value')&&digest(v.value)===r.valueFingerprint,'functionalInitialCatalogUnattributedEvidenceMismatch');
   seen.add(v.coordinate);byStatus[v.status]=(byStatus[v.status]||0)+1;byOrigin[v.origin]=(byOrigin[v.origin]||0)+1;
  }
  assert(seen.size===expected.size&&digest(byStatus)===digest(evidence.summary.byStatus)&&digest(byOrigin)===digest(evidence.summary.byOrigin),'functionalInitialCatalogUnattributedEvidenceMismatch');
  summary.verifiedUnattributedEvidenceRows=seen.size;
 }
 summary.privatelyAccountedRows=summary.selectedReviewAccessibleRows+summary.verifiedUnattributedEvidenceRows;
 summary.remainingObservedRows=summary.observedRows-summary.privatelyAccountedRows;
 return {...summary,scope:'privateObservedEvidenceOnly',ownership:'notEstablished',runtimeEligible:false};
}
function buildInitialCatalogContract(plan,manifest,disposition,dependencies,pendingConsultation,unattributedEvidence){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.executable===false&&digest(pb)===pf&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.scope==='privateReviewPacksOnly'&&manifest.complete===false&&manifest.runtimeEligible===false&&manifest.executable===false&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits),'functionalInitialCatalogBindingMismatch');
 assert(digest(buildCoverage(plan,manifest.ledger,manifest.counts))===digest(manifest.coverage),'functionalInitialCatalogCoverageMismatch');
 const {worksheet,decisionsTemplate}=prepareAuxiliaryDisposition(manifest);
 let applied;
 if(disposition){
  assert(Array.isArray(disposition.groups),'functionalInitialCatalogDispositionInvalid');
  applied=applyAuxiliaryDisposition(manifest,worksheet,{...decisionsTemplate,decisions:disposition.groups.map(g=>g.decision).filter(Boolean)});
  assert(digest(applied)===digest(disposition),'functionalInitialCatalogDispositionInvalid');
 }else applied=applyAuxiliaryDisposition(manifest,worksheet,decisionsTemplate);
 const consultation=consultationCoverage(plan,manifest,pendingConsultation);
 const observedEvidence=observedCoverage(plan,manifest,consultation,unattributedEvidence);
 const {counts:c}=manifest,blocks=[];
 const block=(code,count)=>{if(count>0)blocks.push({code,count});};
 block('sourceDecisionsPending',c.sourcePending);
 block('sharedSupportAttributionPending',c.sharedSupportPending);
 block('canonicalConversionPending',c.conversionPending);
 block('homebrewReviewPending',c.homebrewPending);
 block('stagingValidationBlocked',c.validationBlocked);
 block('auxiliaryDispositionPending',applied.summary.undecidedRows);
 block('auxiliaryRequiredWorkPending',applied.summary.requiredWorkRows);
 block('mechanicalSemanticsReviewPending',c.partialReview);
 block('mechanicalReferenceImplementationPending',c.mechanicalReferencePending);
 if(dependencies){
  const {fingerprint,...body}=dependencies;
  assert(dependencies.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&dependencies.manifestFingerprint===mf&&digest(dependencies.commits)===digest(plan.commits)&&digest(body)===fingerprint&&dependencies.scope==='explicitCanonicalLinksOnly'&&dependencies.semanticClosure==='notEstablished'&&dependencies.runtimeEligible===false&&dependencies.summary.items===c.exportedItems,'functionalInitialCatalogDependencyBindingMismatch');
  block('typedDependencyEndpointPending',dependencies.summary.unresolved);
  block('typedDependencyCrossEraReviewPending',dependencies.summary.crossEra);
  block('typedDependencyUnknownEraPending',dependencies.summary.unknownEraEdges??0);
  if(dependencies.summary.mainAlternativeSpellLinks){
   const s=dependencies.summary.mainAlternativeSpellLinks,v=dependencies.mainAlternativeSpellLinks;
   assert(s.declarations===s.ownerBound+s.ownerPending&&s.semanticPending===s.declarations&&v?.records.length===s.declarations&&digest(v.summary)===digest(s),'functionalInitialCatalogAlternativeSpellLinkMismatch');
   block('mainAlternativeSpellOwnerPending',s.ownerPending);
   block('mainAlternativeSpellSemanticsPending',s.semanticPending);
   if(dependencies.summary.alternativeSpellForward){
    const f=dependencies.summary.alternativeSpellForward,w=dependencies.alternativeSpellForward;
    assert(f.declarations===s.declarations&&f.ownerBound===s.ownerBound&&f.ownerPending===s.ownerPending&&f.semanticPending===s.semanticPending&&w?.records.length===f.declarations&&digest(w.summary)===digest(f)&&Object.values(f.byStatus).reduce((n,x)=>n+x,0)===f.declarations,'functionalInitialCatalogAlternativeSpellForwardMismatch');
   }
  }
  if(dependencies.summary.mainVariantSpellLinks){
   const s=dependencies.summary.mainVariantSpellLinks,v=dependencies.mainVariantSpellLinks;
   assert(s.declarations===s.linked+s.pending&&v?.records.length===s.declarations&&digest(v.summary)===digest(s),'functionalInitialCatalogVariantSpellMismatch');
   block('mainVariantSpellOwnerPending',s.pending);
   block('mainVariantSpellPolicyPending',s.linked);
  }
  if(dependencies.summary.mainSpellLinks){
   const s=dependencies.summary.mainSpellLinks,v=dependencies.mainSpellLinks;
   assert(s.selectedDeclarations===s.linked+s.alreadyTyped+s.pending&&v?.records.length===s.selectedDeclarations&&digest(v.summary)===digest(s),'functionalInitialCatalogMainSpellLinkMismatch');
   block('mainSpellClassAccessPending',s.pending);
   block('mainSpellPublicationPolicyPending',s.conditionalLinked??0);
  }
  if(dependencies.summary.crossOwnerGrantContract){
   const s=dependencies.summary.crossOwnerGrantContract,v=dependencies.crossOwnerGrantContract;
   assert(s.grants===s.verified+s.pending&&s.semanticPending===s.grants&&s.eraReviewPending<=s.grants&&v?.records.length===s.grants&&digest(v.summary)===digest(s),'functionalInitialCatalogCrossOwnerContractMismatch');
   block('crossOwnerGrantStructurePending',s.pending);
   block('crossOwnerGrantEraReviewPending',s.eraReviewPending);
   block('crossOwnerGrantSemanticsPending',s.semanticPending);
  }
  if(dependencies.summary.mainVariantLinkContract){
   const s=dependencies.summary.mainVariantLinkContract,v=dependencies.mainVariantLinkContract;
   assert(s.variants===s.verified+s.pending&&v?.records.length===s.variants&&digest(v.summary)===digest(s)&&Object.values(s.byStatus).reduce((n,x)=>n+x,0)===s.variants,'functionalInitialCatalogMainVariantContractMismatch');
   block('mainVariantBaseRelationshipPending',s.pending);
  }
  if(dependencies.summary.remainingLinkContract){
   const s=dependencies.summary.remainingLinkContract;
   assert(s.checkedEdges+s.classContractEdges===dependencies.summary.edges&&s.checkedEdges===s.verifiedEdges+s.pendingEdges&&s.classContractEdges===dependencies.summary.classLinkContract?.checkedEdges&&digest(dependencies.remainingLinkContract?.summary)===digest(s),'functionalInitialCatalogRemainingContractMismatch');
   block('typedRemainingLinkStructurePending',s.pendingEdges);
  }
  if(dependencies.summary.classLinkContract){
   const s=dependencies.summary.classLinkContract;
   assert(s.checkedEdges+s.unassessedEdges===dependencies.summary.edges&&s.checkedEdges===s.verifiedEdges+s.pendingEdges&&s.owners===s.ownerStructuresVerified+s.ownerStructuresPending&&s.crossEraEdges===dependencies.summary.crossEra&&digest(dependencies.classLinkContract?.summary)===digest(s),'functionalInitialCatalogClassContractMismatch');
   // Distinct units: owner structures and explicit edge occurrences are
   // independent blockers, not additional physical corpus rows.
   block('typedClassOwnerStructurePending',s.ownerStructuresPending);
   block('typedClassLinkStructurePending',s.pendingEdges);
  }
 }
 // Source/technical retention is not proof that all mandatory dependencies
 // were satisfied. These gates require independent evidence in later stages.
 const gates={scopeAgreement:'notEstablished',legacyIdentityPreservation:'notEstablished',mandatoryDependencyClosure:'notEstablished',reproducibleBuild:'notEstablished',runtimeProjection:'notEstablished',offlineBootstrap:'notEstablished'};
 if(manifest.validation.status!=='stagingValid')block('stagingNotValid',1);
 if(manifest.referenceValidation!=='inputBound')block('referenceValidationMissing',1);
 if(c.emittedItems!==c.exportedItems)block('canonicalExportMismatch',Math.max(1,c.emittedItems-c.exportedItems));
 const packFiles=[
  ...manifest.files.map(f=>({file:f.file,packId:f.packId,sha256:f.sha256,records:f.items,role:'canonicalReview'})),
  ...manifest.referenceFiles.map(f=>({file:f.file,packId:f.packId,sha256:f.sha256,records:f.records,role:'referenceReview'}))
 ].sort((a,b)=>cmp(a.file,b.file));
 assert(new Set(packFiles.map(f=>f.file)).size===packFiles.length&&new Set(packFiles.map(f=>f.packId)).size===packFiles.length&&packFiles.filter(f=>f.role==='canonicalReview').reduce((n,f)=>n+f.records,0)===c.exportedItems&&packFiles.filter(f=>f.role==='referenceReview').reduce((n,f)=>n+f.records,0)===c.referenceRecords,'functionalInitialCatalogFileMismatch');
 return seal({schemaVersion:'dnd-upstream-initial-catalog-contract.v1',contractRevision:'canonical-v3.1',commits:plan.commits,bindings:{inputPlan:pf,conversionManifest:mf,auxiliaryDisposition:applied.fingerprint,...(dependencies?{typedDependencies:dependencies.fingerprint}:{}),...(pendingConsultation?{pendingConsultation:pendingConsultation.fingerprint}:{}),...(unattributedEvidence?{unattributedEvidence:unattributedEvidence.fingerprint}:{}),scope:plan.bindings.scope,corpus:plan.bindings.corpus},
  inventory:{observed:manifest.ledger.length,selected:c.selected,canonicalItems:c.exportedItems,referenceRecords:c.referenceRecords,consultation,observedEvidence,auxiliary:applied.summary,...(dependencies?{typedDependencies:dependencies.summary}:{}),files:packFiles},
  requirements:{localPrivateBuild:true,networkOnFirstLaunch:false,manualImportOnFirstLaunch:false,idempotentBootstrap:true,preserveLocalChanges:true,failClosed:true},
  readiness:{status:'blocked',blockers:blocks,gates},complete:false,runtimeEligible:false,executable:false,activation:'review-required'});
}
function publicInitialCatalogSummary(c){
 return {schemaVersion:c.schemaVersion,commits:c.commits,fingerprint:c.fingerprint,inventory:{observed:c.inventory.observed,selected:c.inventory.selected,canonicalItems:c.inventory.canonicalItems,referenceRecords:c.inventory.referenceRecords,fileCount:c.inventory.files.length,consultation:c.inventory.consultation,observedEvidence:c.inventory.observedEvidence,...(c.inventory.typedDependencies?{typedDependencies:c.inventory.typedDependencies}:{})},readiness:c.readiness,complete:false,runtimeEligible:false,executable:false};
}
function run(args){
 assert(args.length>=6&&args.length<=9,'functionalInitialCatalogUsageInvalid');
 const [mainDir,brewDir,draftPath,selectionPath,dir,out,dispositionPath,consultationPath,readinessPath]=args,root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const main=openSnapshot(mainDir,lock.main.commit,{batchJson:true}),brew=openSnapshot(brewDir,lock.homebrew.commit,{batchJson:true});verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalInitialCatalogApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const inventory=buildInventory(main,brew,lock.asOf),selection=doc.selection??doc;
 const plan=buildFunctionalInputPlan(main,brew,inventory,draft,selection);
 const {manifest,dependencies}=verifyReviewDirectory(dir,plan);
 const sidecar=consultationPath&&consultationPath!=='-'?read(consultationPath):undefined,consultation=sidecar?.pendingConsultation;
 if(sidecar)assert(consultation,'functionalInitialCatalogConsultationEvidenceMismatch');
 const contract=buildInitialCatalogContract(plan,manifest,dispositionPath&&dispositionPath!=='-'?read(dispositionPath):undefined,dependencies,consultation,sidecar?.unattributedEvidence);
 const readiness=readinessPath?require('./functional-review-readiness').buildReviewReadiness(brew,inventory,draft,selection,plan,manifest,contract):undefined;
 privateOutput(out,root,contract);
 if(readiness)privateOutput(readinessPath,root,readiness);
 console.log(JSON.stringify({...publicInitialCatalogSummary(contract),...(readiness?{reviewReadiness:require('./functional-review-readiness').publicReviewReadinessSummary(readiness)}:{})}));
}
module.exports={buildInitialCatalogContract,publicInitialCatalogSummary};
if(require.main===module){try{run(process.argv.slice(2));process.exitCode=2;}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalInitialCatalogFailed');process.exitCode=1;}}
