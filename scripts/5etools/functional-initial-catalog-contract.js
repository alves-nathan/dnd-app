'use strict';
// Private initial-catalog contract: inventory and fail-closed readiness
// assessment, not a runtime bundle, installer, signature or activation.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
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
function buildInitialCatalogContract(plan,manifest,disposition,dependencies){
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
 return seal({schemaVersion:'dnd-upstream-initial-catalog-contract.v1',contractRevision:'canonical-v3.1',commits:plan.commits,bindings:{inputPlan:pf,conversionManifest:mf,auxiliaryDisposition:applied.fingerprint,...(dependencies?{typedDependencies:dependencies.fingerprint}:{}),scope:plan.bindings.scope,corpus:plan.bindings.corpus},
  inventory:{observed:manifest.ledger.length,selected:c.selected,canonicalItems:c.exportedItems,referenceRecords:c.referenceRecords,auxiliary:applied.summary,...(dependencies?{typedDependencies:dependencies.summary}:{}),files:packFiles},
  requirements:{localPrivateBuild:true,networkOnFirstLaunch:false,manualImportOnFirstLaunch:false,idempotentBootstrap:true,preserveLocalChanges:true,failClosed:true},
  readiness:{status:'blocked',blockers:blocks,gates},complete:false,runtimeEligible:false,executable:false,activation:'review-required'});
}
function publicInitialCatalogSummary(c){
 return {schemaVersion:c.schemaVersion,commits:c.commits,fingerprint:c.fingerprint,inventory:{observed:c.inventory.observed,selected:c.inventory.selected,canonicalItems:c.inventory.canonicalItems,referenceRecords:c.inventory.referenceRecords,fileCount:c.inventory.files.length,...(c.inventory.typedDependencies?{typedDependencies:c.inventory.typedDependencies}:{})},readiness:c.readiness,complete:false,runtimeEligible:false,executable:false};
}
function run(args){
 assert(args.length===6||args.length===7,'functionalInitialCatalogUsageInvalid');
 const [mainDir,brewDir,draftPath,selectionPath,dir,out,dispositionPath]=args,root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const main=openSnapshot(mainDir,lock.main.commit),brew=openSnapshot(brewDir,lock.homebrew.commit);verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalInitialCatalogApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const plan=buildFunctionalInputPlan(main,brew,buildInventory(main,brew,lock.asOf),draft,doc.selection??doc);
 const {manifest,dependencies}=verifyReviewDirectory(dir,plan);
 const contract=buildInitialCatalogContract(plan,manifest,dispositionPath?read(dispositionPath):undefined,dependencies);
 privateOutput(out,root,contract);console.log(JSON.stringify(publicInitialCatalogSummary(contract)));
}
module.exports={buildInitialCatalogContract,publicInitialCatalogSummary};
if(require.main===module){try{run(process.argv.slice(2));process.exitCode=2;}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalInitialCatalogFailed');process.exitCode=1;}}
