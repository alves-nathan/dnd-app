'use strict';
// Independent offline readback. Integrity against the pinned input plan,
// not a signature, approval of mechanical semantics, or runtime bootstrap.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {digest}=require('./integrated-review');
const {validateReferencePacks}=require('./functional-reference-pack');
const {buildCoverage}=require('./functional-coverage-report');
const {openSnapshot,buildInventory}=require('./inventory');
const {verifyPinnedInputs}=require('./functional-corpus');
const {buildFunctionalInputPlan}=require('./functional-input-plan');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const sha=b=>createHash('sha256').update(b).digest('hex');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const pendingStatus=new Set(['partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','mechanicalReferencePending']);
const unselected=new Set(['excluded','sourcePending','sharedSupportPending']);
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
// Preserve digest equivalence for all non-null evidence. A missing/missing
// comparison is identical by construction, without two SHA-256 allocations.
const sameEvidence=(a,b)=>a===null&&b===null||digest(a)===digest(b);
function buildPendingReport(manifest){
 const groups=new Map(),sourceDecisions=new Map(),owners=Object.create(null);
 let pendingRows=0,unpreservedRows=0,auxiliaryPreserved=0;
 for(const r of manifest.ledger){
  if(unselected.has(r.status)){
   const s=sourceDecisions.get(r.sourceId)||{sourceId:r.sourceId,excluded:0,sourcePending:0,sharedSupportPending:0};
   s[r.status]++;sourceDecisions.set(r.sourceId,s);continue;
  }
  if(!pendingStatus.has(r.status))continue;
  pendingRows++;
  if(!r.outputs.length&&!r.referenceOutput)unpreservedRows++;
  if(r.referenceOutput?.usage==='auxiliaryPending')auxiliaryPreserved++;
  assert(Array.isArray(r.pendingWork)&&r.pendingWork.length>0,'functionalReadbackPendingRoutingMissing');
  for(const owner of new Set(r.pendingWork.map(w=>w.owner)))bump(owners,owner);
  for(const w of r.pendingWork){
   const key=JSON.stringify([r.sourceId,w.owner,w.code,r.status]),g=groups.get(key)||{sourceId:r.sourceId,owner:w.owner,code:w.code,status:r.status,rows:[]};
   g.rows.push({coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,outputs:r.outputs.map(o=>o.id),...(r.referenceOutput?{referenceId:r.referenceOutput.id}:{})});
   groups.set(key,g);
  }
 }
 assert(digest(owners)===digest(manifest.pendingReview.byOwner)&&auxiliaryPreserved===manifest.pendingReview.auxiliaryEvidenceRecords,'functionalReadbackPendingAccountingMismatch');
 const body={schemaVersion:'dnd-upstream-functional-pending-report.v1',manifestFingerprint:manifest.fingerprint,commits:manifest.commits,
  groups:[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([,g])=>({...g,rows:g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate))})),
  undecidedOrExcluded:[...sourceDecisions.values()].sort((a,b)=>cmp(a.sourceId,b.sourceId)),summary:{pendingRows,unpreservedRows,auxiliaryPreserved,byOwner:owners},complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function verifyReviewDirectory(dir,plan,{expectedFingerprint,snapshots,sharedReadOnlyMechanicalReports=false,includeVariantOutputs=false,observePhase=()=>{},observeDependencyPhase=()=>{}}={}){
 // Emit fixed internal phase labels only, never input, IDs or values.
 observePhase('manifestLedger');
 const stat=fs.lstatSync(dir);assert(stat.isDirectory()&&!stat.isSymbolicLink(),'functionalReadbackDirectoryInvalid');
 const {fingerprint:pf,...pb}=plan;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.scope==='privateConversionInputs'&&plan.executable===false&&digest(pb)===pf,'functionalReadbackPlanInvalid');
 const seenFiles=new Set();
 function read(file){
  assert(!seenFiles.has(file)&&/^(?:manifest|pack-[a-f0-9]{64}\.v3|reference-[a-f0-9]{64})\.json$/.test(file),'functionalReadbackFileNameInvalid');
  seenFiles.add(file);const p=path.join(dir,file),s=fs.lstatSync(p);
  assert(s.isFile()&&!s.isSymbolicLink(),'functionalReadbackFileTypeInvalid');
  const bytes=fs.readFileSync(p);return {bytes,value:JSON.parse(bytes.toString('utf8'))};
 }
 const {value:m}=read('manifest.json'),{fingerprint,...body}=m;
 assert(m.schemaVersion==='dnd-upstream-functional-conversion.v1'&&m.scope==='privateReviewPacksOnly'&&m.activation==='review-required'&&m.bootstrapRequired===true&&m.runtimeEligible===false&&m.complete===false&&m.executable===false&&digest(body)===fingerprint&&(!expectedFingerprint||fingerprint===expectedFingerprint),'functionalReadbackManifestInvalid');
 assert(digest(m.commits)===digest(plan.commits)&&m.bindings.inputPlan===pf&&m.bindings.corpus===plan.bindings.corpus&&m.bindings.scope===plan.bindings.scope,'functionalReadbackBindingMismatch');
 assert(Array.isArray(m.files)&&Array.isArray(m.referenceFiles)&&Array.isArray(m.ledger),'functionalReadbackManifestInvalid');
 const ledger=new Map(m.ledger.map(r=>[r.coordinate,r])),rows=new Map(plan.rows.map(r=>[coordinate(r),r]));
 assert(ledger.size===m.ledger.length&&ledger.size===rows.size&&rows.size===plan.rows.length,'functionalReadbackLedgerMismatch');
 const counts=Object.create(null),expectedItems=new Map(),expectedRefs=new Map();
 for(const [key,r] of rows){
  const l=ledger.get(key);
  assert(l&&l.sourceId===r.sourceId&&l.inputFingerprint===r.valueFingerprint&&l.lane===r.lane&&Array.isArray(l.outputs)&&Array.isArray(l.diagnostics),'functionalReadbackLedgerMismatch');
  assert(r.disposition==='included'?!unselected.has(l.status):l.status===r.disposition,'functionalReadbackDispositionMismatch');
  bump(counts,l.status);
  if(unselected.has(l.status))assert(!l.outputs.length&&!l.referenceOutput,'functionalReadbackUnselectedOutput');
  assert(!l.referenceOutput||!l.outputs.length,'functionalReadbackOutputOverlap');
  for(const o of l.outputs){
   assert(typeof o.id==='string'&&!expectedItems.has(o.id),'functionalReadbackDuplicateItem');
   expectedItems.set(o.id,{o,r,l});
  }
  if(l.referenceOutput){
   assert(!expectedRefs.has(l.referenceOutput.id),'functionalReadbackDuplicateReference');
   expectedRefs.set(l.referenceOutput.id,{o:l.referenceOutput,key});
  }
 }
 for(const key of ['excluded','sourcePending','sharedSupportPending','convertedReview','partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','consultationReview','definitionSupportReview','mechanicalReferencePending'])assert((counts[key]||0)===m.counts[key],'functionalReadbackCountsMismatch');
 assert(expectedItems.size===m.counts.emittedItems&&expectedRefs.size===m.counts.referenceRecords,'functionalReadbackCountsMismatch');
 assert(digest(buildCoverage(plan,m.ledger,m.counts))===digest(m.coverage),'functionalReadbackCoverageMismatch');
 observePhase('canonicalPacks');
 const seenItems=new Set(),packIds=new Set(),canonicalPacks=[];
 for(const f of m.files){
  assert(f.file==='pack-'+sha(f.packId)+'.v3.json'&&!packIds.has(f.packId),'functionalReadbackPackInvalid');packIds.add(f.packId);
  const {bytes,value:p}=read(f.file);
  assert(sha(bytes)===f.sha256,'functionalReadbackHashMismatch');
  assert(p.id===f.packId&&p.templateVersion==='dnd-combat-import.v3'&&p.contractRevision==='canonical-v3.1'&&p.source?.status==='needsReview'&&p.metadata?.activation==='review-required'&&Array.isArray(p.items)&&p.items.length===f.items,'functionalReadbackPackInvalid');
  canonicalPacks.push(p);
  for(const i of p.items){
   const match=expectedItems.get(i.id),prov=i.provenance;
   assert(match&&!seenItems.has(i.id)&&match.o.packId===p.id&&match.o.fingerprint===digest(i)&&['convertedReview','partialReview'].includes(match.l.status),'functionalReadbackItemMismatch');
   const {r}=match,origin=prov?.origin==='5etools'?'main':prov?.origin==='homebrew'?'homebrew':null;
   assert(origin===r.origin&&prov.commit===plan.commits[origin]&&prov.path===r.path&&prov.index===r.index&&prov.blob===r.blob&&JSON.parse(prov.entityKey)[0]===r.kind&&i.source.id===p.source.id&&i.source.status==='needsReview','functionalReadbackItemProvenanceMismatch');
   if(origin==='homebrew')assert((r.lane==='resolverEntity'||require('./functional-homebrew-physical-route').isRecoveredCanonicalRoot(r))&&r.homebrewReview&&digest(i.metadata?.homebrewReview)===digest(r.homebrewReview)&&p.metadata.distribution==='blocked'&&p.metadata.localOnly===true,'functionalReadbackHomebrewBindingMismatch');
   if(origin==='homebrew'&&r.kind==='magicvariant'){
    const variant=require('./functional-homebrew-variants');
    assert(variant.verifyVariantPublicationOutput(r,i),'functionalReadbackVariantPublicationEvidenceMismatch');
    if(i.metadata?.homebrewItemPublicationReview)assert(match.l.status==='partialReview'&&match.l.diagnostics.includes('homebrewItemPublicationRelationshipPending'),'functionalReadbackVariantPublicationEvidenceMismatch');
   }
   if(origin==='homebrew'&&['item','baseitem'].includes(r.kind)){
    const magicalBase=require('./functional-homebrew-magical-baseitem');
    assert(magicalBase.verifyMagicalBaseItem(r,i),'functionalReadbackMagicalBaseItemEvidenceMismatch');
    if(i.metadata?.homebrewMagicalBaseItemReview)assert(match.l.status==='partialReview'&&match.l.diagnostics.includes(magicalBase.marker),'functionalReadbackMagicalBaseItemEvidenceMismatch');
   }
   seenItems.add(i.id);
  }
 }
 assert(seenItems.size===m.counts.exportedItems&&(m.validation.status==='stagingValid'?seenItems.size===expectedItems.size:seenItems.size===0),'functionalReadbackExportMismatch');
 observePhase('referencePacks');
 const references=[];
 for(const f of m.referenceFiles){
  assert(f.file==='reference-'+sha(f.packId)+'.json'&&!packIds.has(f.packId),'functionalReadbackPackInvalid');packIds.add(f.packId);
  const {bytes,value:p}=read(f.file);assert(sha(bytes)===f.sha256,'functionalReadbackHashMismatch');
  assert(p.id===f.packId&&Array.isArray(p.records)&&p.records.length===f.records,'functionalReadbackPackInvalid');references.push(p);
 }
 if(m.referenceValidation==='inputBound'){
  assert(m.physicalFallback===undefined||m.physicalFallback==='inputBound','functionalReadbackPhysicalFallbackInvalid');
  assert(m.canonicalFallback===undefined||m.canonicalFallback==='inputBound','functionalReadbackCanonicalFallbackInvalid');
  const fallbackCoordinates=require('./functional-homebrew-physical-route').reviewFallbackCoordinates(plan,new Set(m.ledger.filter(l=>l.outputs.length).map(l=>l.coordinate)),{physical:m.physicalFallback==='inputBound',canonical:m.canonicalFallback==='inputBound'});
  if(fallbackCoordinates)for(const k of fallbackCoordinates){
   const l=ledger.get(k);
   assert(l?.status==='homebrewPending'&&l.referenceOutput?.usage==='mechanicalReferencePending'&&!l.outputs.length,'functionalReadbackPhysicalFallbackInvalid');
  }
  const actual=validateReferencePacks(plan,references,{fallbackCoordinates});
  assert(actual.size===expectedRefs.size,'functionalReadbackReferenceMismatch');
  for(const [key,o] of actual){const match=expectedRefs.get(o.id);assert(match&&match.key===key&&digest(match.o)===digest(o),'functionalReadbackReferenceMismatch');}
  const canonicalOutputs=new Map(m.ledger.map(l=>[l.coordinate,l.outputs]));
  for(const p of canonicalPacks)for(const i of p.items)if(i.metadata?.homebrewSpellCustomSchoolReview||i.metadata?.reviewCodes?.includes('homebrewSpellCustomSchoolReviewPending')){
   const v=i.provenance,r=rows.get(JSON.stringify(['homebrew',v.path,'spell',v.index]));
   assert(require('./functional-homebrew-custom-spell-school').verifyCustomSchoolOutput(r,i,rows,actual),'functionalReadbackCustomSchoolEvidenceMismatch');
  }
  for(const p of canonicalPacks)for(const i of p.items)if(i.metadata?.homebrewCustomCurrencyReview||i.metadata?.reviewCodes?.includes('homebrewCustomCurrencyReviewPending')){
   const v=i.provenance,r=rows.get(JSON.stringify(['homebrew',v.path,JSON.parse(v.entityKey)[0],v.index]));
   assert(require('./functional-homebrew-custom-currency').verifyCurrencyOutput(r,i,rows,actual),'functionalReadbackCurrencyEvidenceMismatch');
  }
  const typeRows=rows,customTypes=require('./functional-homebrew-custom-item-types');
  let legacyTypeIndex;
  for(const p of canonicalPacks)for(const i of p.items)if(i.metadata?.homebrewCustomItemTypeReview||i.metadata?.reviewCodes?.includes('homebrewCustomItemTypeReviewPending')){
   const v=i.provenance,r=typeRows.get(JSON.stringify(['homebrew',v.path,JSON.parse(v.entityKey)[0],v.index]));
   if(i.metadata?.homebrewCustomItemTypeReview?.uidBasis==='uniqueSameFileLegacyAbbreviation'&&snapshots)legacyTypeIndex??=customTypes.indexLegacyTypeDefinitions(typeRows,snapshots);
   assert(customTypes.verifyCustomItemTypeOutput(r,i,typeRows,actual,legacyTypeIndex),'functionalReadbackCustomItemTypeEvidenceMismatch');
  }
  const qualify=require('./functional-homebrew-definition-dependencies').createDefinitionDependencyReview(plan,actual,canonicalOutputs);
  for(const p of canonicalPacks)for(const i of p.items){
   const expected=qualify(i),evidence=i.metadata?.homebrewDependencyDefinitionReview??null;
   assert(sameEvidence(expected,evidence),'functionalReadbackDefinitionDependencyEvidenceMismatch');
   if(expected){
    const l=expectedItems.get(i.id).l;
    assert(i.metadata.homebrewDependencyReview.materialization==='definitionEndpointsVerifiedReviewPending'&&i.metadata.reviewCodes.includes('homebrewDependencyDefinitionReviewPending')&&l.diagnostics.includes('homebrewDependencyDefinitionReviewPending'),'functionalReadbackDefinitionDependencyEvidenceMismatch');
   }
  }
 }else assert(m.referenceValidation==='notRun'&&!references.length&&!expectedRefs.size&&m.canonicalFallback===undefined&&m.physicalFallback===undefined,'functionalReadbackReferenceMismatch');
 assert(fs.readdirSync(dir).length===seenFiles.size&&fs.readdirSync(dir).every(f=>seenFiles.has(f)),'functionalReadbackUnexpectedFile');
 observePhase('includeAndOptionalOwners');
 const ownerItems=canonicalPacks.flatMap(p=>p.items);
 const includeReview=require('./functional-homebrew-include-collections').createIncludeCollectionReview(plan,ownerItems);
 for(const p of canonicalPacks)for(const i of p.items){
  const expected=includeReview(i),actual=i.metadata?.homebrewIncludeCollectionReview??null;
  assert(sameEvidence(expected,actual),'functionalReadbackIncludeCollectionEvidenceMismatch');
  if(expected){
   const l=expectedItems.get(i.id).l;
   assert(i.metadata.homebrewDependencyReview.materialization==='includeCollectionVerifiedReviewPending'&&i.metadata.reviewCodes.includes('homebrewIncludeCollectionReviewPending')&&l.diagnostics.includes('homebrewIncludeCollectionReviewPending'),'functionalReadbackIncludeCollectionEvidenceMismatch');
  }
 }
 const ownerModule=require('./functional-homebrew-optional-owners');
 const optionalOwners=ownerModule.buildOptionalFeatureOwnerEvidence(ownerItems,rows,references);
 for(const item of ownerItems)if(item.provenance?.origin==='homebrew'){
  const expected=optionalOwners.get(item.id)??null;
  assert(sameEvidence(item.metadata?.homebrewOptionalFeatureOwnerReview??null,expected),'functionalReadbackOptionalOwnerEvidenceMismatch');
  if(expected?.links.some(l=>l.dependencyWitness)){
   const l=expectedItems.get(item.id).l;
   assert(item.metadata.reviewCodes.includes('homebrewOptionalFeatureOwnerContextReviewPending')&&l.diagnostics.includes('homebrewOptionalFeatureOwnerContextReviewPending'),'functionalReadbackOptionalOwnerEvidenceMismatch');
  }
 }
 const crossFileOptionalOwners=ownerModule.summarizeCrossFileOwners(ownerItems);
 observePhase('deckCardAndVariantIndex');
 const deckCardSession=require('./functional-deck-card-context').createDeckCardSession(plan,m,references);
 // Construct once and share the independently bound variant index with
 // item-group lookup and the specialist rehearsal; no duplicate scan.
 const variantOutputs=(includeVariantOutputs||snapshots)?require('./functional-main-variant-output-evidence').buildVariantOutputIndex(plan,m,canonicalPacks):undefined;
 const itemGroupSession=snapshots?require('./functional-item-group-context').createItemGroupSession(plan,m,canonicalPacks,references,snapshots.main,variantOutputs):undefined;
 observePhase('pendingReport');
 const report=buildPendingReport(m);
 observePhase('rawAndTypedDependencies');
 const combined=snapshots?require('./functional-raw-dependencies').buildDependencyReadback(plan,m,canonicalPacks,snapshots,references,{observePhase:observeDependencyPhase}):null;
 const dependencies=combined?combined.typed:require('./functional-typed-dependencies').buildTypedDependencyReport(m,canonicalPacks);
 const rawDependencies=combined?.raw;
 observePhase('collectionContext');
 const collectionSession=rawDependencies?require('./functional-collection-context').buildCollectionContext(plan,m,ownerItems,rawDependencies.fileDependencies,rows,ledger):undefined;
 observePhase('publicationAccessContext');
 const publicationAccessSession=snapshots?require('./functional-publication-access-context').buildPublicationAccessContext(plan,m,ownerItems,snapshots,dependencies,rows,expectedItems):undefined;
 observePhase('residualContractContext');
 const residualContractSession=snapshots?require('./functional-residual-contract-context').buildResidualContractContext(plan,m,ownerItems,snapshots,dependencies,rows,ledger,expectedItems):undefined;
 observePhase('originGrantContext');
 const originGrantSession=snapshots?require('./functional-origin-grant-context').buildOriginGrantContext(plan,m,canonicalPacks,snapshots,rows,{sharedReadOnly:sharedReadOnlyMechanicalReports}):undefined;
 observePhase('classChoiceContext');
 const classChoiceSession=snapshots?require('./functional-class-choice-context').buildClassChoiceContext(plan,m,canonicalPacks,snapshots,dependencies,optionalOwners,rows,expectedItems,{sharedReadOnly:sharedReadOnlyMechanicalReports}):undefined;
 observePhase('derivedCreatureContext');
 const derivedCreatureSession=snapshots?require('./functional-derived-creature-context').buildDerivedCreatureContext(plan,m,canonicalPacks,snapshots,rows,ledger,{sharedReadOnly:sharedReadOnlyMechanicalReports}):undefined;
 observePhase('itemMechanicalContext');
 const itemMechanicalSession=snapshots?require('./functional-item-mechanical-context').buildItemMechanicalContext(plan,m,canonicalPacks,snapshots,{sharedReadOnly:sharedReadOnlyMechanicalReports}):undefined;
 observePhase('completed');
 return {manifest:m,report,dependencies,deckCardSession,...(collectionSession?{collectionSession}:{}),...(publicationAccessSession?{publicationAccessSession}:{}),...(residualContractSession?{residualContractSession}:{}),...(originGrantSession?{originGrantSession}:{}),...(classChoiceSession?{classChoiceSession}:{}),...(derivedCreatureSession?{derivedCreatureSession}:{}),...(itemMechanicalSession?{itemMechanicalSession}:{}),...(combined?{rewardSpellSession:combined.rewardSpellSession,referenceRuleSession:combined.referenceRuleSession,qualifiedReferenceSession:combined.qualifiedReferenceSession}:{}),...(itemGroupSession?{itemGroupSession}:{}),...(includeVariantOutputs&&variantOutputs?{variantOutputs}:{}),...(rawDependencies?{rawDependencies}:{}),summary:{files:seenFiles.size,items:seenItems.size,references:expectedRefs.size,hashesVerified:true,inputBound:true,crossFileOptionalOwners,deckCardContext:deckCardSession.prepared.summary,...(itemGroupSession?{itemGroupContext:itemGroupSession.prepared.summary}:{}),pending:report.summary,typedDependencies:dependencies.summary,...(rawDependencies?{rawDependencies:rawDependencies.summary}:{}),referenceValidation:m.referenceValidation,complete:false,runtimeEligible:false}};
}
function run(args){
 assert(args.length===6||args.length===7||args.length===8||args.length===9&&['--scope-matrix','--scope-execution','--grant-context','--edition-review','--direct-context','--alternative-spell-context','--alternative-spell-policy','--selector-context-groups'].includes(args[7]),'functionalReadbackUsageInvalid');
 const [mainDir,brewDir,draftPath,selectionPath,dir,out,pendingFile,identityDecisionsFile,matrixDecisionsFile]=args,root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json');
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),draft=read(draftPath),doc=read(selectionPath);
 const main=openSnapshot(mainDir,lock.main.commit,{batchJson:true}),brew=openSnapshot(brewDir,lock.homebrew.commit,{batchJson:true});verifyPinnedInputs(main,brew);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalReadbackApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const inventory=buildInventory(main,brew,lock.asOf),selection=doc.selection??doc;
 const plan=buildFunctionalInputPlan(main,brew,inventory,draft,selection);
 const r=verifyReviewDirectory(dir,plan,{snapshots:{main,homebrew:brew},includeVariantOutputs:identityDecisionsFile==='--scope-execution'});
 const contractWorkQueue=require('./functional-contract-work-queue').buildContractWorkQueue(plan,r.manifest);
 const referenceContractReconciliation=require('./functional-reference-contract-reconciliation').buildReferenceContractReconciliation(contractWorkQueue,r);
 const contractCoverage=require('./functional-contract-coverage').buildContractCoverage(contractWorkQueue,r,referenceContractReconciliation);
 const residual=require('./functional-residual-inventory').buildResidualInventory(r.manifest);
 const scopeQueue=require('./functional-scope-review-queue').buildScopeReviewQueue(plan,r.manifest);
 const attribution=require('./functional-attribution-worksheet').buildAttributionWorksheet(plan,r.manifest);
 const neutralSupport=require('./functional-neutral-support-evidence').buildNeutralSupportEvidence(plan,r.manifest,{main,homebrew:brew},attribution);
 const unattributedEvidence=require('./functional-unattributed-evidence').buildUnattributedEvidence(plan,r.manifest,{main,homebrew:brew},attribution);
 const {worksheet}=require('./functional-homebrew-review-workflow').prepareReview(brew,inventory,draft,selection);
 const identityReconciliation=require('./functional-identity-reconciliation').buildIdentityReconciliation(plan,r.manifest,{main,homebrew:brew},worksheet);
 const sourceIdentityEvidence=require('./functional-source-identity-evidence').buildSourceIdentityEvidence(brew,inventory,draft,selection,worksheet,plan,identityReconciliation);
 const identityReview=require('./functional-identity-reference-review').buildIdentityReferenceReview(plan,r.manifest,{main,homebrew:brew},sourceIdentityEvidence);
 const identityDecisionGuide=require('./functional-identity-decision-guide').buildIdentityDecisionGuide(sourceIdentityEvidence,identityReview);
 const identityDisposition=identityDecisionsFile&&!['--scope-matrix','--scope-execution','--grant-context','--edition-review','--direct-context','--alternative-spell-context','--alternative-spell-policy','--selector-context-groups'].includes(identityDecisionsFile)?require('./functional-identity-reference-review').applyIdentityReferenceReview(identityReview,read(identityDecisionsFile)):undefined;
 let scopeMatrix,scopeMatrixDisposition,scopeExecution,grantContext,editionReview,editionDisposition,directContext,alternativeSpellContext,alternativeSpellPolicy,alternativeSpellPolicyDisposition,selectorContextGroups;
 if(identityDecisionsFile==='--selector-context-groups')selectorContextGroups=require('./functional-spell-selector-context').buildSelectorContextGroups(r.dependencies,r.rawDependencies).prepared;
 if(identityDecisionsFile==='--alternative-spell-policy'){
  const session=require('./functional-alternative-spell-policy').createAlternativeSpellPolicySession(r.dependencies,r.rawDependencies);
  alternativeSpellPolicy=session.prepared;
  if(matrixDecisionsFile)alternativeSpellPolicyDisposition=session.apply(read(matrixDecisionsFile));
 }
 if(identityDecisionsFile==='--alternative-spell-context'){
  assert(matrixDecisionsFile,'functionalAlternativeContextRequestInvalid');
  alternativeSpellContext=require('./functional-alternative-spell-context').createAlternativeSpellContextSession(r.dependencies,r.rawDependencies).evaluate(read(matrixDecisionsFile));
 }
 if(identityDecisionsFile==='--direct-context'){
  assert(matrixDecisionsFile,'functionalDirectContextRequestInvalid');
  directContext=require('./functional-direct-link-context').createDirectLinkContextSession(r.dependencies).evaluate(read(matrixDecisionsFile));
 }
 if(identityDecisionsFile==='--edition-review'){
  const session=require('./functional-edition-review').createEditionReviewSession(r.dependencies);
  editionReview=session.prepared;
  if(matrixDecisionsFile)editionDisposition=session.apply(read(matrixDecisionsFile));
 }
 if(identityDecisionsFile==='--grant-context'){
  assert(matrixDecisionsFile,'functionalCrossOwnerContextRequestInvalid');
  grantContext=require('./functional-cross-owner-context').createCrossOwnerContextSession(r.dependencies).evaluate(read(matrixDecisionsFile));
 }
 if(['--scope-matrix','--scope-execution'].includes(identityDecisionsFile)){
  const session=require('./functional-attribution-disposition').createAttributionDispositionSession(plan,r.manifest,{main,homebrew:brew},neutralSupport);
  const matrix=require('./functional-scope-decision-matrix').createScopeDecisionMatrix(plan,r.manifest,identityReview,session);
  scopeMatrix=matrix.prepared;
  if(identityDecisionsFile==='--scope-execution')assert(matrixDecisionsFile,'functionalScopeExecutionDecisionsRequired');
  if(matrixDecisionsFile){
   const decisions=read(matrixDecisionsFile);
   scopeMatrixDisposition=matrix.apply(decisions);
   if(identityDecisionsFile==='--scope-execution'){
    const result=session.prepareSpecialistObligations(decisions.neutral,decisions.residual,r.variantOutputs);
    assert(result.report.fingerprint===scopeMatrixDisposition.bindings.attributionDisposition,'functionalScopeExecutionDispositionMismatch');
    scopeExecution=require('./functional-attribution-execution').assembleAttributionExecution(plan,r.manifest,result);
   }
  }
 }
 const consultation=pendingFile&&pendingFile!=='-'?require('./functional-pending-consultation').createPendingConsultation(plan,r.manifest,{main,homebrew:brew},identityReconciliation,{file:pendingFile,root}):undefined;
 const pendingMaterialization=consultation?.materialization,pendingConsultation=consultation?.summary;
 if(pendingMaterialization)assert(pendingMaterialization.rows===r.report.summary.unpreservedRows,'functionalPendingMaterializationCoverageMismatch');
 require('./functional-homebrew-review-workflow').privateOutput(out,root,{pendingMaterialization,pendingConsultation,inputPlan:plan,pending:r.report,contractWorkQueue,referenceContractReconciliation,contractCoverage,itemMechanicalContext:r.itemMechanicalSession?.prepared,derivedCreatureContext:r.derivedCreatureSession?.prepared,classChoiceContext:r.classChoiceSession?.prepared,originGrantContext:r.originGrantSession?.prepared,qualifiedReferenceContext:r.qualifiedReferenceSession?.prepared,collectionContext:r.collectionSession?.prepared,publicationAccessContext:r.publicationAccessSession?.prepared,residualContractContext:r.residualContractSession?.prepared,deckCardContext:r.deckCardSession.prepared,itemGroupContext:r.itemGroupSession?.prepared,rewardSpellContext:r.rewardSpellSession?.prepared,referenceRuleContext:r.referenceRuleSession?.prepared,typedDependencies:r.dependencies,rawDependencies:r.rawDependencies,residual,scopeQueue,attribution,neutralSupport,unattributedEvidence,identityReconciliation,sourceIdentityEvidence,identityReview,identityDecisionGuide,identityDisposition,scopeMatrix,scopeMatrixDisposition,scopeExecution,grantContext,editionReview,editionDisposition,directContext,alternativeSpellContext,alternativeSpellPolicy,alternativeSpellPolicyDisposition,selectorContextGroups});
 console.log(JSON.stringify({...r.summary,contractWorkQueue:contractWorkQueue.summary,referenceContractReconciliation:referenceContractReconciliation.summary,contractCoverage:contractCoverage.summary,itemMechanicalContext:r.itemMechanicalSession?.prepared.summary,derivedCreatureContext:r.derivedCreatureSession?.prepared.summary,classChoiceContext:r.classChoiceSession?.prepared.summary,originGrantContext:r.originGrantSession?.prepared.summary,qualifiedReferenceContext:r.qualifiedReferenceSession?.prepared.summary,collectionContext:r.collectionSession?.prepared.summary,publicationAccessContext:r.publicationAccessSession?.prepared.summary,residualContractContext:r.residualContractSession?.prepared.summary,residual:residual.summary,scopeQueue:scopeQueue.summary,attribution:attribution.summary,neutralSupport:neutralSupport.summary,unattributedEvidence:unattributedEvidence.summary,identityReconciliation:identityReconciliation.summary,sourceIdentityEvidence:sourceIdentityEvidence.summary,identityReview:identityReview.worksheet.summary,identityDecisionGuide:identityDecisionGuide.summary,...(identityDisposition?{identityDisposition:identityDisposition.summary}:{}),...(scopeMatrix?{scopeMatrix:scopeMatrix.matrix.summary}:{}),...(scopeMatrixDisposition?{scopeMatrixDisposition:scopeMatrixDisposition.summary}:{}),...(scopeExecution?{scopeExecution:scopeExecution.summary}:{}),...(grantContext?{grantContext:grantContext.summary}:{}),...(editionReview?{editionReview:editionReview.worksheet.summary}:{}),...(editionDisposition?{editionDisposition:editionDisposition.summary}:{}),...(directContext?{directContext:directContext.summary}:{}),...(alternativeSpellContext?{alternativeSpellContext:alternativeSpellContext.summary}:{}),...(alternativeSpellPolicy?{alternativeSpellPolicy:alternativeSpellPolicy.worksheet.summary}:{}),...(alternativeSpellPolicyDisposition?{alternativeSpellPolicyDisposition:alternativeSpellPolicyDisposition.summary}:{}),...(selectorContextGroups?{selectorContextGroups:selectorContextGroups.summary}:{}),pendingMaterialization,pendingConsultation:require('./functional-pending-consultation').publicPendingConsultationSummary(pendingConsultation)}));
}
module.exports={verifyReviewDirectory,buildPendingReport};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalReadbackFailed');process.exitCode=1;}}
