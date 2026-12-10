'use strict';
// Real immutable-snapshot rehearsal. Never print or upload upstream payloads,
// source names, paths, entity IDs, raw validation messages or private files.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {openSnapshot}=require('./inventory');
const {buildBaseline,readRuntimeProfile}=require('./coverage-baseline');
const {buildPinnedFunctionalCorpus,verifyPinnedInputs}=require('./functional-corpus');
const {prepareOwnerScope}=require('./functional-scope');
const {loadStagingValidator,run,publicConversionSummary}=require('./functional-convert');
const {digest}=require('./integrated-review');
const {safeAuxiliaryCategory,auxiliaryRole}=require('./functional-reference-pack');
const {modifierDiagnosticKey,textDiagnosticKey}=require('./functional-mod-diagnostics');
const {projectionDiagnosticKey}=require('./functional-creature-projection-diagnostics');
const lock=require('./functional-inputs.json');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const dict=()=>Object.create(null);
const safeCode=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_:-]{0,95}$/.test(v)?v:'unclassified';
const safeKind=v=>['spell','creatureStatBlock','weapon','armor','equipment','magicItem','feat','feature','species','background','class','subclass','condition'].includes(v)?v:'other';
const sha=v=>createHash('sha256').update(v).digest('hex');
function summarizeRuns(runs){
 const result=dict();
 for(const {stage,result:r} of runs){
  const byKind=dict(),diagnostics=dict(),reviewCodes=dict(),modifierDiagnostics=dict(),textDiagnostics=dict(),projectionDiagnostics=dict();
  for(const d of r.diagnostics??[]){bump(diagnostics,safeCode(d.code));const key=modifierDiagnosticKey(d.code,d.modifierDiagnostic);if(key)bump(modifierDiagnostics,key);const textKey=textDiagnosticKey(d.code,d.modifierDiagnostic),projectionKey=projectionDiagnosticKey(d.code,d.projectionDiagnostic);if(textKey)bump(textDiagnostics,textKey);if(projectionKey)bump(projectionDiagnostics,projectionKey);}
  for(const p of r.packs)for(const item of p.items){
   bump(byKind,safeKind(item.kind));
   for(const code of item.metadata?.reviewCodes??[])bump(reviewCodes,safeCode(code));
  }
  result[stage]={packs:r.packs.length,items:Object.values(byKind).reduce((a,b)=>a+b,0),byKind,diagnostics,reviewCodes,modifierDiagnostics,textDiagnostics,projectionDiagnostics,...(r.variantTransformDiagnostics?{variantTransformDiagnostics:require('./functional-homebrew-variants').publicTransformCounts(r.variantTransformDiagnostics)}:{})};
 }
 return result;
}
function summarizeLedger(m){
 const byOrigin=dict(),byLane=dict(),diagnosticCodes=dict(),versions=dict(),validationCodes=dict(),auxiliaryByCategory=dict(),auxiliaryByRole=dict();
 let rows=0,outputs=0,referenceOutputs=0;
 for(const r of m.ledger){
  const origin=JSON.parse(r.coordinate)[0];
  assert(['main','homebrew'].includes(origin),'functionalRehearsalOriginInvalid');
  bump(byOrigin[origin]??=dict(),safeCode(r.status));
  bump(byLane[safeCode(r.lane)]??=dict(),safeCode(r.status));
  for(const code of r.diagnostics)bump(diagnosticCodes,safeCode(code));
  for(const v of r.versions??[])bump(versions,safeCode(v.disposition)+(v.outputs.length?':emitted':':noOutput'));
  if(r.status==='auxiliaryPending'){
   const preserved=r.referenceOutput?.usage==='auxiliaryPending';
   const category=preserved?safeAuxiliaryCategory(r.referenceOutput.auxiliaryCategory):'notPreserved';
   bump(auxiliaryByCategory,category);bump(auxiliaryByRole,preserved?auxiliaryRole(category):'notPreserved');
   if(preserved)assert(r.referenceOutput.auxiliaryRole===auxiliaryRole(category),'functionalRehearsalAuxiliaryRoleMismatch');
  }
  rows++;outputs+=r.outputs.length;if(r.referenceOutput)referenceOutputs++;
 }
 for(const [code,n] of Object.entries(m.validation.codes))bump(validationCodes,safeCode(code),n);
 assert(outputs===m.counts.emittedItems&&referenceOutputs===m.counts.referenceRecords,'functionalRehearsalLedgerMismatch');
 assert(rows===m.counts.selected+m.counts.excluded+m.counts.sourcePending+m.counts.sharedSupportPending,'functionalRehearsalDenominatorMismatch');
 assert(Object.values(auxiliaryByCategory).reduce((a,b)=>a+b,0)===m.counts.auxiliaryPending,'functionalRehearsalAuxiliaryAccountingMismatch');
 return {...publicConversionSummary(m),rows,byOrigin,byLane,diagnosticCodes,versions,validationCodes,auxiliaryByCategory,auxiliaryByRole};
}
function verifyPrivateReadback(dir,manifest){
 const read=p=>fs.readFileSync(path.join(dir,p));
 const actual=JSON.parse(read('manifest.json').toString('utf8')),{fingerprint,...body}=actual;
 assert(digest(body)===fingerprint&&fingerprint===manifest.fingerprint&&actual.complete===false&&actual.runtimeEligible===false&&actual.executable===false,'functionalRehearsalManifestMismatch');
 const expected=new Set(['manifest.json']);
 let items=0,references=0;
 for(const [files,kind] of [[actual.files,'mechanical'],[actual.referenceFiles??[],'reference']]){
  for(const f of files){
   assert(typeof f.file==='string'&&/^(?:pack-[a-f0-9]{64}\.v3|reference-[a-f0-9]{64})\.json$/.test(f.file)&&!expected.has(f.file),'functionalRehearsalFileNameInvalid');
   expected.add(f.file);const raw=read(f.file);
   assert(sha(raw)===f.sha256,'functionalRehearsalHashMismatch');
   const value=JSON.parse(raw.toString('utf8'));
   assert(value.id===f.packId&&value.metadata?.activation==='review-required'&&Array.isArray(value.items)&&value.items.length===f.items||kind==='reference'&&value.id===f.packId&&value.activation==='review-required'&&value.runtimeEligible===false&&Array.isArray(value.records)&&value.records.length===f.records,'functionalRehearsalPackMismatch');
   if(kind==='mechanical')items+=f.items;else references+=f.records;
  }
 }
 assert(fs.readdirSync(dir).length===expected.size&&fs.readdirSync(dir).every(f=>expected.has(f))&&items===actual.counts.exportedItems&&references===actual.counts.referenceRecords,'functionalRehearsalReadbackMismatch');
 return {files:expected.size,items,references,hashesVerified:true};
}
function main(args){
 assert(args.length===2,'functionalRehearsalArgumentsInvalid');
 const root=path.resolve(__dirname,'../..'),temp=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'dnd-functional-rehearsal-'));
 let phase='openSnapshots',phaseStart=process.hrtime.bigint(),phaseCpu=process.cpuUsage();
 const totalStart=phaseStart,totalCpu=phaseCpu;
 function timing(next){
  const now=process.hrtime.bigint(),cpu=process.cpuUsage(),usage=process.resourceUsage();
  console.log(JSON.stringify({metric:'functionalPhaseTiming',phase,next,elapsedMs:Number((now-phaseStart)/1000000n),cpuMs:Math.round((cpu.user-phaseCpu.user+cpu.system-phaseCpu.system)/1000),maxRssKiB:usage.maxRSS,heapUsedMiB:Math.round(process.memoryUsage().heapUsed/1048576),heapTotalMiB:Math.round(process.memoryUsage().heapTotal/1048576)}));
  phaseStart=now;phaseCpu=cpu;
 }
 const observe=(name,value)=>{
  timing(name);phase=name;
  if(name==='mechanicalRuns')console.log(JSON.stringify({phase,aggregate:summarizeRuns(value)}));
  else console.log(JSON.stringify({phase}));
 };
 try{
  const [mainDir,brewDir]=args,main=openSnapshot(mainDir,lock.main.commit,{batchJson:true}),brew=openSnapshot(brewDir,lock.homebrew.commit,{batchJson:true});
  verifyPinnedInputs(main,brew);
  const application=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
  observe('historicalBaseline');
  const baseline=buildBaseline(main,brew,{asOf:lock.asOf,runtime:readRuntimeProfile(path.join(root,'assets/catalog-v4.8.0/runtime-bundle-v4.8.0.json')),validate:loadStagingValidator(root)});
  observe('corpusDraft');
  const draft=buildPinnedFunctionalCorpus(main,brew,baseline,application);
  // Full owner-approved target; disposable review approvals remain limited to
  // the existing regression sources. Other sources are selected, not approved.
  const codes=['9F','FFItemsGalore','cmi','ERTW','Alex152Spells','ArcaneArcherSpells','GiddySpellCopy','Hunter','WayOfTheDragon','Mothfolk','GiddyBackground','GiddyCondition','AnC','GiddyCreature','ConfluxsZombies'];
  const owner=prepareOwnerScope(draft),selection=owner.selection;
  const controlIds=new Set(codes.map(code=>JSON.stringify(['homebrew',code])));
  const {prepareReview,applyReview}=require('./functional-homebrew-review-workflow');
  const inventory=require('./inventory').buildInventory(main,brew,lock.asOf);
  const {worksheet,decisionsTemplate}=prepareReview(brew,inventory,draft,selection);
  const reviewQueue=require('./functional-homebrew-review-queue').buildHomebrewReviewQueue(draft,worksheet);
  const controls=worksheet.candidates.filter(c=>controlIds.has(c.selectionId)),controlReviewIds=new Set(controls.map(c=>c.sourceId));
  assert(controls.length===codes.length&&controls.every(c=>c.status==='reviewRequired'&&c.editionCandidate==='2014'),'functionalRehearsalBrewFixtureMismatch');
  assert(worksheet.counts.selected===owner.scope.sources.filter(s=>s.origin==='homebrew'&&s.source!==null).length,'functionalRehearsalOwnerScopeMismatch');
  const {prepareRehearsalBatch,prepareMainDependencyBatch,prepareMultiSourceBatch,prepareDependencyClosureBatch,preparePartialIndexBatch,prepareClassScaleBatch,prepareCreatureScaleBatch,prepareItemScaleBatch,prepareFeatureSpellScaleBatch}=require('./functional-homebrew-rehearsal-batch');
  const batch=prepareRehearsalBatch(draft,worksheet,controlIds);
  const dependentBatch=prepareMainDependencyBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId)]));
  // Exercise the recovered physical declarations in a bounded disposable
  // reference-only cohort. Unindexed roots remain outside legacy resolver.
  const recovered=worksheet.candidates.filter(c=>c.identityBasis==='unindexedPhysicalDeclaration'),physicalBatch=[];
  const physicalRows=new Map(draft.sources.map(s=>[s.id,s.observations.otherRootRows]));
  let physicalBudget=0;
  for(const c of recovered){
   // Keep the original disposable cohort; new multi-declaration physical
   // candidates need complete group decisions before rehearsal conversion.
   if(c.fileDeclarationCount!==1)continue;
   const n=physicalRows.get(c.selectionId);
   if(!['2014','2024'].includes(c.editionCandidate)||!Number.isSafeInteger(n)||n<=0||physicalBatch.length>=4||physicalBudget+n>200)continue;
   physicalBudget+=n;physicalBatch.push(c);
  }
  const multiBatch=prepareMultiSourceBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId)]));
  const closureBatch=prepareDependencyClosureBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId)]));
  const partialBatch=preparePartialIndexBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId)]));
  const classScaleBatch=prepareClassScaleBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId)]));
  const creatureScaleBatch=prepareCreatureScaleBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId)]));
  const itemScaleBatch=prepareItemScaleBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId),...creatureScaleBatch.selected.map(c=>c.selectionId)]));
  const featureSpellScaleBatch=prepareFeatureSpellScaleBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId),...creatureScaleBatch.selected.map(c=>c.selectionId),...itemScaleBatch.selected.map(c=>c.selectionId)]));
  const classExpansionBatch=prepareClassScaleBatch(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId),...creatureScaleBatch.selected.map(c=>c.selectionId),...itemScaleBatch.selected.map(c=>c.selectionId),...featureSpellScaleBatch.selected.map(c=>c.selectionId)]),{maxSourcesPerEra:16,maxRootRowsPerEra:1500});
  const dependencyProposal=require('./functional-homebrew-dependency-proposal').prepareDependencyReviewProposal(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId),...creatureScaleBatch.selected.map(c=>c.selectionId),...itemScaleBatch.selected.map(c=>c.selectionId),...featureSpellScaleBatch.selected.map(c=>c.selectionId),...classExpansionBatch.selected.map(c=>c.selectionId)]));
  const multiSourceProposal=require('./functional-homebrew-multisource-proposal').prepareMultiSourceReviewProposal(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId),...creatureScaleBatch.selected.map(c=>c.selectionId),...itemScaleBatch.selected.map(c=>c.selectionId),...featureSpellScaleBatch.selected.map(c=>c.selectionId),...classExpansionBatch.selected.map(c=>c.selectionId),...dependencyProposal.selected.map(c=>c.selectionId)]));
  const standaloneWaves=require('./functional-homebrew-standalone-waves').prepareStandaloneReviewWaves(draft,worksheet,new Set([...controlIds,...batch.selected.map(c=>c.selectionId),...dependentBatch.selected.map(c=>c.selectionId),...physicalBatch.map(c=>c.selectionId),...multiBatch.selected.map(c=>c.selectionId),...closureBatch.selected.map(c=>c.selectionId),...partialBatch.selected.map(c=>c.selectionId),...classScaleBatch.selected.map(c=>c.selectionId),...creatureScaleBatch.selected.map(c=>c.selectionId),...itemScaleBatch.selected.map(c=>c.selectionId),...featureSpellScaleBatch.selected.map(c=>c.selectionId),...classExpansionBatch.selected.map(c=>c.selectionId),...dependencyProposal.selected.map(c=>c.selectionId),...multiSourceProposal.selected.map(c=>c.selectionId)]));
  const waveOrdinal=process.env.DND_STANDALONE_WAVE_2014||'1,2,3,4,5,6,7,8,9';
  assert(/^[1-9][0-9]*(?:,[1-9][0-9]*)*$/.test(waveOrdinal),'functionalStandaloneWaveOrdinalInvalid');
  require('./functional-standalone-audit-partitions').validateStandaloneAuditPartition(standaloneWaves,process.env.DND_STANDALONE_PARTITION,waveOrdinal);
  if(process.env.DND_STANDALONE_PARTITION)assert(process.env.DND_INCREMENTAL_REHEARSAL!=='1'&&process.env.DND_PENDING_ARCHIVE_REHEARSAL!=='1'&&process.env.DND_REVIEW_REPRODUCTION!=='1','functionalStandaloneAuditPartitionModeMismatch');
  const standaloneSelection=require('./functional-homebrew-standalone-waves').selectStandaloneRehearsalWaves(standaloneWaves,{'2014':waveOrdinal.split(',').map(Number)});
  const isolatedPhysical=worksheet.candidates.filter(c=>c.identityBasis==='isolatedPhysicalDeclaration');
  const eras=new Map([...isolatedPhysical.map(c=>[c.sourceId,c.editionCandidate]),...controls.map(c=>[c.sourceId,'2014']),...batch.selected.map(c=>[c.sourceId,c.rulesEra]),...dependentBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...physicalBatch.map(c=>[c.sourceId,c.editionCandidate]),...multiBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...closureBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...partialBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...classScaleBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...creatureScaleBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...itemScaleBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...featureSpellScaleBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...classExpansionBatch.selected.map(c=>[c.sourceId,c.rulesEra]),...dependencyProposal.selected.map(c=>[c.sourceId,c.editionCandidate]),...multiSourceProposal.selected.map(c=>[c.sourceId,c.editionCandidate]),...standaloneSelection.selected.map(c=>[c.sourceId,c.editionCandidate])]);
  assert(eras.size===isolatedPhysical.length+codes.length+batch.selected.length+dependentBatch.selected.length+physicalBatch.length+multiBatch.selected.length+closureBatch.selected.length+partialBatch.selected.length+classScaleBatch.selected.length+creatureScaleBatch.selected.length+itemScaleBatch.selected.length+featureSpellScaleBatch.selected.length+classExpansionBatch.selected.length+dependencyProposal.selected.length+multiSourceProposal.selected.length+standaloneSelection.selected.length&&batch.selected.length>0,'functionalRehearsalBrewBatchMismatch');
  const decisions={...decisionsTemplate,decisions:decisionsTemplate.decisions.filter(d=>eras.has(d.sourceId)).map(d=>({...d,approved:true,reviewer:'disposable-ci-fixture',evidence:'synthetic review gate test only; declared edition candidate',classification:'homebrew',rulesEra:eras.get(d.sourceId)}))};
  // Exercise actual wave decision composition against pinned inputs. Keep
  // all existing synthetic choices unchanged and run only one conversion.
  const waveSources=new Set(standaloneSelection.selected.map(c=>c.sourceId)),decisionById=new Map(decisions.decisions.map(d=>[d.sourceId,d]));
  const waveBatches=standaloneWaves.waves.filter(w=>standaloneSelection.summary.byEra[w.editionCandidate].ordinals.includes(w.ordinal)).map(w=>({editionCandidate:w.editionCandidate,ordinal:w.ordinal,waveFingerprint:w.fingerprint,decisions:{...w.decisionsTemplate,decisions:w.decisionsTemplate.decisions.map(d=>decisionById.get(d.sourceId))}}));
  assert(waveBatches.length>0,'functionalRehearsalWaveCompositionMissing');
  const composed=require('./functional-homebrew-review-decisions').composeStandaloneWaveDecisions(draft,worksheet,standaloneWaves,{schemaVersion:'dnd-upstream-standalone-wave-decisions.v1',proposalFingerprint:standaloneWaves.fingerprint,batches:waveBatches},decisions.decisions.filter(d=>!waveSources.has(d.sourceId)));
  const cmpDecision=(a,b)=>a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0;
  assert(digest([...decisions.decisions].sort(cmpDecision))===digest(composed.decisionsDoc.decisions),'functionalRehearsalWaveCompositionMismatch');
  const {prepareGroupedReviewPackages,composeGroupedReviewDecisions}=require('./functional-homebrew-grouped-review');
  const groupedReview=prepareGroupedReviewPackages(draft,worksheet);
  // Only exercise complete file groups already covered by the disposable
  // controls, never enlarge the converted cohort to satisfy this check.
  const groupBatches=groupedReview.groups.filter(g=>g.members.every(m=>decisionById.has(m.sourceId)&&!waveSources.has(m.sourceId)&&eras.get(m.sourceId)===g.editionCandidate)).map(g=>({groupId:g.groupId,packageFingerprint:g.fingerprint,decisions:{...g.decisionsTemplate,decisions:g.decisionsTemplate.decisions.map(d=>decisionById.get(d.sourceId))}}));
  assert(groupBatches.length>0,'functionalRehearsalGroupCompositionMissing');
  const groupSources=new Set(groupBatches.flatMap(b=>b.decisions.decisions.map(d=>d.sourceId)));
  const groupComposed=composeGroupedReviewDecisions(draft,worksheet,groupedReview,{schemaVersion:'dnd-upstream-grouped-review-decisions.v1',proposalFingerprint:groupedReview.fingerprint,batches:groupBatches},composed.decisionsDoc.decisions.filter(d=>!groupSources.has(d.sourceId)));
  assert(digest(groupComposed.decisionsDoc.decisions)===digest(composed.decisionsDoc.decisions),'functionalRehearsalGroupCompositionMismatch');
  const privateComposition={standalone:composed.summary,grouped:groupComposed.summary,packages:groupedReview.summary,identicalDecisions:true,syntheticOnly:true,runtimeEligible:false};
  const approved=applyReview(brew,inventory,draft,selection,worksheet,groupComposed.decisionsDoc);
  assert(approved.reviewSummary.approved===eras.size,'functionalRehearsalBrewFixtureMismatch');
  observe('sourceExecutionPackages');
  const executionPackages=require('./functional-homebrew-execution-packages').prepareExecutionPackages(draft,worksheet,approved.selection.homebrewReviewDecisions);
  assert(executionPackages.summary.priorApproved===approved.reviewSummary.approved&&executionPackages.summary.reviewSources===approved.reviewSummary.awaitingReview&&executionPackages.summary.identityPending===approved.reviewSummary.identityPending,'functionalRehearsalExecutionPackageMismatch');
  observe('sourceExecutionSeries');
  // Exercise the actual private series/replay path on a bounded package
  // with known edition. Its synthetic decisions are NEVER used by conversion.
  // Declining the first round leaves the proposal unchanged; reconsidering
  // it in the second round changes only the isolated selection.
  {
   const {applyExecutionPackageSeries,verifyExecutionPackageSeries}=require('./functional-homebrew-review-workflow');
   const eligible=executionPackages.packages.filter(p=>!p.oversized&&['2014','2024'].includes(p.editionCandidate)&&p.members.length>0);
   eligible.sort((a,b)=>a.members.length-b.members.length||a.rootRows-b.rootRows||(a.packageId<b.packageId?-1:a.packageId>b.packageId?1:0));
   const p=eligible[0];
   assert(p&&p.members.length<=64&&p.rootRows<=5000,'functionalRehearsalExecutionSeriesFixtureMissing');
   const originalSelection=approved.selection,originalFingerprint=digest(originalSelection),prior=originalSelection.homebrewReviewDecisions.length;
   const round=accepted=>({schemaVersion:'dnd-upstream-source-execution-decisions.v1',proposalFingerprint:executionPackages.fingerprint,batches:[{
    packageId:p.packageId,packageFingerprint:p.fingerprint,decisions:{...p.decisionsTemplate,decisions:p.decisionsTemplate.decisions.map(d=>({...d,approved:accepted,reviewer:'disposable-ci-fixture',evidence:accepted?'synthetic series reconsideration only':'synthetic series decline only',classification:accepted?'homebrew':null,rulesEra:accepted?p.editionCandidate:null}))}
   }]});
   const series={schemaVersion:'dnd-upstream-source-execution-series.v1',worksheetFingerprint:worksheet.fingerprint,rounds:[round(false),round(true)]};
   const isolated=applyExecutionPackageSeries(brew,inventory,draft,originalSelection,worksheet,series);
   const n=p.members.length,s=isolated.executionSeriesSummary,receipt=isolated.executionReceipt;
   assert(s.rounds===2&&s.reviewed===2*n&&s.approved===n&&s.declined===n&&s.distinctReviewed===n&&s.latestDeclined===0&&s.priorApproved===prior&&s.totalApproved===prior+n&&s.awaitingReview===executionPackages.summary.reviewSources-n&&s.identityPending===executionPackages.summary.identityPending&&s.complete===false&&s.runtimeEligible===false&&s.executable===false,'functionalRehearsalExecutionSeriesMismatch');
   assert(receipt.rounds[0].summary.approved===0&&receipt.rounds[0].summary.declined===n&&receipt.rounds[0].priorFingerprint===receipt.rounds[0].resultFingerprint&&receipt.rounds[0].resultFingerprint===receipt.rounds[1].priorFingerprint&&receipt.rounds[1].resultFingerprint===receipt.bindings.finalPrior&&receipt.bindings.initialPrior!==receipt.bindings.finalPrior,'functionalRehearsalExecutionSeriesMismatch');
   const reviewed=verifyExecutionPackageSeries(brew,inventory,draft,originalSelection,worksheet,isolated,receipt.fingerprint);
   assert(reviewed.integrity==='replayedExactResult'&&reviewed.reviewerAuthentication==='notEstablished'&&reviewed.approval===false&&reviewed.complete===false&&reviewed.runtimeEligible===false&&reviewed.executable===false&&digest(reviewed.summary)===digest(s)&&reviewed.bindings.initialSelection===originalFingerprint&&reviewed.bindings.finalSelection===digest(isolated.selection),'functionalRehearsalExecutionSeriesMismatch');
   assert(digest(originalSelection)===originalFingerprint&&originalSelection.homebrewReviewDecisions.length===prior&&approved.reviewSummary.approved===prior,'functionalRehearsalExecutionSeriesIsolationMismatch');
   const forged={...isolated,executionSeriesSummary:{...s,approved:s.approved+1}};
   let rejected=false;
   try{verifyExecutionPackageSeries(brew,inventory,draft,originalSelection,worksheet,forged,receipt.fingerprint);}
   catch(e){if(e.message!=='functionalExecutionReceiptReplayMismatch')throw e;rejected=true;}
   assert(rejected,'functionalRehearsalExecutionSeriesForgeryAccepted');
   // Fixed aggregate vocabulary only. The private receipt and selection
   // are discarded here, without writing source decisions to disk.
   privateComposition.executionSeries={rounds:s.rounds,reviewed:s.reviewed,approved:s.approved,declined:s.declined,distinctReviewed:s.distinctReviewed,rootRows:p.rootRows,receiptReplayed:true,forgedSummaryRejected:true,selectionUnchanged:true,syntheticOnly:true,runtimeEligible:false};
  }
  selection.homebrewReviewDecisions=approved.selection.homebrewReviewDecisions;
  const draftPath=path.join(temp,'draft.json'),selectionPath=path.join(temp,'selection.json'),out=path.join(temp,'review');
  fs.writeFileSync(draftPath,JSON.stringify(draft),{flag:'wx',mode:0o600});
  fs.writeFileSync(selectionPath,JSON.stringify(selection),{flag:'wx',mode:0o600});
  // A dedicated incremental milestone replaces, rather than duplicates,
  // the normal corpus readback/reproduction/auxiliary rehearsal.
  if(process.env.DND_INCREMENTAL_REHEARSAL==='1'){
   const incremental=require('./functional-incremental-rehearsal').rehearseIncremental({main,brew,inventory,draft,selection,closureBatch,mainDir,brewDir,draftPath,selectionPath,temp,observe});
   console.log(JSON.stringify({phase:'completed',scope:'disposableMainAndBrewIncrementalReviewOnly',ownerScope:{target:owner.ownerScope.target,sourceCounts:owner.scope.counts,brewReview:approved.reviewSummary,privateComposition,dependencyClosureBatch:closureBatch.summary,partialIndexBatch:partialBatch.summary,classScaleBatch:classScaleBatch.summary,creatureScaleBatch:creatureScaleBatch.summary,itemScaleBatch:itemScaleBatch.summary,featureSpellScaleBatch:featureSpellScaleBatch.summary,classExpansionBatch:classExpansionBatch.summary,reviewQueue:reviewQueue.summary,dependencyProposal:dependencyProposal.summary,multiSourceProposal:multiSourceProposal.summary,standaloneWaves:standaloneWaves.summary,standaloneSelection:standaloneSelection.summary},summary:summarizeLedger(incremental.manifest),incremental:incremental.summary,complete:false,runtimeEligible:false}));
   return;
  }
  observe('cli');
  const manifest=run([mainDir,brewDir,draftPath,selectionPath,out],{observe,print:()=>{}});
  observe('readback');
  const plan=require('./functional-input-plan').buildFunctionalInputPlan(main,brew,inventory,draft,selection);
  assert(plan.rows.every(r=>JSON.parse(r.sourceId)[1]===null?r.disposition!=='excluded':r.disposition==='included'),'functionalRehearsalOwnerScopeMismatch');
  // Separate readback subphases without changing the existing top-level
  // readback timer, result schema, fingerprints or verification path.
  let readbackPhase,readbackStart,readbackCpu;
  function observeReadbackPhase(next){
   const now=process.hrtime.bigint(),cpu=process.cpuUsage(),usage=process.resourceUsage();
   if(readbackPhase!==undefined)console.log(JSON.stringify({metric:'functionalReadbackPhaseTiming',phase:readbackPhase,next,elapsedMs:Number((now-readbackStart)/1000000n),cpuMs:Math.round((cpu.user-readbackCpu.user+cpu.system-readbackCpu.system)/1000),maxRssKiB:usage.maxRSS,heapUsedMiB:Math.round(process.memoryUsage().heapUsed/1048576)}));
   readbackPhase=next;readbackStart=now;readbackCpu=cpu;
  }
  let dependencyPhase,dependencyStart,dependencyCpu;
  function observeDependencyPhase(next){
   const now=process.hrtime.bigint(),cpu=process.cpuUsage();
   if(dependencyPhase!==undefined)console.log(JSON.stringify({metric:'functionalDependencyPhaseTiming',phase:dependencyPhase,next,elapsedMs:Number((now-dependencyStart)/1000000n),cpuMs:Math.round((cpu.user-dependencyCpu.user+cpu.system-dependencyCpu.system)/1000),maxRssKiB:process.resourceUsage().maxRSS}));
   dependencyPhase=next;dependencyStart=now;dependencyCpu=cpu;
  }
  const verified=require('./functional-review-readback').verifyReviewDirectory(out,plan,{expectedFingerprint:manifest.fingerprint,snapshots:{main,homebrew:brew},includeVariantOutputs:true,sharedReadOnlyMechanicalReports:true,observePhase:observeReadbackPhase,observeDependencyPhase}),readback=verified.summary,summary=summarizeLedger(manifest);
  const editionSession=require('./functional-edition-review').createEditionReviewSession(verified.dependencies);
  const editionTemplate=editionSession.prepared.decisionsTemplate;
  const editionEmpty=editionSession.apply(editionTemplate);
  const eligibleEdition=new Map(editionSession.prepared.worksheet.records.map(r=>[r.id,r]));
  const editionSynthetic=editionSession.apply({...editionTemplate,decisions:editionTemplate.decisions.map(d=>{
   const r=eligibleEdition.get(d.id),allowed=r.allowedDispositions.includes('allowBoundedRelationContext');
   return {...d,disposition:allowed?'allowBoundedRelationContext':'keepPending',contextEra:allowed?r.contextEra:null,reviewer:'disposable-ci-fixture',reason:'verify bounded review without activation',ruleReference:'synthetic fixture only'};
  })});
  assert(editionEmpty.summary.allowedContext===0&&editionSynthetic.summary.allowedContext===editionSession.prepared.worksheet.summary.eligibleContext&&editionSynthetic.summary.semanticPending===editionSession.prepared.worksheet.summary.reviewRequired&&editionSynthetic.grantAuthorized===false,'functionalRehearsalEditionReviewMismatch');
  // Exercise every available direct relationship using synthetic level-20
  // instances; unknown edition/conditional contexts are retained as pending.
  const directSession=require('./functional-direct-link-context').createDirectLinkContextSession(verified.dependencies);
  const {edgeId}=require('./functional-edition-review'),directContextRehearsal=[];
  const directEdges=verified.dependencies.edges.filter(e=>['progressionFeature','spellClass','spellClassVariant'].includes(e.relation));
  const directDeclarationShapes={},directOptionShapes={},conditionalSpellSources=new Map(),conditionalSourceRehearsal=[];
  for(const e of directEdges){
   const w=e.directContextWitness;
   if(e.relation==='progressionFeature'){
    bump(directDeclarationShapes,w?.declaration??'unclassified');
    if(w?.declaration==='conditional')bump(directOptionShapes,w.optionShape??'unclassified');
   }
   if(w?.condition?.kind==='publicationDefined'){
    const sources=conditionalSpellSources.get(w.classId)??new Set();
    for(const source of w.condition.sources)sources.add(source);
    conditionalSpellSources.set(w.classId,sources);
   }
  }
  for(const rulesEra of ['2014','2024']){
   const instances=new Map(),links=[];
   for(const e of directEdges){
    if((['2014','2024'].includes(e.fromEra)?e.fromEra:'2014')!==rulesEra)continue;
    const w=e.directContextWitness,classId=w?.classId??'unresolved-fixture-class',subclassId=w?.recipientKind==='subclass'?e.fromId:null;
    const instanceId=JSON.stringify([classId,subclassId,rulesEra]);
    instances.set(instanceId,{instanceId,classId,subclassId,rulesEra,level:20});
    links.push({edgeId:edgeId(e),edgeFingerprint:digest(e),instanceId});
   }
   const result=directSession.evaluate({schemaVersion:'dnd-upstream-direct-link-context-request.v1',reportFingerprint:verified.dependencies.fingerprint,rulesEra,classInventoryComplete:true,classInstances:[...instances.values()],links});
   assert(result.summary.requested===links.length&&result.summary.contextSatisfied+result.summary.contextNotSatisfied+result.summary.contextPending===links.length&&result.grantAuthorized===false&&result.spellAccessAuthorized===false&&result.writeAuthorized===false,'functionalRehearsalDirectContextMismatch');
   directContextRehearsal.push({rulesEra,...result.summary,syntheticOnly:true});
   const conditional=directSession.evaluate({schemaVersion:'dnd-upstream-direct-link-context-request.v1',reportFingerprint:verified.dependencies.fingerprint,rulesEra,classInventoryComplete:true,classInstances:[...instances.values()].map(i=>({...i,classVariantListEnabled:true,classListSourcePolicyConfirmed:true,enabledClassListSources:[...(conditionalSpellSources.get(i.classId)??[])].sort()})),links});
   assert(conditional.summary.requested===links.length&&conditional.summary.contextSatisfied+conditional.summary.contextNotSatisfied+conditional.summary.contextPending===links.length&&conditional.summary.contextSatisfied>=result.summary.contextSatisfied&&conditional.grantAuthorized===false&&conditional.spellAccessAuthorized===false&&conditional.writeAuthorized===false,'functionalRehearsalConditionalContextMismatch');
   conditionalSourceRehearsal.push({rulesEra,...conditional.summary,syntheticOnly:true});
  }
  assert(directContextRehearsal.reduce((n,r)=>n+r.requested,0)===directEdges.length,'functionalRehearsalDirectContextCoverageMismatch');
  const alternativeSpellContextRehearsal=require('./functional-alternative-spell-rehearsal').rehearseAlternativeSpellContext(verified.dependencies);
  const selectorContextRehearsal=require('./functional-spell-selector-rehearsal').rehearseSelectorContexts(verified.dependencies,verified.rawDependencies);
  const alternativePolicySession=require('./functional-alternative-spell-policy').createAlternativeSpellPolicySession(verified.dependencies,verified.rawDependencies);
  const alternativePolicyTemplate=alternativePolicySession.prepared.decisionsTemplate,alternativePolicyRows=alternativePolicySession.prepared.worksheet.records;
  const alternativePolicyEmpty=alternativePolicySession.apply(alternativePolicyTemplate);
  const groups=new Map();
  for(const row of alternativePolicyRows){const list=groups.get(row.decisionGroup)??[];list.push(row);groups.set(row.decisionGroup,list);}
  const rounds=Math.max(0,...[...groups.values()].map(list=>list.length));
  const alternativePolicyContextSession=require('./functional-alternative-spell-context').createAlternativeSpellContextSession(verified.dependencies,verified.rawDependencies);
  const alternativePolicyForward=new Map(verified.dependencies.alternativeSpellForward.records.map(r=>[digest(r),r]));
  const alternativeSpellPolicyRehearsal={...alternativePolicySession.prepared.worksheet.summary,decisionGroups:groups.size,rounds,disposition:{allowed:0},contexts:[],syntheticOnly:true};
  assert(alternativePolicyEmpty.summary.allowed===0,'functionalAlternativePolicyRehearsalMismatch');
  const templateById=new Map(alternativePolicyTemplate.decisions.map(d=>[d.id,d]));
  for(let round=0;round<rounds;round++){
   // Each round picks at most one destination per physical UID. Across rounds
   // every eligible relationship is exercised, never simultaneously approved.
   const selected=[...groups.values()].map(list=>list[round]).filter(Boolean);
   const decisions={...alternativePolicyTemplate,decisions:selected.map(row=>({...templateById.get(row.id),disposition:'allowBoundedContext',contextEra:row.contextEra,reviewer:'disposable-ci-fixture',reason:'synthetic bounded context rehearsal',ruleReference:'fixture-only'}))};
   const applied=alternativePolicySession.apply(decisions);
   assert(applied.summary.allowed===selected.length&&applied.grantAuthorized===false,'functionalAlternativePolicyRehearsalMismatch');
   alternativeSpellPolicyRehearsal.disposition.allowed+=applied.summary.allowed;
   for(const rulesEra of ['2014','2024']){
    const ownerInstances=[],links=[];
    for(const row of selected){
     if(row.contextEra!==rulesEra)continue;
     const r=alternativePolicyForward.get(row.recordFingerprint),instanceId=row.id;
     assert(r&&r.ownerId,'functionalAlternativePolicyRehearsalOwnerMissing');
     ownerInstances.push({instanceId,ownerId:r.ownerId,ownerKind:r.ownerKind,rulesEra,entitlementConfirmed:true,level:20,levelBasis:r.ownerKind==='subclass'?'class':'character',levelBasisConfirmed:true,...(r.classId?{classId:r.classId}:{}),activeBlockFingerprint:row.witness.blockBinding.blockFingerprint,blockSelectionConfirmed:true});
     links.push({recordId:row.recordId,recordFingerprint:row.recordFingerprint,instanceId,witnessPath:row.witnessPath,policyId:row.id});
    }
    const request={schemaVersion:'dnd-upstream-alternative-spell-context-request.v1',reportFingerprint:verified.dependencies.fingerprint,rulesEra,ownerInventoryComplete:true,ownerInstances,links};
    const pending=alternativePolicyContextSession.evaluate(request),result=alternativePolicyContextSession.evaluate({...request,policyDecisions:decisions});
    assert(pending.summary.contextSatisfied===0&&result.summary.requested===links.length&&result.summary.contextNotSatisfied===0&&result.grantAuthorized===false&&result.spellAccessAuthorized===false&&result.castAuthorized===false&&result.writeAuthorized===false,'functionalAlternativePolicyRehearsalContextMismatch');
    const levelReviewModule=require('./functional-spell-level-review'),policyRowsById=new Map(selected.map(row=>[row.id,row])),instancesById=new Map(ownerInstances.map(i=>[i.instanceId,i]));
    const pendingSpecial=new Set(result.results.filter(r=>r.reason==='levelExpressionPending').map(r=>r.instanceId)),reviewedLinks=[],reviewedInstances=[];
    for(const q of links){
     if(!pendingSpecial.has(q.instanceId))continue;
     const row=policyRowsById.get(q.policyId),review=levelReviewModule.syntheticLevelReview(row.witness,rulesEra),i=instancesById.get(q.instanceId);
     if(!review)continue;
     reviewedLinks.push({...q,levelReview:review});reviewedInstances.push({...i,...(review.interpretation==='spellLevelEligibility'?{spellLevelEligibility:levelReviewModule.syntheticSpellLevelEligibility(i)}:{})});
    }
    const reviewed=alternativePolicyContextSession.evaluate({...request,links:reviewedLinks,ownerInstances:reviewedInstances,policyDecisions:decisions});
    assert(reviewed.summary.requested===reviewedLinks.length&&reviewed.summary.contextNotSatisfied===0&&reviewed.grantAuthorized===false&&reviewed.castAuthorized===false,'functionalAlternativePolicyRehearsalSpecialLevelMismatch');
    alternativeSpellPolicyRehearsal.contexts.push({round:round+1,rulesEra,...result.summary,reviewedSpecialLevels:reviewed.summary,syntheticOnly:true});
   }
  }
  assert(alternativeSpellPolicyRehearsal.disposition.allowed===alternativePolicyRows.length,'functionalAlternativePolicyRehearsalCoverageMismatch');
  // A second conversion is deliberately limited to an explicit reproduction
  // run (or the full-audit milestone), not every incremental rehearsal.
  let reproduction;
  if(process.env.DND_REVIEW_REPRODUCTION==='1'){
   observe('reproduceReview');
   const second=path.join(temp,'review-second');
   const {spawnSync}=require('node:child_process');
   const child=spawnSync(process.execPath,[path.join(__dirname,'functional-convert.js'),mainDir,brewDir,draftPath,selectionPath,second],{stdio:'ignore'});
   assert(!child.error&&child.status===2,'functionalReproductionSecondConversionFailed');
   reproduction=require('./functional-review-reproduction').compareReviewDirectories(out,second,plan,{snapshots:{main,homebrew:brew}});
  }
  const standaloneWaveResult=require('./functional-homebrew-standalone-waves').summarizeStandaloneWaveResult(standaloneSelection,plan,manifest);
  observe('identityReconciliation');
  const identityReconciliation=require('./functional-identity-reconciliation').buildIdentityReconciliation(plan,manifest,{main,homebrew:brew},worksheet);
  assert(identityReconciliation.summary.pendingSources===worksheet.counts.identityPending,'functionalRehearsalIdentityReconciliationMismatch');
  const sourceIdentityEvidence=require('./functional-source-identity-evidence').buildSourceIdentityEvidence(brew,inventory,draft,selection,worksheet,plan,identityReconciliation);
  observe('identityReferenceReview');
  const identityReviewModule=require('./functional-identity-reference-review');
  const identityReview=identityReviewModule.buildIdentityReferenceReview(plan,manifest,{main,homebrew:brew},sourceIdentityEvidence);
  const identityDecisionGuide=require('./functional-identity-decision-guide').buildIdentityDecisionGuide(sourceIdentityEvidence,identityReview);
  assert(identityDecisionGuide.summary.sources===identityReview.worksheet.summary.sources&&identityDecisionGuide.summary.occurrences===identityReview.worksheet.summary.occurrences&&identityDecisionGuide.summary.witnesses<=identityDecisionGuide.summary.occurrences&&digest(identityDecisionGuide.decisionsTemplate)===digest(identityReview.decisionsTemplate)&&identityDecisionGuide.approval===false&&identityDecisionGuide.runtimeEligible===false,'functionalRehearsalIdentityGuideMismatch');
  const identityDisposition=identityReviewModule.applyIdentityReferenceReview(identityReview,{...identityReview.decisionsTemplate,decisions:identityReview.decisionsTemplate.decisions.map(d=>({...d,disposition:'retainUnresolvedEvidence',reviewer:'disposable-ci-fixture',reason:'verify retention without migration'}))});
  assert(identityDisposition.summary.identityPending===sourceIdentityEvidence.summary.pendingSources&&identityDisposition.summary.retainedUnresolved===sourceIdentityEvidence.summary.pendingSources&&identityDisposition.summary.rowsScanned===plan.rows.length&&identityDisposition.absenceEstablished===false&&identityDisposition.runtimeEligible===false,'functionalRehearsalIdentityReferenceMismatch');
  observe('pendingMaterialization');
  const archiveRequested=process.env.DND_PENDING_ARCHIVE_REHEARSAL==='1',archiveFile=path.join(temp,'pending-private.jsonl');
  const startedMaterialization=process.hrtime.bigint();
  let consultation=require('./functional-pending-consultation').createPendingConsultation(plan,manifest,{main,homebrew:brew},identityReconciliation,archiveRequested?{file:archiveFile,root}:undefined);
  const materializationMs=Number((process.hrtime.bigint()-startedMaterialization)/1000000n);
  const pendingMaterialization=consultation.materialization,pendingConsultation=consultation.summary;
  const firstPending=consultation.search({limit:1});
  assert(firstPending.total===pendingMaterialization.rows&&pendingConsultation.indexedRows===pendingMaterialization.rows,'functionalPendingConsultationCoverageMismatch');
  if(firstPending.total){
   const found=consultation.get(firstPending.results[0].coordinate);
   assert(found&&digest(found.value)===found.inputFingerprint&&found.runtimeEligible===false&&found.approval===false,'functionalPendingConsultationReadbackMismatch');
  }
  assert(pendingMaterialization.rows===verified.report.summary.unpreservedRows,'functionalPendingMaterializationCoverageMismatch');
  let persistedConsultation;
  if(archiveRequested){
   observe('pendingArchiveReadback');
   // Compare deterministic samples, while releasing the snapshot index before
   // reopening. Full per-record verification is performed by the archive.
   const offsets=[...new Set([0,Math.floor(pendingMaterialization.rows/2),pendingMaterialization.rows-1])].filter(n=>n>=0&&n<pendingMaterialization.rows);
   const samples=offsets.map(offset=>{
    const page=consultation.search({offset,limit:1});
    return {offset,pageFingerprint:digest(page),coordinate:page.results[0].coordinate,recordFingerprint:digest(consultation.get(page.results[0].coordinate))};
   });
   consultation=null;
   const started=process.hrtime.bigint(),archive=require('./functional-pending-archive').openPendingArchive(archiveFile,root,plan,manifest,identityReconciliation,pendingMaterialization);
   const readbackMs=Number((process.hrtime.bigint()-started)/1000000n);
   assert(archive.summary.indexedRows===pendingMaterialization.rows&&digest(archive.materialization)===digest(pendingMaterialization),'functionalPendingArchiveRehearsalMismatch');
   for(const sample of samples)assert(digest(archive.search({offset:sample.offset,limit:1}))===sample.pageFingerprint&&digest(archive.get(sample.coordinate))===sample.recordFingerprint,'functionalPendingArchiveRehearsalMismatch');
   persistedConsultation={indexedRows:archive.summary.indexedRows,verifiedRows:archive.summary.indexedRows,bytes:fs.statSync(archiveFile).size,materializationMs,readbackMs,samplesVerified:samples.length,maxRssKiB:process.resourceUsage().maxRSS,snapshotIndependent:true,approval:false,complete:false,runtimeEligible:false,executable:false};
   fs.unlinkSync(archiveFile);
  }else consultation=null;
  observe('auxiliaryDisposition');
  const {prepareAuxiliaryDisposition,applyAuxiliaryDisposition}=require('./functional-auxiliary-disposition');
  const {worksheet:auxiliaryWorksheet,decisionsTemplate:auxiliaryTemplate}=prepareAuxiliaryDisposition(manifest);
  const unapproved=applyAuxiliaryDisposition(manifest,auxiliaryWorksheet,auxiliaryTemplate);
  assert(unapproved.summary.undecidedRows===manifest.counts.auxiliaryPending,'functionalRehearsalAuxiliaryDecisionMismatch');
  const sample=auxiliaryWorksheet.candidates.find(g=>g.role==='externalToolEvidence');
  assert(sample,'functionalRehearsalAuxiliaryFixtureMissing');
  const synthetic={...auxiliaryTemplate,decisions:auxiliaryTemplate.decisions.map(d=>d.groupId===sample.groupId?{...d,disposition:'retainTechnicalEvidence',reviewer:'disposable-ci-fixture',reason:'synthetic evidence retention test only'}:d)};
  const auxiliary=applyAuxiliaryDisposition(manifest,auxiliaryWorksheet,synthetic);
  assert(auxiliary.summary.technicalEvidenceRows===sample.rows.length&&auxiliary.runtimeEligible===false,'functionalRehearsalAuxiliaryDecisionMismatch');
  const residual=require('./functional-residual-inventory').buildResidualInventory(manifest);
  assert(residual.summary.rows===(summary.auxiliaryByCategory.unclassifiedCollection||0),'functionalRehearsalResidualMismatch');
  const scopeQueue=require('./functional-scope-review-queue').buildScopeReviewQueue(plan,manifest);
  const attribution=require('./functional-attribution-worksheet').buildAttributionWorksheet(plan,manifest);
  assert(attribution.summary.rows===(scopeQueue.summary.byAction.identifySource||0)+(scopeQueue.summary.byAction.supportAttribution||0),'functionalRehearsalAttributionMismatch');
  const neutralSupport=require('./functional-neutral-support-evidence').buildNeutralSupportEvidence(plan,manifest,{main,homebrew:brew},attribution);
  assert(neutralSupport.summary.observedPending===attribution.summary.rows,'functionalRehearsalNeutralSupportMismatch');
  const {createAttributionDispositionSession}=require('./functional-attribution-disposition');
  const attributionSession=createAttributionDispositionSession(plan,manifest,{main,homebrew:brew},neutralSupport);
  const neutralSession=attributionSession.neutral;
  const {worksheet:neutralWorksheet,decisionsTemplate:neutralTemplate}=neutralSession.prepared;
  const neutralUnapproved=neutralSession.apply(neutralTemplate);
  const technical=neutralWorksheet.candidates.find(g=>g.role==='technicalEvidence');
  assert(technical&&neutralUnapproved.summary.undecidedRows===neutralSupport.summary.preserved,'functionalRehearsalNeutralDispositionMismatch');
  const neutralSynthetic={...neutralTemplate,decisions:neutralTemplate.decisions.map(d=>d.groupId===technical.groupId?{...d,disposition:'retainTechnicalEvidence',reviewer:'disposable-ci-fixture',reason:'synthetic retention test only'}:d)};
  const neutralDisposition=neutralSession.apply(neutralSynthetic);
  // Exercise bulk review on the actual pinned worksheet, with disposable
  // decisions only. Compare with the exact expansion in the old evaluator.
  const {proposal:neutralBatchProposal,decisionsTemplate:neutralBatchTemplate}=neutralSession.prepareBatches();
  const neutralReviewGuide=require('./functional-neutral-support-disposition').prepareNeutralReviewGuide(neutralSession.prepared.worksheet,neutralBatchProposal);
  assert(neutralReviewGuide.summary.decisionsRecorded===0&&neutralReviewGuide.summary.rows===neutralSupport.summary.preserved&&neutralBatchTemplate.decisions.every(d=>d.disposition===null),'functionalRehearsalNeutralGuideMismatch');
  const neutralBatchEmpty=neutralSession.applyBatches(neutralBatchProposal,neutralBatchTemplate);
  assert(digest(neutralBatchEmpty)===digest(neutralUnapproved),'functionalRehearsalNeutralBatchEmptyMismatch');
  const batchChoices=neutralBatchProposal.batches.map(b=>({batchId:b.batchId,batchFingerprint:b.fingerprint,disposition:b.role==='technicalEvidence'?'retainTechnicalEvidence':b.role==='dependencySupport'?'requireDependencySupport':b.role==='mechanicalSupport'?'requireMechanicalSupport':'requireConsultation',reviewer:'disposable-ci-fixture',reason:'synthetic category review only'}));
  const neutralBatchResult=neutralSession.applyBatches(neutralBatchProposal,{...neutralBatchTemplate,decisions:batchChoices});
  const individualChoices=batchChoices.flatMap(d=>neutralBatchProposal.batches.find(b=>b.batchId===d.batchId).members.map(m=>({groupId:m.groupId,rowFingerprint:m.rowFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason})));
  assert(digest(neutralBatchResult)===digest(neutralSession.apply({...neutralTemplate,decisions:individualChoices}))&&neutralBatchResult.summary.undecidedRows===0&&neutralBatchResult.runtimeEligible===false,'functionalRehearsalNeutralBatchParityMismatch');
  const neutralBatchEvidence={...neutralBatchProposal.summary,identicalDecisions:true,syntheticOnly:true,disposition:neutralBatchResult.summary,runtimeEligible:false};
  assert(neutralDisposition.summary.technicalEvidenceRows===technical.rows.length&&neutralDisposition.runtimeEligible===false,'functionalRehearsalNeutralDispositionMismatch');
  observe('unattributedEvidence');
  const {evidence:unattributedEvidence,residualReview}=attributionSession.residual.prepared;
  assert(unattributedEvidence.summary.rows===attribution.summary.rows&&(unattributedEvidence.summary.byClassification.classifiedNeutralSupport||0)===neutralSupport.summary.preserved,'functionalRehearsalUnattributedCoverageMismatch');
  assert(residualReview.summary.residual===neutralSupport.summary.remainingUnclassifiedForNeutralSupport&&residualReview.summary.classified===neutralSupport.summary.preserved&&residualReview.records.every(r=>r.decision===null&&r.runtimeEligible===false&&r.executable===false),'functionalRehearsalResidualReviewMismatch');
  const {prepareResidualDecisions}=require('./functional-residual-disposition');
  const residualTemplate=prepareResidualDecisions(residualReview);
  const residualSynthetic={...residualTemplate,decisions:residualTemplate.decisions.map(d=>({...d,action:'inspectStructure',reviewer:'disposable-ci-fixture',reason:'synthetic review action only'}))};
  const residualDisposition=attributionSession.residual.apply(residualSynthetic);
  assert(residualDisposition.summary.blockedRows===residualReview.summary.residual&&residualDisposition.summary.decisionsRecorded===residualReview.summary.residual&&residualDisposition.approval===false&&residualDisposition.runtimeEligible===false,'functionalRehearsalResidualDispositionMismatch');
  const attributionUnapproved=attributionSession.apply(),attributionSynthetic=attributionSession.apply({...neutralBatchTemplate,decisions:batchChoices},residualSynthetic);
  assert(attributionUnapproved.summary.neutralDecisionsRecorded===0&&attributionUnapproved.summary.residualDecisionsRecorded===0&&attributionUnapproved.summary.pendingAttributionWork===attribution.summary.rows+attribution.summary.namedPending&&attributionSynthetic.bindings.neutralDisposition===neutralBatchResult.fingerprint&&attributionSynthetic.bindings.residualDisposition===residualDisposition.fingerprint&&attributionSynthetic.summary.residualBlocked===residualReview.summary.residual&&attributionSynthetic.gate.reviewActionsRecorded&&attributionSynthetic.runtimeEligible===false,'functionalRehearsalAttributionDispositionMismatch');
  observe('scopeDecisionMatrix');
  const matrixSession=require('./functional-scope-decision-matrix').createScopeDecisionMatrix(plan,manifest,identityReview,attributionSession);
  const matrixTemplate=matrixSession.prepared.decisionsTemplate;
  const matrixEmpty=matrixSession.apply(matrixTemplate);
  const matrixSynthetic=matrixSession.apply({...matrixTemplate,identity:{...identityReview.decisionsTemplate,decisions:identityReview.decisionsTemplate.decisions.map(d=>({...d,disposition:'retainUnresolvedEvidence',reviewer:'disposable-ci-fixture',reason:'verify retention without migration'}))},neutral:{...neutralBatchTemplate,decisions:batchChoices},residual:residualSynthetic});
  assert(matrixEmpty.summary.identityRetained===0&&matrixEmpty.summary.attributionPendingRows===attributionUnapproved.summary.pendingAttributionWork&&matrixSynthetic.bindings.identityDisposition===identityDisposition.fingerprint&&matrixSynthetic.bindings.attributionDisposition===attributionSynthetic.fingerprint&&matrixSynthetic.transition.gate19A==='blocked'&&matrixSynthetic.selectionChangeAuthorized===false,'functionalRehearsalScopeMatrixMismatch');
  // prepareSpecialistInputs internally executes the same validated work-queue
  // path. Reuse its report and queue; retain the independent disposition and
  // matrix comparisons, and verify each queue's full sealed body.
  const specialistUnapproved=attributionSession.prepareSpecialistInputs(),specialistSynthetic=attributionSession.prepareSpecialistInputs({...neutralBatchTemplate,decisions:batchChoices},residualSynthetic);
  const workUnapproved=specialistUnapproved,workSynthetic=specialistSynthetic;
  for(const result of [workUnapproved,workSynthetic]){
   const {fingerprint,...body}=result.queue;
   assert(digest(body)===fingerprint&&result.queue.bindings.attributionDisposition===result.report.fingerprint&&result.specialistInputs.bindings.workQueue===fingerprint,'functionalRehearsalAttributionWorkQueueMismatch');
  }
  assert(workUnapproved.report.fingerprint===attributionUnapproved.fingerprint&&workSynthetic.report.fingerprint===attributionSynthetic.fingerprint&&workSynthetic.queue.summary.pending===attributionSynthetic.summary.pendingAttributionWork&&workSynthetic.queue.summary.retainedTechnical===attributionSynthetic.summary.technicalEvidenceRetained&&workUnapproved.queue.summary.pending===attributionUnapproved.summary.pendingAttributionWork,'functionalRehearsalAttributionWorkQueueMismatch');
  assert(specialistUnapproved.specialistInputs.summary.rows===0&&specialistSynthetic.specialistInputs.summary.rows===attributionSynthetic.summary.requiredSpecialistWork&&specialistSynthetic.specialistInputs.bindings.workQueue===workSynthetic.queue.fingerprint&&specialistSynthetic.specialistInputs.summary.checksEstablished===0&&specialistSynthetic.specialistInputs.runtimeEligible===false,'functionalRehearsalSpecialistInputsMismatch');
  const mainFileIndexEvidence=require('./functional-main-file-index-evidence').buildMainFileIndexEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs);
  assert(mainFileIndexEvidence.summary.rows===(specialistSynthetic.specialistInputs.summary.byCategory.mainFileIndexSupport||0)&&mainFileIndexEvidence.summary.physicalEndpointsVerified+mainFileIndexEvidence.summary.physicalEndpointsPending===mainFileIndexEvidence.summary.rows&&mainFileIndexEvidence.summary.indexEvidenceVerified+mainFileIndexEvidence.summary.indexEvidencePending===mainFileIndexEvidence.summary.rows&&mainFileIndexEvidence.summary.semanticEndpointsResolved===0&&mainFileIndexEvidence.runtimeEligible===false,'functionalRehearsalMainFileIndexMismatch');
  const mainMetadataEvidence=require('./functional-main-metadata-evidence').buildMainMetadataEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs);
  assert(mainMetadataEvidence.summary.rows===(specialistSynthetic.specialistInputs.summary.byCategory.mainFileMetadataSupport||0)&&mainMetadataEvidence.summary.physicalScopesVerified+mainMetadataEvidence.summary.physicalScopesPending===mainMetadataEvidence.summary.declarations&&mainMetadataEvidence.summary.semanticEndpointsResolved===0&&mainMetadataEvidence.summary.copyTransformsExecuted===0&&mainMetadataEvidence.runtimeEligible===false,'functionalRehearsalMainMetadataMismatch');
  const brewIndexEvidence=require('./functional-brew-index-evidence').buildBrewIndexEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs);
  assert(brewIndexEvidence.summary.rows===(specialistSynthetic.specialistInputs.summary.byCategory.homebrewSourceIndexSupport||0)+(specialistSynthetic.specialistInputs.summary.byCategory.homebrewPropertyIndexSupport||0)&&brewIndexEvidence.summary.physicalEdgesVerified+brewIndexEvidence.summary.physicalEdgesPending===brewIndexEvidence.summary.edges&&brewIndexEvidence.summary.indexEvidenceVerified+brewIndexEvidence.summary.indexEvidencePending===brewIndexEvidence.summary.edges&&brewIndexEvidence.summary.semanticEndpointsResolved===0&&brewIndexEvidence.runtimeEligible===false,'functionalRehearsalBrewIndexMismatch');
  const brewSharedDeclarationEvidence=require('./functional-brew-shared-declaration-evidence').buildBrewSharedDeclarationEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs);
  assert(brewSharedDeclarationEvidence.summary.rows===(specialistSynthetic.specialistInputs.summary.byCategory.homebrewSharedDeclarationSupport||0)&&brewSharedDeclarationEvidence.summary.physicalDeclarationsVerified+brewSharedDeclarationEvidence.summary.physicalDeclarationsPending===brewSharedDeclarationEvidence.summary.declarations&&brewSharedDeclarationEvidence.summary.indexEvidenceVerified+brewSharedDeclarationEvidence.summary.indexEvidencePending===brewSharedDeclarationEvidence.summary.declarations&&brewSharedDeclarationEvidence.summary.semanticEndpointsResolved===0&&brewSharedDeclarationEvidence.runtimeEligible===false,'functionalRehearsalBrewSharedMismatch');
  const mainLookupEvidence=require('./functional-main-lookup-evidence').buildMainLookupEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs,verified.variantOutputs);
  assert(mainLookupEvidence.summary.rows===['mainSubclassLookupSupport','mainSpellAccessLookupSupport','spellSourceIndexSupport','tagRedirectSupport'].reduce((n,k)=>n+(specialistSynthetic.specialistInputs.summary.byCategory[k]||0),0)&&mainLookupEvidence.summary.physicalCandidatesVerified+mainLookupEvidence.summary.physicalCandidatesPending===mainLookupEvidence.summary.edges&&mainLookupEvidence.summary.projectionSeparatedEdges<=mainLookupEvidence.summary.projectionAffectedEdges&&mainLookupEvidence.summary.projectionAffectedEdges<=mainLookupEvidence.summary.edges&&Object.values(mainLookupEvidence.summary.redirectByPage).reduce((n,v)=>n+v,0)===(mainLookupEvidence.summary.byRelation.tagRedirectDestination||0)&&Object.values(mainLookupEvidence.summary.redirectPendingByPage).reduce((n,v)=>n+v,0)===Object.entries(mainLookupEvidence.summary.pendingByRelation).filter(([k])=>JSON.parse(k)[0]==='tagRedirectDestination').reduce((n,[,v])=>n+v,0)&&Object.values(mainLookupEvidence.summary.derivedOutputByStatus).reduce((n,v)=>n+v,0)===mainLookupEvidence.summary.derivedRedirectCandidates&&!mainLookupEvidence.summary.derivedOutputByStatus.readbackNotProvided&&mainLookupEvidence.summary.endpointEvidenceVerified+mainLookupEvidence.summary.endpointEvidencePending===mainLookupEvidence.summary.edges&&mainLookupEvidence.summary.semanticEndpointsResolved===0&&mainLookupEvidence.summary.grantsEstablished===0&&mainLookupEvidence.runtimeEligible===false,'functionalRehearsalMainLookupMismatch');
  const mainNavigationEvidence=require('./functional-main-navigation-evidence').buildMainNavigationEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs);
  assert(mainNavigationEvidence.summary.rows===['dmScreenIndexSupport','dmScreenMetadataSupport','publicationReferenceSupport'].reduce((n,k)=>n+(specialistSynthetic.specialistInputs.summary.byCategory[k]||0),0)&&mainNavigationEvidence.summary.physicalNavigationVerified+mainNavigationEvidence.summary.physicalNavigationPending===mainNavigationEvidence.summary.edges&&mainNavigationEvidence.summary.consultationRuntimeEstablished===0&&mainNavigationEvidence.runtimeEligible===false,'functionalRehearsalMainNavigationMismatch');
  const brewMetadataEvidence=require('./functional-brew-metadata-evidence').buildBrewMetadataEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs);
  assert(brewMetadataEvidence.summary.rows===(specialistSynthetic.specialistInputs.summary.byCategory.homebrewMetadataIndexSupport||0)&&brewMetadataEvidence.summary.physicalMetadataVerified+brewMetadataEvidence.summary.physicalMetadataPending===brewMetadataEvidence.summary.rows&&brewMetadataEvidence.summary.fieldsVerified+brewMetadataEvidence.summary.fieldsPending===brewMetadataEvidence.summary.fields&&brewMetadataEvidence.summary.consultationRuntimeEstablished===0&&brewMetadataEvidence.runtimeEligible===false,'functionalRehearsalBrewMetadataMismatch');
  const mechanicalSupportEvidence=require('./functional-mechanical-support-evidence').buildMechanicalSupportEvidence(plan,manifest,{main,homebrew:brew},specialistSynthetic.specialistInputs,verified.variantOutputs);
  assert(mechanicalSupportEvidence.summary.shapeVerified+mechanicalSupportEvidence.summary.shapePending===mechanicalSupportEvidence.summary.rows&&Object.values(mechanicalSupportEvidence.summary.linkedLootByStatus).reduce((n,v)=>n+v,0)===mechanicalSupportEvidence.summary.linkedLootEdges&&Object.values(mechanicalSupportEvidence.summary.linkedLootTableByStatus).reduce((n,v)=>n+v,0)===mechanicalSupportEvidence.summary.linkedLootEdges&&Object.values(mechanicalSupportEvidence.summary.linkedLootEndpointEvidenceByStatus).reduce((n,v)=>n+v,0)===mechanicalSupportEvidence.summary.linkedLootEdges&&Object.values(mechanicalSupportEvidence.summary.linkedLootNameEvidenceByStatus).reduce((n,v)=>n+v,0)===(mechanicalSupportEvidence.summary.linkedLootItemByStatus.variantOutputMissing||0)&&mechanicalSupportEvidence.summary.formulaEvaluations===0&&mechanicalSupportEvidence.summary.consumerContractsEstablished===0&&mechanicalSupportEvidence.runtimeEligible===false,'functionalRehearsalMechanicalSupportMismatch');
  const {prepareLinkedLootReview,applyLinkedLootReview}=require('./functional-linked-loot-review');
  const tableSession=require('./functional-mechanical-table-context').createMechanicalTableSession(specialistSynthetic.specialistInputs,mechanicalSupportEvidence);
  const mechanicalTableRehearsal={...tableSession.prepared.summary,queries:0,matched:0,unreviewedPending:0,declined:0,syntheticOnly:true};
  for(const table of tableSession.prepared.tables){
   const ratings=['0','1/8','1/4','1/2',...Array.from({length:30},(_,i)=>String(i+1))];
   const queries=table.shape==='challengeRatingRow'?ratings.map(rating=>({rating})):Array.from({length:100},(_,i)=>({roll:i+1}));
   for(const q of queries){
    const request={schemaVersion:'dnd-upstream-mechanical-table-request.v1',contextFingerprint:tableSession.prepared.fingerprint,shape:table.shape,rulesEra:'2014',...q};
    const review={tableFingerprint:table.fingerprint,rulesEra:'2014',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic table lookup',ruleReference:'fixture-only'};
    const pending=tableSession.evaluate(request),matched=tableSession.evaluate({...request,editionReview:review}),declined=tableSession.evaluate({...request,editionReview:{...review,compatible:false}});
    assert(pending.reason==='editionReviewPending'&&matched.status==='contextSatisfied'&&declined.reason==='editionDeclined'&&[pending,matched,declined].every(r=>r.writeAuthorized===false&&r.mechanicalEffectAuthorized===false&&r.runtimeEligible===false),'functionalMechanicalTableRehearsalMismatch');
    const value=matched.value;
    assert(table.shape==='challengeRatingRow'?value._cr===q.rating:table.shape==='indexedTrinket'?typeof value==='string'&&value.length>0:value.min<=q.roll&&q.roll<=value.max,'functionalMechanicalTableRehearsalValueMismatch');
    mechanicalTableRehearsal.queries++;mechanicalTableRehearsal.matched++;mechanicalTableRehearsal.unreviewedPending++;mechanicalTableRehearsal.declined++;
   }
  }
  const featureSession=require('./functional-creature-feature-context').createCreatureFeatureSession(specialistSynthetic.specialistInputs,mechanicalSupportEvidence);
  const {expectedCreatureFeatureDelta}=require('./functional-creature-feature-oracle');
  const creatureFeatureRehearsal={...featureSession.prepared.summary,contexts:0,fieldComparisons:0,unreviewedPending:0,declined:0,unsupportedPending:0,syntheticOnly:true};
  const featureRaw=new Map(specialistSynthetic.specialistInputs.items.filter(i=>i.route==='mechanicalSupport'&&i.category==='creatureFeatureParameterSupport').flatMap(i=>i.records.map(r=>[r.coordinate,r.value])));
  for(const feature of featureSession.prepared.features){
   const value=featureRaw.get(feature.coordinate);
   const editionReview={featureFingerprint:feature.fingerprint,rulesEra:'2014',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic expression evaluation',ruleReference:'fixture-only'};
   for(const expectedCr of [0,4,5,10,11,16,17,30])for(const trait of [0,3]){
    const parameters={expectedCr,trait,hp:103.5,hpActual:71};
    const request={schemaVersion:'dnd-upstream-creature-feature-request.v1',contextFingerprint:featureSession.prepared.fingerprint,coordinate:feature.coordinate,rulesEra:'2014',parameters};
    const pending=featureSession.evaluate(request),result=featureSession.evaluate({...request,editionReview}),declined=featureSession.evaluate({...request,editionReview:{...editionReview,compatible:false}});
    assert(pending.reason==='editionReviewPending'&&declined.reason==='editionDeclined'&&[pending,result,declined].every(x=>x.writeAuthorized===false&&x.mechanicalEffectAuthorized===false&&x.runtimeEligible===false),'functionalCreatureFeatureRehearsalMismatch');
    creatureFeatureRehearsal.contexts++;creatureFeatureRehearsal.unreviewedPending++;creatureFeatureRehearsal.declined++;
    if(feature.unsupported.length){assert(result.reason==='expressionUnsupported'&&!result.deltas,'functionalCreatureFeatureRehearsalMismatch');creatureFeatureRehearsal.unsupportedPending++;continue;}
    const fields=['ac','hp','dpr','attackBonus'].filter(f=>Object.hasOwn(value,f));
    assert(result.status==='contextSatisfied'&&Object.keys(result.deltas).length===fields.length,'functionalCreatureFeatureRehearsalMismatch');
    for(const field of fields){
     const expected=expectedCreatureFeatureDelta(value[field],parameters);
     assert(expected!==undefined&&result.deltas[field]===expected,'functionalCreatureFeatureOracleMismatch');
     creatureFeatureRehearsal.fieldComparisons++;
    }
   }
  }
  const compositionSession=require('./functional-creature-feature-composition').createCreatureFeatureCompositionSession(specialistSynthetic.specialistInputs,mechanicalSupportEvidence);
  const {expectedCreatureFeatureComposition}=require('./functional-creature-feature-oracle');
  const creatureCompositionRehearsal={contexts:0,matched:0,unreviewedPending:0,declined:0,selectedFeatures:0,syntheticOnly:true};
  const orderedFeatures=[...featureSession.prepared.features].sort((a,b)=>JSON.parse(a.coordinate)[3]-JSON.parse(b.coordinate)[3]);
  if(orderedFeatures.length&&orderedFeatures.every(f=>!f.unsupported.length))for(const expectedCr of [0,4,5,10,11,16,17,30])for(const attackMode of ['attackBonus','saveDc']){
   const rulesEra='2014',contextFingerprint=compositionSession.prepared.fingerprint;
   const review={rulesEra,compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic composition',ruleReference:'fixture-only'};
   const policyReview={...review,contextFingerprint,policyFingerprint:compositionSession.prepared.policy.fingerprint};
   const base={hp:103.5,hpActual:71,ac:12,dpr:10,[attackMode]:attackMode==='saveDc'?14:3};
   const selections=orderedFeatures.map(f=>({coordinate:f.coordinate,...(f.requiredParameters.includes('trait')?{trait:3}:{}),editionReview:{...review,featureFingerprint:f.fingerprint}}));
   const request={schemaVersion:'dnd-upstream-creature-feature-composition-request.v1',contextFingerprint,rulesEra,expectedCr,attackMode,base,selections:[...selections].reverse()};
   const pending=compositionSession.evaluate(request),result=compositionSession.evaluate({...request,policyReview}),declined=compositionSession.evaluate({...request,policyReview:{...policyReview,compatible:false}});
   const expected=expectedCreatureFeatureComposition(base,expectedCr,attackMode,orderedFeatures.map(f=>({value:featureRaw.get(f.coordinate),trait:3})));
   assert(pending.reason==='compositionPolicyPending'&&declined.reason==='compositionPolicyDeclined'&&result.status==='contextSatisfied'&&Object.keys(expected).every(k=>result.effective[k]===expected[k])&&result.steps.every((s,i)=>s.coordinate===orderedFeatures[i].coordinate)&&[pending,result,declined].every(v=>v.writeAuthorized===false&&v.mechanicalEffectAuthorized===false&&v.runtimeEligible===false),'functionalCreatureCompositionOracleMismatch');
   creatureCompositionRehearsal.contexts++;creatureCompositionRehearsal.matched++;creatureCompositionRehearsal.unreviewedPending++;creatureCompositionRehearsal.declined++;creatureCompositionRehearsal.selectedFeatures+=selections.length;
  }
  const crSession=require('./functional-challenge-rating-context').createChallengeRatingSession(specialistSynthetic.specialistInputs,mechanicalSupportEvidence);
  const {expectedChallengeRating}=require('./functional-challenge-rating-oracle');
  const crRehearsal={rows:0,contexts:0,matched:0,editionPending:0,declined:0,unsupportedEdition:0,syntheticOnly:true};
  const crRows=specialistSynthetic.specialistInputs.items.filter(i=>i.route==='mechanicalSupport'&&i.category==='challengeRatingSupport').flatMap(i=>i.records).sort((a,b)=>a.index-b.index).map(r=>r.value);
  if(crSession.prepared.policy.tableFingerprint){
   crRehearsal.rows=crRows.length;
   const contextFingerprint=crSession.prepared.fingerprint,rulesEra='2014';
   const review={rulesEra,compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic legacy estimate',ruleReference:'fixture-only'};
   const algorithmReview={...review,contextFingerprint,policyFingerprint:crSession.prepared.policy.fingerprint},tableReview={...review,tableFingerprint:crSession.prepared.policy.tableFingerprint};
   for(const defense of crRows)for(const offense of crRows)for(const attackMode of ['attackBonus','saveDc']){
    const effective={hp:defense.hpMin,ac:defense.ac,dpr:offense.dprMin,[attackMode]:offense[attackMode]};
    const request={schemaVersion:'dnd-upstream-challenge-rating-request.v1',contextFingerprint,rulesEra,attackMode,effective};
    const matched=crSession.evaluate({...request,algorithmReview,tableReview}),expected=expectedChallengeRating(crRows,effective,attackMode);
    assert(matched.status==='contextSatisfied'&&matched.rating===expected.rating&&matched.proficiencyBonus===expected.proficiencyBonus&&matched.defensive.adjustedRating===expected.defensiveRating&&matched.offensive.adjustedRating===expected.offensiveRating&&matched.writeAuthorized===false&&matched.mechanicalEffectAuthorized===false&&matched.runtimeEligible===false,'functionalChallengeRatingOracleMismatch');
    crRehearsal.contexts++;crRehearsal.matched++;
    if(defense===offense){
     assert(crSession.evaluate(request).reason==='editionReviewPending'&&crSession.evaluate({...request,algorithmReview:{...algorithmReview,compatible:false},tableReview}).reason==='editionDeclined'&&crSession.evaluate({...request,rulesEra:'2024'}).reason==='algorithmEditionUnsupported','functionalChallengeRatingEditionMismatch');
     crRehearsal.editionPending++;crRehearsal.declined++;crRehearsal.unsupportedEdition++;
    }
   }
  }
  const {createCreatureCrEstimateSession,creatureEstimateInputFingerprint}=require('./functional-creature-cr-estimate');
  const estimateSession=createCreatureCrEstimateSession(specialistSynthetic.specialistInputs,mechanicalSupportEvidence);
  const {expectedCreatureCrEstimate}=require('./functional-creature-cr-estimate-oracle');
  const creatureEstimateRehearsal={contexts:0,matched:0,inputPending:0,declined:0,unsupportedEdition:0,syntheticOnly:true};
  if(crRehearsal.rows&&orderedFeatures.length&&orderedFeatures.every(f=>!f.unsupported.length)){
   const p=estimateSession.prepared,rulesEra='2014',contextFingerprint=p.fingerprint;
   const review={rulesEra,compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic integrated estimate',ruleReference:'fixture-only'};
   const compositionReview={...review,contextFingerprint:p.composition.fingerprint,policyFingerprint:p.composition.policy.fingerprint};
   const algorithmReview={...review,contextFingerprint:p.challengeRating.fingerprint,policyFingerprint:p.challengeRating.policy.fingerprint},tableReview={...review,tableFingerprint:p.challengeRating.policy.tableFingerprint};
   const selections=orderedFeatures.map(f=>({coordinate:f.coordinate,...(f.requiredParameters.includes('trait')?{trait:3}:{}),editionReview:{...review,featureFingerprint:f.fingerprint}})).reverse();
   const selected=orderedFeatures.map(f=>({value:featureRaw.get(f.coordinate),trait:3}));
   for(const expectedCr of [0,4,5,10,11,16,17,30])for(const defenseMode of ['none','resistance','immunity'])for(const attackMode of ['attackBonus','saveDc']){
    const raw={hp:71,ac:12,dpr:10,[attackMode]:attackMode==='saveDc'?14:3},adjustments={vulnerabilityApplies:expectedCr%2===0,defenseMode,flightAcApplies:expectedCr<=10,saveProficiencyCount:expectedCr%7};
    const request={schemaVersion:'dnd-upstream-creature-cr-estimate-request.v1',contextFingerprint,rulesEra,expectedCr,attackMode,raw,adjustments,selections,compositionReview,algorithmReview,tableReview};
    const inputReview={...review,contextFingerprint,policyFingerprint:p.policy.fingerprint,inputFingerprint:creatureEstimateInputFingerprint(request)};
    const matched=estimateSession.evaluate({...request,inputReview}),expected=expectedCreatureCrEstimate(crRows,raw,adjustments,expectedCr,attackMode,selected);
    assert(matched.status==='contextSatisfied'&&digest(matched.base)===digest(expected.base)&&digest(matched.composition.effective)===digest(expected.effective)&&matched.challengeRating.rating===expected.rating&&matched.challengeRating.proficiencyBonus===expected.proficiencyBonus&&matched.challengeRating.defensive.adjustedRating===expected.defensiveRating&&matched.challengeRating.offensive.adjustedRating===expected.offensiveRating&&matched.runtimeEligible===false&&matched.writeAuthorized===false&&matched.mechanicalEffectAuthorized===false,'functionalCreatureCrEstimateOracleMismatch');
    assert(estimateSession.evaluate(request).reason==='inputReviewPending'&&estimateSession.evaluate({...request,inputReview:{...inputReview,compatible:false}}).reason==='inputReviewDeclined'&&estimateSession.evaluate({...request,rulesEra:'2024'}).reason==='algorithmEditionUnsupported','functionalCreatureCrEstimateReviewMismatch');
    creatureEstimateRehearsal.contexts++;creatureEstimateRehearsal.matched++;creatureEstimateRehearsal.inputPending++;creatureEstimateRehearsal.declined++;creatureEstimateRehearsal.unsupportedEdition++;
   }
  }
  const lootReview=prepareLinkedLootReview(plan,manifest,mechanicalSupportEvidence);
  const lootSynthetic=applyLinkedLootReview(plan,manifest,mechanicalSupportEvidence,{...lootReview.decisionsTemplate,decisions:lootReview.decisionsTemplate.decisions.map(d=>lootReview.worksheet.candidates.find(c=>c.claimId===d.claimId).eligible?{...d,disposition:'acceptLocalLookupWitness',reviewer:'disposable-ci-fixture',reason:'verify bounded local lookup disposition'}:d)});
  assert(lootSynthetic.summary.acceptedEdges===lootReview.worksheet.summary.eligibleEdges&&lootSynthetic.summary.semanticPendingEdges===(mechanicalSupportEvidence.summary.linkedLootByStatus.endpointEvidencePending||0)&&lootSynthetic.aliasEstablished===false&&lootSynthetic.runtimeEligible===false,'functionalRehearsalLinkedLootReviewMismatch');
  const {createLinkedLootSession}=require('./functional-linked-loot-context');
  const lootDecisions={...lootReview.decisionsTemplate,decisions:lootReview.decisionsTemplate.decisions.map(d=>lootReview.worksheet.candidates.find(c=>c.claimId===d.claimId).eligible?{...d,disposition:'acceptLocalLookupWitness',reviewer:'disposable-ci-fixture',reason:'synthetic local lookup'}:d)};
  const lootSession=createLinkedLootSession(plan,manifest,mechanicalSupportEvidence,lootDecisions),lootUnreviewed=createLinkedLootSession(plan,manifest,mechanicalSupportEvidence);
  const linkedLootContextRehearsal={...lootSession.prepared.summary,matched:0,editionPending:0,declined:0,localDecisionPending:0,syntheticOnly:true};
  const lootRawEdges=new Map(mechanicalSupportEvidence.records.filter(r=>r.shape==='linkedLootDeclaration'&&r.status==='structuralShapeVerified').flatMap(r=>r.linkedLootEdges.map(e=>[JSON.stringify([r.coordinate,e.source,e.name,e.table]),e])));
  for(const f of lootSession.prepared.edges){
   const request={schemaVersion:'dnd-upstream-linked-loot-request.v1',contextFingerprint:lootSession.prepared.fingerprint,rulesEra:'2014',coordinate:f.coordinate,source:f.source,name:f.name,tableName:f.tableName};
   const pending=lootSession.evaluate(request);
   if(f.mode==='pending'){assert(pending.status==='contextPending','functionalLinkedLootContextRehearsalMismatch');continue;}
   const editionReview={contextFingerprint:request.contextFingerprint,edgeFingerprint:f.fingerprint,rulesEra:'2014',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic relationship lookup',ruleReference:'fixture-only'};
   const matched=lootSession.evaluate({...request,editionReview}),declined=lootSession.evaluate({...request,editionReview:{...editionReview,compatible:false}});
   const raw=lootRawEdges.get(JSON.stringify([f.coordinate,f.source,f.name,f.tableName]));
   const expected=f.mode==='exact'?raw.outputs[0]:raw.nameWitness.outputs[0];
   assert(pending.reason==='editionReviewPending'&&declined.reason==='editionDeclined'&&matched.status==='contextSatisfied'&&digest(matched.lookup.output)===digest(expected)&&digest(matched.lookup.table)===digest(raw.tables[0])&&[pending,matched,declined].every(v=>v.aliasEstablished===false&&v.runtimeEligible===false&&v.writeAuthorized===false&&v.mechanicalEffectAuthorized===false),'functionalLinkedLootContextRehearsalMismatch');
   linkedLootContextRehearsal.matched++;linkedLootContextRehearsal.editionPending++;linkedLootContextRehearsal.declined++;
   if(f.mode==='reviewedLocalWitness'){assert(lootUnreviewed.evaluate({...request,contextFingerprint:lootUnreviewed.prepared.fingerprint}).reason==='lookupDecisionPending','functionalLinkedLootContextRehearsalMismatch');linkedLootContextRehearsal.localDecisionPending++;}
  }
  const specialistCoverage=require('./functional-specialist-coverage').buildSpecialistCoverage(plan,manifest,specialistSynthetic.specialistInputs,{mainFileIndexEvidence,mainMetadataEvidence,brewIndexEvidence,brewSharedDeclarationEvidence,mainLookupEvidence,mainNavigationEvidence,brewMetadataEvidence,mechanicalSupportEvidence});
  assert(specialistCoverage.summary.rows===specialistSynthetic.specialistInputs.summary.rows&&specialistCoverage.summary.structuralReportRows+specialistCoverage.summary.verifierPendingRows===specialistCoverage.summary.rows&&specialistCoverage.summary.semanticChecksEstablished===0&&specialistCoverage.runtimeEligible===false,'functionalRehearsalSpecialistCoverageMismatch');
  const specialistObligations=require('./functional-specialist-obligations').buildSpecialistObligations(plan,manifest,specialistSynthetic.specialistInputs,{mainFileIndexEvidence,mainMetadataEvidence,brewIndexEvidence,brewSharedDeclarationEvidence,mainLookupEvidence,mainNavigationEvidence,brewMetadataEvidence,mechanicalSupportEvidence},specialistCoverage);
  assert(specialistObligations.summary.rows===specialistCoverage.summary.rows&&specialistObligations.summary.linkedLootEdges===mechanicalSupportEvidence.summary.linkedLootEdges&&specialistObligations.summary.linkedLootPending===(mechanicalSupportEvidence.summary.linkedLootByStatus.endpointEvidencePending||0)&&specialistObligations.summary.linkedLootPrefixWitnesses===(mechanicalSupportEvidence.summary.linkedLootEndpointEvidenceByStatus.prefixReviewOutputWitness||0)&&specialistObligations.transition.gate19A==='blocked'&&specialistObligations.transition.gate19B==='notAuthorized'&&specialistObligations.runtimeEligible===false,'functionalRehearsalSpecialistObligationsMismatch');
  const attributionExecution=require('./functional-attribution-execution').assembleAttributionExecution(plan,manifest,{...specialistSynthetic,reports:{mainFileIndexEvidence,mainMetadataEvidence,brewIndexEvidence,brewSharedDeclarationEvidence,mainLookupEvidence,mainNavigationEvidence,brewMetadataEvidence,mechanicalSupportEvidence},specialistCoverage,specialistObligations});
  assert(attributionExecution.bindings.attributionDisposition===matrixSynthetic.bindings.attributionDisposition&&attributionExecution.summary.attributionRows===matrixSynthetic.summary.attributionRows&&attributionExecution.summary.pendingAttributionRows===matrixSynthetic.summary.attributionPendingRows&&attributionExecution.summary.technicalEvidenceRows===matrixSynthetic.summary.technicalEvidenceRows&&attributionExecution.summary.specialistRows===matrixSynthetic.summary.specialistWorkRows&&attributionExecution.approval===false&&attributionExecution.runtimeEligible===false,'functionalRehearsalAttributionExecutionMismatch');
  const {createMechanicalContractReviewSession}=require('./functional-mechanical-contract-review');
  const mechanicalContracts=createMechanicalContractReviewSession(plan,manifest,specialistSynthetic.specialistInputs,mechanicalSupportEvidence,specialistObligations,lootDecisions);
  const {worksheet:mechanicalWorksheet,decisionsTemplate:mechanicalTemplate}=mechanicalContracts.prepared;
  const mechanicalEmpty=mechanicalContracts.apply(mechanicalTemplate);
  const mechanicalReviewed=mechanicalContracts.apply({...mechanicalTemplate,decisions:mechanicalTemplate.decisions.map(d=>mechanicalWorksheet.candidates.find(g=>g.groupId===d.groupId).ready?{...d,disposition:'acceptPrivateContract',reviewer:'disposable-ci-fixture',reason:'synthetic grouped private contract',ruleReference:'fixture-only'}:d)});
  assert(mechanicalWorksheet.summary.rows===mechanicalSupportEvidence.summary.rows&&mechanicalWorksheet.summary.contractReadyRows+mechanicalWorksheet.summary.contractPendingRows===mechanicalWorksheet.summary.rows&&mechanicalEmpty.summary.reviewedPhysicalRows===0&&mechanicalReviewed.summary.productionConsumersEstablished===0&&mechanicalReviewed.summary.productionOraclesEstablished===0&&mechanicalReviewed.transition.gate19A==='blocked'&&mechanicalReviewed.runtimeEligible===false,'functionalMechanicalContractRehearsalMismatch');
  const mechanicalContractRehearsal={worksheet:mechanicalWorksheet.summary,unreviewed:mechanicalEmpty.summary,syntheticDisposition:mechanicalReviewed.summary,syntheticOnly:true};
  const contractWorkQueue=require('./functional-contract-work-queue').buildContractWorkQueue(plan,manifest);
  assert(contractWorkQueue.summary.physicalRows===manifest.counts.partialReview+manifest.counts.mechanicalReferencePending&&contractWorkQueue.summary.semanticClosureEstablished===0,'functionalContractWorkRehearsalMismatch');
  const deckSession=verified.deckCardSession,deckPrepared=deckSession.prepared;
  const rawDeckData=main.readJson('data/decks.json'),deckCardRehearsal={...deckPrepared.summary,matched:0,editionPending:0,declined:0,compositionPending:0,compositionDeclined:0,syntheticOnly:true};
  for(const deck of deckPrepared.decks.filter(d=>d.status==='compositionVerified')){
   const rawDeck=rawDeckData.deck[JSON.parse(deck.coordinate)[3]];
   assert(rawDeck.cards.length===deck.slots.length,'functionalDeckCardRehearsalMismatch');
   for(const slot of deck.slots){
    const rawDeclaration=rawDeck.cards[slot.ordinal],uid=typeof rawDeclaration==='string'?rawDeclaration:rawDeclaration.uid;
    const multiplicity=typeof rawDeclaration==='string'?1:rawDeclaration.count??1;
    const rawCard=rawDeckData.card[JSON.parse(slot.cardCoordinate)[3]];
    const parts=uid.split('|'),qualifiedUid=parts.length===2?uid+'|DMG':uid;
    assert(qualifiedUid.toLowerCase()===[rawCard.name,rawCard.set,rawCard.source].join('|').toLowerCase()&&multiplicity===slot.multiplicity,'functionalDeckCardRehearsalMismatch');
    if(rawDeck._copy){
     const parent=rawDeckData.deck.find(d=>d.name===rawDeck._copy.name&&d.source===rawDeck._copy.source);
     const normalize=x=>{const u=typeof x==='string'?x:x.uid;return (u.split('|').length===2?u+'|DMG':u).toLowerCase();};
     assert(parent&&parent.cards.some(x=>normalize(x)===qualifiedUid.toLowerCase())&&deck.derivedComposition?.scope==='explicitChildMembershipOnly','functionalDeckCardRehearsalMismatch');
    }
    const request={schemaVersion:'dnd-upstream-deck-card-request.v1',contextFingerprint:deckPrepared.fingerprint,coordinate:deck.coordinate,rulesEra:'2014',ordinal:slot.ordinal,copyIndex:multiplicity-1};
    const review={deckFingerprint:deck.fingerprint,rulesEra:'2014',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic deck composition',ruleReference:'fixture-only'};
    const needsComposition=!!(deck.defaultPolicyFingerprint||deck.derivedComposition);
    const composition={...review,scope:'explicitCompositionOnly'};
    const matched=deckSession.evaluate({...request,editionReview:review,...(needsComposition?{compositionReview:composition}:{})});
    if(needsComposition){
     assert(deckSession.evaluate({...request,editionReview:review}).reason==='compositionReviewPending'&&deckSession.evaluate({...request,editionReview:review,compositionReview:{...composition,compatible:false}}).reason==='compositionDeclined','functionalDeckCardRehearsalMismatch');
     deckCardRehearsal.compositionPending++;deckCardRehearsal.compositionDeclined++;
    }
    assert(matched.status==='contextSatisfied'&&digest(matched.result.value)===digest(rawCard)&&matched.result.multiplicity===multiplicity&&matched.result.replacement===(typeof rawDeclaration==='string'?null:rawDeclaration.replacement??null)&&matched.writeAuthorized===false&&matched.mechanicalEffectAuthorized===false,'functionalDeckCardRehearsalMismatch');
    assert(deckSession.evaluate(request).reason==='editionReviewPending'&&deckSession.evaluate({...request,editionReview:{...review,compatible:false}}).reason==='editionDeclined','functionalDeckCardRehearsalMismatch');
    deckCardRehearsal.matched++;deckCardRehearsal.editionPending++;deckCardRehearsal.declined++;
   }
  }
  const itemGroupSession=verified.itemGroupSession,itemGroupPrepared=itemGroupSession.prepared,itemGroupRehearsal={...itemGroupPrepared.summary,matched:0,editionPending:0,declined:0,unresolved:0,variantReviewed:0,variantDeclined:0,syntheticOnly:true};
  const groupData=main.readJson('data/items.json'),baseData=main.readJson('data/items-base.json');
  for(const group of itemGroupPrepared.groups.filter(g=>g.status!=='unsupportedGroup')){
   const rawGroup=groupData.itemGroup[JSON.parse(group.coordinate)[3]];
   assert(rawGroup.items.length===group.members.length,'functionalItemGroupRehearsalMismatch');
   for(const member of group.members){
    const request={schemaVersion:'dnd-upstream-item-group-request.v1',contextFingerprint:itemGroupPrepared.fingerprint,coordinate:group.coordinate,rulesEra:'2014',ordinal:member.ordinal};
    const review={groupFingerprint:group.fingerprint,rulesEra:'2014',scope:'declaredMemberLookupOnly',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic membership',ruleReference:'fixture-only'};
    const result=itemGroupSession.evaluate({...request,editionReview:review});
    if(member.status!=='endpointVerified'){
     assert(result.reason==='memberEndpointPending','functionalItemGroupRehearsalMismatch');itemGroupRehearsal.unresolved++;
     if(member.variantWitness){
      const w=member.variantWitness,v=w.output,uid=rawGroup.items[member.ordinal].split('|').map(s=>s.trim());
      assert(uid[0].toLowerCase()===v.name.toLowerCase()&&(uid[1]??'DMG').toLowerCase()===v.source.toLowerCase()&&verified.variantOutputs.records.some(x=>x.id===v.id&&digest(x)===digest(v)),'functionalItemGroupVariantRehearsalMismatch');
      const vr={...review,witnessFingerprint:w.fingerprint,scope:'localGroupMemberCandidateOnly'};
      const accepted=itemGroupSession.evaluate({...request,editionReview:review,variantReview:vr});
      assert(accepted.reason==='reviewedLocalVariantCandidate'&&accepted.selectionAuthorized===false&&accepted.inventoryWriteAuthorized===false&&itemGroupSession.evaluate({...request,editionReview:review,variantReview:{...vr,compatible:false}}).reason==='variantReviewDeclined','functionalItemGroupVariantRehearsalMismatch');
      itemGroupRehearsal.variantReviewed++;itemGroupRehearsal.variantDeclined++;
     }
     continue;
    }
    const [,path,kind,index]=JSON.parse(member.targetCoordinate),rawTarget=(path==='data/items-base.json'?baseData:groupData)[kind][index],uid=rawGroup.items[member.ordinal].split('|').map(s=>s.trim());
    assert(uid[0].toLowerCase()===rawTarget.name.toLowerCase()&&(uid[1]??'DMG').toLowerCase()===rawTarget.source.toLowerCase()&&result.status==='contextSatisfied'&&result.result.endpoint.id===member.endpoint.id&&result.selectionAuthorized===false&&result.inventoryWriteAuthorized===false,'functionalItemGroupRehearsalMismatch');
    assert(itemGroupSession.evaluate(request).reason==='editionReviewPending'&&itemGroupSession.evaluate({...request,editionReview:{...review,compatible:false}}).reason==='editionDeclined','functionalItemGroupRehearsalMismatch');
    itemGroupRehearsal.matched++;itemGroupRehearsal.editionPending++;itemGroupRehearsal.declined++;
   }
  }
  assert(itemGroupRehearsal.matched===itemGroupPrepared.summary.boundDeclarations&&itemGroupRehearsal.unresolved===itemGroupPrepared.summary.pendingDeclarations,'functionalItemGroupRehearsalMismatch');
  const rewardSession=verified.rewardSpellSession,rewardPrepared=rewardSession.prepared,rewardSpellRehearsal={...rewardPrepared.summary,qualifierReviewed:0,qualifierDeclined:0,matched:0,pending:0,declined:0,usageMatched:0,usageExceeded:0,usageReviewPending:0,usageReviewDeclined:0,syntheticOnly:true};
  const rewardData=main.readJson('data/rewards.json');
  for(const owner of rewardPrepared.owners.filter(o=>o.status==='declarationsObserved')){
   const raw=rewardData.reward[JSON.parse(owner.coordinate)[3]];
   assert(digest(raw)===owner.inputFingerprint,'functionalRewardSpellRehearsalMismatch');
   for(const d of owner.declarations){
    const value=d.path.split('/').slice(1).map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~')).reduce((v,k)=>v[k],raw);
    assert(digest(value)===d.rawFingerprint,'functionalRewardSpellRehearsalMismatch');
    const request={schemaVersion:'dnd-upstream-reward-spell-request.v1',contextFingerprint:rewardPrepared.fingerprint,ownerId:owner.referenceId,path:d.path,rulesEra:'2014'};
    const review={declarationFingerprint:d.fingerprint,rulesEra:'2014',scope:'explicitDeclarationLookupOnly',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic declaration lookup',ruleReference:'fixture-only'};
    if(d.numericQualifier){
     const n=d.numericQualifier,match=/^([^#]+)#([1-9])$/.exec(value);
     assert(match&&match[2]===n.literal&&Number(match[2])===n.value,'functionalRewardQualifierRehearsalMismatch');
     if(n.sourceBasis){
      const q={...request,schemaVersion:'dnd-upstream-reward-qualifier-request.v1'},qr={...review,scope:'literalNumericQualifierLookupOnly',literal:n.literal,spellId:d.spellId,sourceBasis:n.sourceBasis};
      const result=rewardSession.evaluateQualifier({...q,review:qr});
      assert(result.status==='contextSatisfied'&&result.result.interpretation==='notEstablished'&&result.castAuthorized===false&&rewardSession.evaluateQualifier(q).reason==='qualifierReviewPending'&&rewardSession.evaluateQualifier({...q,review:{...qr,compatible:false}}).reason==='qualifierReviewDeclined','functionalRewardQualifierRehearsalMismatch');
      rewardSpellRehearsal.qualifierReviewed++;rewardSpellRehearsal.qualifierDeclined++;
     }
    }
    if(d.usage.status==='literalCount'){
     const parent=d.path.split('/').slice(1,-1).map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~'));
     const rawKey=parent[parent.length-1],match=/^([1-9]\d{0,2})(e?)$/.exec(rawKey);
     assert(match&&Number(match[1])===d.usage.count&&(match[2]==='e')===d.usage.eachMarker&&parent[parent.length-2]===d.usage.mode,'functionalRewardUsageRehearsalMismatch');
     if(d.status==='explicitDirect'){
      const usageRequest={...request,schemaVersion:'dnd-upstream-reward-usage-request.v1',used:d.usage.count-1,requested:1};
      const usageReview={...review,scope:'hypotheticalNumericUsageOnly',mode:d.usage.mode,key:rawKey,count:Number(match[1]),poolBasis:match[2]?'perDeclaredSpell':'declaredGroup'};
      const available=rewardSession.evaluateUsage({...usageRequest,review:usageReview}),exceeded=rewardSession.evaluateUsage({...usageRequest,used:d.usage.count,review:usageReview});
      assert(available.status==='contextSatisfied'&&available.result.remaining===1&&exceeded.status==='contextNotSatisfied'&&exceeded.result.remaining===0&&available.resourceWriteAuthorized===false&&available.castAuthorized===false,'functionalRewardUsageRehearsalMismatch');
      assert(rewardSession.evaluateUsage(usageRequest).reason==='usageReviewPending'&&rewardSession.evaluateUsage({...usageRequest,review:{...usageReview,compatible:false}}).reason==='usageReviewDeclined','functionalRewardUsageRehearsalMismatch');
      rewardSpellRehearsal.usageMatched++;rewardSpellRehearsal.usageExceeded++;rewardSpellRehearsal.usageReviewPending++;rewardSpellRehearsal.usageReviewDeclined++;
     }
    }
    if(d.status==='explicitDirect'){
     const result=rewardSession.evaluate({...request,review});
     assert(result.status==='contextSatisfied'&&result.result.spellId===d.spellId&&result.grantAuthorized===false&&result.castAuthorized===false&&result.resourceWriteAuthorized===false,'functionalRewardSpellRehearsalMismatch');
     assert(rewardSession.evaluate(request).reason==='reviewPending'&&rewardSession.evaluate({...request,review:{...review,compatible:false}}).reason==='reviewDeclined','functionalRewardSpellRehearsalMismatch');
     rewardSpellRehearsal.matched++;rewardSpellRehearsal.declined++;
    }else{assert(rewardSession.evaluate({...request,review}).reason==='identityOrSelectionPending','functionalRewardSpellRehearsalMismatch');rewardSpellRehearsal.pending++;}
   }
  }
  assert(rewardSpellRehearsal.matched===rewardPrepared.summary.explicitDirect&&rewardSpellRehearsal.pending+rewardSpellRehearsal.matched===rewardPrepared.summary.declarations,'functionalRewardSpellRehearsalMismatch');
  observe('referenceRuleContracts');
  const referenceRuleSession=verified.referenceRuleSession,rulePrepared=referenceRuleSession.prepared,referenceRuleRehearsal={...rulePrepared.summary,matched:0,pending:0,declined:0,intervalQueries:0,intervalBoundaryRejected:0,syntheticOnly:true};
  const ruleData={'data/cultsboons.json':main.readJson('data/cultsboons.json'),'data/bastions.json':main.readJson('data/bastions.json'),'data/actions.json':main.readJson('data/actions.json'),'data/conditionsdiseases.json':main.readJson('data/conditionsdiseases.json'),'data/trapshazards.json':main.readJson('data/trapshazards.json'),'data/vehicles.json':main.readJson('data/vehicles.json'),'data/objects.json':main.readJson('data/objects.json'),'data/psionics.json':main.readJson('data/psionics.json'),'data/charcreationoptions.json':main.readJson('data/charcreationoptions.json'),'data/encounters.json':main.readJson('data/encounters.json'),'data/items-base.json':main.readJson('data/items-base.json'),'data/makebrew-creature.json':main.readJson('data/makebrew-creature.json'),'data/bestiary/template.json':main.readJson('data/bestiary/template.json'),'data/loot.json':main.readJson('data/loot.json')};
  for(const owner of rulePrepared.owners.filter(o=>o.status==='fieldsObserved')){
   const [,path,kind,index]=JSON.parse(owner.coordinate),raw=ruleData[path][kind][index];
   assert(digest(raw)===owner.inputFingerprint,'functionalReferenceRuleRehearsalMismatch');
   for(const f of owner.fields){
    const resolvePointer=p=>p.split('/').slice(1).map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~')).reduce((v,k)=>v?.[k],raw);
    let value;
    const offset=/^(.*)@(\d+)$/.exec(f.path);
    if(offset){
     const entry=resolvePointer(offset[1]),start=Number(offset[2]);
     // Independent balanced-brace scan of the literal tag; no renderer.
     if(entry.slice(start,start+2)==='<$'){
      const end=entry.indexOf('$>',start+2);assert(end>start,'functionalReferenceRuleRehearsalMismatch');value=entry.slice(start,end+2);
     }else{
      let depth=0,end=start;
      for(;end<entry.length;end++){if(entry[end]==='{')depth++;else if(entry[end]==='}'&&--depth===0){end++;break;}}
      assert(['{@','{{'].includes(entry.slice(start,start+2))&&end>start&&depth===0,'functionalReferenceRuleRehearsalMismatch');
      value=entry.slice(start,end);
     }
    }else value=resolvePointer(f.path)??null;
    assert(digest(value)===f.rawFingerprint,'functionalReferenceRuleRehearsalMismatch');
    const request={schemaVersion:'dnd-upstream-reference-rule-request.v1',contextFingerprint:rulePrepared.fingerprint,ownerId:owner.referenceId,path:f.path,rulesEra:'2024'};
    const review={fieldFingerprint:f.fingerprint,rulesEra:'2024',scope:'literalFieldLookupOnly',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic literal lookup',ruleReference:'fixture-only'};
    const result=referenceRuleSession.evaluate({...request,review});
    if(['literalVerified','identityVerified'].includes(f.status)){
     assert(result.status==='contextSatisfied'&&result.writeAuthorized===false&&result.grantAuthorized===false&&result.eligibilityAuthorized===false&&referenceRuleSession.evaluate(request).reason==='editionReviewPending'&&referenceRuleSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalReferenceRuleRehearsalMismatch');
     if(f.status==='literalVerified')assert(digest(result.result.projection.value)===digest(value),'functionalReferenceRuleRehearsalMismatch');
     if(f.projection?.intervals){
      const sides=f.projection.intervals.sides;
      if(kind==='encounter'){
       const table=resolvePointer(f.path.slice(0,-6));
       assert(typeof table?.diceExpression==='string'&&Number(table.diceExpression.replace(/^(?:1)?d/,''))===sides,'functionalReferenceRuleIntervalMismatch');
      }else assert(['individual','hoard','magicItems','dragon'].includes(kind)&&sides===100&&f.projection.intervals.scope==='percentileDeclarationOnly','functionalReferenceRuleIntervalMismatch');
      assert(f.projection.intervals.randomRollAuthorized===false,'functionalReferenceRuleIntervalMismatch');
      const intervalRequest={...request,schemaVersion:'dnd-upstream-reference-interval-request.v1',review};
      for(let n=1;n<=sides;n++){
       const expected=value.map((row,ordinal)=>({row,ordinal})).filter(x=>x.row.min<=n&&x.row.max>=n);
       const actual=referenceRuleSession.evaluateInterval({...intervalRequest,roll:n});
       assert(expected.length===1&&actual.status==='contextSatisfied'&&actual.result.ordinal===expected[0].ordinal&&digest(actual.result.row)===digest(expected[0].row)&&actual.randomRollAuthorized===false&&actual.inventoryWriteAuthorized===false,'functionalReferenceRuleIntervalMismatch');
       referenceRuleRehearsal.intervalQueries++;
      }
      for(const roll of [0,sides+1]){
       assert(referenceRuleSession.evaluateInterval({...intervalRequest,roll}).reason==='rollOutOfRange','functionalReferenceRuleIntervalMismatch');
       referenceRuleRehearsal.intervalBoundaryRejected++;
      }
      assert(referenceRuleSession.evaluateInterval({...intervalRequest,roll:1,review:undefined}).reason==='editionReviewPending'&&referenceRuleSession.evaluateInterval({...intervalRequest,roll:1,review:{...review,compatible:false}}).reason==='editionDeclined','functionalReferenceRuleIntervalMismatch');
     }
     referenceRuleRehearsal.matched++;referenceRuleRehearsal.declined++;
    }else{assert(result.reason==='fieldEvidencePending','functionalReferenceRuleRehearsalMismatch');referenceRuleRehearsal.pending++;}
   }
  }
  assert(referenceRuleRehearsal.matched===rulePrepared.summary.literalVerified+rulePrepared.summary.identityVerified&&referenceRuleRehearsal.pending===rulePrepared.summary.defaultCandidate+rulePrepared.summary.fieldPending,'functionalReferenceRuleRehearsalMismatch');
  observe('referenceContractReconciliation');
  const referenceContractReconciliation=require('./functional-reference-contract-reconciliation').buildReferenceContractReconciliation(contractWorkQueue,verified);
  assert(referenceContractReconciliation.summary.referenceRows===manifest.counts.mechanicalReferencePending&&referenceContractReconciliation.summary.semanticClosureEstablished===0,'functionalReferenceContractReconciliationRehearsalMismatch');
  assert(referenceContractReconciliation.summary.contractRows===deckPrepared.summary.rows+itemGroupPrepared.summary.groups+rewardPrepared.summary.rewards+rulePrepared.summary.rows,'functionalReferenceContractReconciliationRehearsalMismatch');
  observe('itemMechanicalContracts');
  const itemMechanicalSession=verified.itemMechanicalSession,itemMechanicalPrepared=itemMechanicalSession.prepared,itemMechanicalRehearsal={...itemMechanicalPrepared.summary,matched:0,pending:0,declined:0,eraPending:0,chargeScenarios:0,syntheticOnly:true};
  assert(itemMechanicalPrepared.summary.physicalRows===(contractWorkQueue.summary.byAction.itemMechanicalContract||0),'functionalItemMechanicalRehearsalMismatch');
  let itemPath,itemDoc;
  for(const owner of itemMechanicalPrepared.owners.filter(o=>o.status==='directFieldsObserved').sort((a,b)=>a.coordinate.localeCompare(b.coordinate))){
   const [origin,path,kind,index]=JSON.parse(owner.coordinate);
   assert(origin==='homebrew','functionalItemMechanicalRehearsalMismatch');
   if(itemPath!==path){itemPath=path;itemDoc=brew.readJson(path);}
   const raw=itemDoc[kind][index];assert(digest(raw)===owner.inputFingerprint,'functionalItemMechanicalRehearsalMismatch');
   for(const f of owner.fields){
    const value=raw[f.path.slice(1)];assert(digest(value)===f.rawFingerprint,'functionalItemMechanicalRehearsalMismatch');
    const rulesEra=['2014','2024'].includes(owner.rulesEra)?owner.rulesEra:'2014';
    const request={schemaVersion:'dnd-upstream-item-mechanical-request.v1',contextFingerprint:itemMechanicalPrepared.fingerprint,ownerId:owner.ownerId,path:f.path,rulesEra,operation:'fieldLookup'};
    const review={fieldFingerprint:f.fingerprint,rulesEra,scope:'fieldLookup',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic literal item lookup',ruleReference:'fixture-only'};
    const result=itemMechanicalSession.evaluate({...request,review});
    if(f.status!=='literalVerified'){assert(result.reason==='fieldEvidencePending','functionalItemMechanicalRehearsalMismatch');itemMechanicalRehearsal.pending++;continue;}
    if(owner.rulesEra!==rulesEra){assert(result.reason==='ownerEditionMismatch','functionalItemMechanicalRehearsalMismatch');itemMechanicalRehearsal.eraPending++;continue;}
    assert(result.status==='contextSatisfied'&&result.modifierAuthorized===false&&result.writeAuthorized===false&&itemMechanicalSession.evaluate(request).reason==='editionReviewPending'&&itemMechanicalSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalItemMechanicalRehearsalMismatch');
    if(f.projection.kind==='literalBonus')assert(result.result.value===Number(value),'functionalItemMechanicalRehearsalMismatch');
    else if(f.projection.kind==='boundedDiceDeclaration'){
     const parts=value.toLowerCase().split('d'),tail=parts[1].split('+');
     assert(result.result.count===Number(parts[0])&&result.result.sides===Number(tail[0])&&result.result.add===Number(tail[1]??0),'functionalItemMechanicalRehearsalMismatch');
    }else assert(result.result.value===value,'functionalItemMechanicalRehearsalMismatch');
    itemMechanicalRehearsal.matched++;itemMechanicalRehearsal.declined++;
    if(f.projection.kind==='fixedChargeCapacity'){
     const q={...request,operation:'hypotheticalChargeBudget',review:{...review,scope:'hypotheticalChargeBudget'},used:value-1,requested:1};
     const available=itemMechanicalSession.evaluate(q),exceeded=itemMechanicalSession.evaluate({...q,used:value}),invalid=itemMechanicalSession.evaluate({...q,used:value,requested:1});
     assert(available.status==='contextSatisfied'&&available.result.remaining===1&&exceeded.reason==='hypotheticalCapacityExceeded'&&invalid.consumeAuthorized===false,'functionalItemMechanicalChargeMismatch');
     itemMechanicalRehearsal.chargeScenarios+=2;
    }
   }
  }
  assert(itemMechanicalRehearsal.matched+itemMechanicalRehearsal.eraPending===itemMechanicalPrepared.summary.literalVerified&&itemMechanicalRehearsal.pending===itemMechanicalPrepared.summary.fieldPending,'functionalItemMechanicalRehearsalMismatch');
  observe('derivedCreatureContracts');
  const derivedCreatureSession=verified.derivedCreatureSession,derivedCreaturePrepared=derivedCreatureSession.prepared,derivedCreatureRehearsal={...derivedCreaturePrepared.summary,matched:0,pending:0,declined:0,eraPending:0,syntheticOnly:true};
  for(const action of ['variantMechanicalContract','copyMechanicalContract','creatureMechanicalContract'])assert((derivedCreaturePrepared.summary.byAction[action]||0)===(contractWorkQueue.summary.byAction[action]||0),'functionalDerivedCreatureRehearsalMismatch');
  // Variant fields alternate between template and base documents. Keep
  // two recent parsed documents during this independent oracle only.
  const witnessDocs=new Map();
  let witnessCoordinate,witnessFingerprint,witnessValue;
  function witnessRaw(w){
   const [origin,path,kind,index]=JSON.parse(w.coordinate),key=JSON.stringify([origin,path]);
   if(witnessCoordinate!==w.coordinate){
    let doc;
    if(witnessDocs.has(key)){doc=witnessDocs.get(key);witnessDocs.delete(key);}
    else doc=(origin==='main'?main:brew).readJson(path);
    witnessDocs.set(key,doc);
    if(witnessDocs.size>2)witnessDocs.delete(witnessDocs.keys().next().value);
    witnessCoordinate=w.coordinate;witnessValue=doc[kind][index];witnessFingerprint=digest(witnessValue);
   }
   assert(witnessFingerprint===w.inputFingerprint,'functionalDerivedCreatureRehearsalMismatch');return witnessValue;
  }
  for(const owner of derivedCreaturePrepared.owners.slice().sort((a,b)=>a.coordinate.localeCompare(b.coordinate))){
   for(const w of owner.witnesses)witnessRaw(w);
   for(const f of owner.fields){
    const raw=witnessRaw(f.witness),value=f.witness.path.split('/').slice(1).reduce((v,k)=>v[k],raw);
    assert(digest(value)===f.rawFingerprint,'functionalDerivedCreatureRehearsalMismatch');
    const rulesEra=['2014','2024'].includes(owner.rulesEra)?owner.rulesEra:'2014';
    const request={schemaVersion:'dnd-upstream-derived-creature-request.v1',contextFingerprint:derivedCreaturePrepared.fingerprint,ownerId:owner.ownerId,path:f.path,rulesEra};
    const review={fieldFingerprint:f.fingerprint,rulesEra,scope:'literalDerivedOrCreatureLookupOnly',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic literal review',ruleReference:'fixture-only'};
    const result=derivedCreatureSession.evaluate({...request,review});
    if(f.status!=='literalVerified'){assert(result.reason==='fieldEvidencePending','functionalDerivedCreatureRehearsalMismatch');derivedCreatureRehearsal.pending++;continue;}
    if(owner.rulesEra!==rulesEra){assert(result.reason==='ownerEditionMismatch','functionalDerivedCreatureRehearsalMismatch');derivedCreatureRehearsal.eraPending++;continue;}
    assert(result.status==='contextSatisfied'&&result.writeAuthorized===false&&result.creatureMutationAuthorized===false&&derivedCreatureSession.evaluate(request).reason==='editionReviewPending'&&derivedCreatureSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalDerivedCreatureRehearsalMismatch');
    const v=result.result;
    if(v.kind==='abilityScore')assert(v.value===value&&v.modifier===Math.floor(value/2)-5,'functionalDerivedCreatureRehearsalMismatch');
    else if(v.kind==='unconditionalDeclaredAc')assert(v.value===(typeof value[0]==='number'?value[0]:value[0].ac),'functionalDerivedCreatureRehearsalMismatch');
    else if(v.kind==='declaredAverageHp')assert(v.value===value.average&&v.formula===value.formula,'functionalDerivedCreatureRehearsalMismatch');
    else if(v.kind==='literalBonus')assert(v.value===Number(value),'functionalDerivedCreatureRehearsalMismatch');
    else if(v.kind==='boundedDiceDeclaration'){const parts=value.split('d'),tail=parts[1].split('+');assert(v.count===Number(parts[0])&&v.sides===Number(tail[0])&&v.add===Number(tail[1]??0),'functionalDerivedCreatureRehearsalMismatch');}
    else if(v.kind==='declaredSavingThrowBonuses'||v.kind==='declaredSkillBonuses'){
     const allowed=v.kind==='declaredSavingThrowBonuses'?['str','dex','con','int','wis','cha']:['acrobatics','animal handling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleight of hand','stealth','survival'];
     assert(f.path===(v.kind==='declaredSavingThrowBonuses'?'/save':'/skill')&&value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length>0&&Object.keys(v.value).length===Object.keys(value).length&&Object.entries(value).every(([k,n])=>allowed.includes(k)&&typeof n==='string'&&/^[+-]\d+$/.test(n)&&Number.isSafeInteger(Number(n))&&Math.abs(Number(n))<=100&&v.value[k]===Number(n))&&v.proficiencyInferred===false,'functionalDerivedCreatureRehearsalMismatch');
    }
    else if(v.kind==='verifiedLineage')assert(v.chainLength===owner.witnesses.filter(w=>w.kind==='copyParent').length&&v.modificationsAuthorized===false,'functionalDerivedCreatureRehearsalMismatch');
    else if(v.kind==='constantVariantExpression')assert(['value','weight'].includes(v.field)&&f.path==='/'+v.field+'Expression'&&typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)&&v.value===Number(value)&&v.value>=0&&v.value<=Number.MAX_SAFE_INTEGER&&(v.field!=='value'||/^\d+$/.test(value)&&Number.isSafeInteger(v.value)),'functionalDerivedCreatureRehearsalMismatch');
    else assert(digest(v.value)===digest(value),'functionalDerivedCreatureRehearsalMismatch');
    derivedCreatureRehearsal.matched++;derivedCreatureRehearsal.declined++;
   }
  }
  assert(derivedCreatureRehearsal.matched+derivedCreatureRehearsal.eraPending===derivedCreaturePrepared.summary.literalVerified&&derivedCreatureRehearsal.pending===derivedCreaturePrepared.summary.fieldPending,'functionalDerivedCreatureRehearsalMismatch');
  witnessDocs.clear();witnessValue=undefined;
  observe('classChoiceContracts');
  const classChoiceSession=verified.classChoiceSession,classChoicePrepared=classChoiceSession.prepared,classChoiceRehearsal={...classChoicePrepared.summary,matched:0,pending:0,declined:0,eraPending:0,levelScenarios:0,prerequisiteScenarios:0,syntheticOnly:true};
  for(const action of ['classProgression','optionalFeatureOwner','prerequisiteAndChoice'])assert((classChoicePrepared.summary.byAction[action]||0)===(contractWorkQueue.summary.byAction[action]||0),'functionalClassChoiceRehearsalMismatch');
  // Independent truth table over original raw groups, not the compiled AST.
  function expectedPrerequisite(raw,facts){
   const any=xs=>xs.includes('satisfied')?'satisfied':xs.every(x=>x==='notSatisfied')?'notSatisfied':'indeterminate';
   const all=xs=>xs.includes('notSatisfied')?'notSatisfied':xs.every(x=>x==='satisfied')?'satisfied':'indeterminate';
   const compare=(x,n,max)=>Number.isSafeInteger(x)&&Number.isSafeInteger(n)&&n>=1&&n<=max?(x>=n?'satisfied':'notSatisfied'):'indeterminate';
   if(!Array.isArray(raw)||!raw.length)return 'indeterminate';
   return any(raw.map(group=>!group||typeof group!=='object'||Array.isArray(group)||!Object.keys(group).length?'indeterminate':all(Object.entries(group).map(([k,v])=>{
    if(k==='level')return compare(facts.characterLevel,v,20);
    if(k==='ability'&&Array.isArray(v)&&v.length)return any(v.map(a=>!a||typeof a!=='object'||Array.isArray(a)||!Object.keys(a).length||!Object.entries(a).every(([key,n])=>['str','dex','con','int','wis','cha'].includes(key)&&Number.isSafeInteger(n)&&n>=1&&n<=30)?'indeterminate':all(Object.entries(a).map(([key,n])=>compare(facts.abilities?.[key.toUpperCase()],n,30)))));
    const flag={spellcasting:'canCastSpell',spellcasting2020:'hasSpellcastingOrPactMagicFeature',spellcastingFeature:'hasSpellcastingFeature'}[k];
    return v===true&&flag&&typeof facts.flags?.[flag]==='boolean'?(facts.flags[flag]?'satisfied':'notSatisfied'):'indeterminate';
   }))));
  }
  const cases=[{}, {characterLevel:1,abilities:{STR:8,DEX:8,CON:8,INT:8,WIS:8,CHA:8},flags:{canCastSpell:false,hasSpellcastingOrPactMagicFeature:false,hasSpellcastingFeature:false}}, {characterLevel:20,abilities:{STR:30,DEX:30,CON:30,INT:30,WIS:30,CHA:30},flags:{canCastSpell:true,hasSpellcastingOrPactMagicFeature:true,hasSpellcastingFeature:true}}];
  let choiceKey,choiceDoc;
  for(const owner of classChoicePrepared.owners.slice().sort((a,b)=>a.coordinate.localeCompare(b.coordinate)))for(const f of owner.fields){
   const [origin,path,kind,index]=JSON.parse(f.witness.coordinate),key=JSON.stringify([origin,path]);
   if(choiceKey!==key){choiceKey=key;choiceDoc=(origin==='main'?main:brew).readJson(path);}
   const raw=choiceDoc[kind][index];assert(digest(raw)===f.witness.inputFingerprint,'functionalClassChoiceRehearsalMismatch');
   const value=f.witness.path.split('/').slice(1).reduce((v,k)=>v[k],raw);assert(digest(value)===f.rawFingerprint,'functionalClassChoiceRehearsalMismatch');
   const rulesEra=['2014','2024'].includes(owner.rulesEra)?owner.rulesEra:'2014';
   const request={schemaVersion:'dnd-upstream-class-choice-request.v1',contextFingerprint:classChoicePrepared.fingerprint,ownerId:owner.ownerId,path:f.path,rulesEra,operation:'lookup'};
   const review={fieldFingerprint:f.fingerprint,rulesEra,scope:'lookup',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic context',ruleReference:'fixture-only'};
   const result=classChoiceSession.evaluate({...request,review});
   if(f.status!=='literalVerified'){assert(result.reason==='fieldEvidencePending','functionalClassChoiceRehearsalMismatch');classChoiceRehearsal.pending++;continue;}
   if(owner.rulesEra!==rulesEra){assert(result.reason==='ownerEditionMismatch','functionalClassChoiceRehearsalMismatch');classChoiceRehearsal.eraPending++;continue;}
   assert(result.status==='contextSatisfied'&&result.grantAuthorized===false&&result.selectionAuthorized===false&&result.writeAuthorized===false&&classChoiceSession.evaluate(request).reason==='editionReviewPending'&&classChoiceSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalClassChoiceRehearsalMismatch');
   classChoiceRehearsal.matched++;classChoiceRehearsal.declined++;
   const p=result.result;
   if(p.kind==='boundedPrerequisite'){
    for(const facts of cases){
     const actual=classChoiceSession.evaluate({...request,operation:'prerequisite',facts,review:{...review,scope:'prerequisite'}});
     assert(actual.result.eligibility===expectedPrerequisite(value,facts)&&actual.eligibilityAuthorized===false,'functionalClassChoicePrerequisiteMismatch');classChoiceRehearsal.prerequisiteScenarios++;
    }
   }else if(p.kind==='optionalSelectorSchedule'){
    for(let level=1;level<=20;level++){
     const rawSchedule=value.progression,expected=Array.isArray(rawSchedule)?rawSchedule[level-1]:Object.hasOwn(rawSchedule,'*')?rawSchedule['*']:rawSchedule[String(level)];
     const actual=classChoiceSession.evaluate({...request,operation:'level',level,review:{...review,scope:'level'}});
     assert(expected===undefined?actual.reason==='scheduleLevelPending':actual.status==='contextSatisfied'&&actual.result.count===expected,'functionalClassChoiceScheduleMismatch');classChoiceRehearsal.levelScenarios++;
    }
   }else{
    if(p.kind==='declaredFeatureOwner')assert(p.level===Number(value),'functionalClassChoiceRehearsalMismatch');
    for(const level of [p.level,p.level===20?19:p.level+1]){
     const actual=classChoiceSession.evaluate({...request,operation:'level',level,review:{...review,scope:'level'}});
     assert(actual.status===(level===p.level?'contextSatisfied':'contextNotSatisfied')&&actual.grantAuthorized===false,'functionalClassChoiceRehearsalMismatch');classChoiceRehearsal.levelScenarios++;
    }
   }
  }
  assert(classChoiceRehearsal.matched+classChoiceRehearsal.eraPending===classChoicePrepared.summary.literalVerified&&classChoiceRehearsal.pending===classChoicePrepared.summary.fieldPending,'functionalClassChoiceRehearsalMismatch');
  observe('originGrantContracts');
  const originGrantSession=verified.originGrantSession,originGrantPrepared=originGrantSession.prepared,originGrantRehearsal={...originGrantPrepared.summary,matched:0,pending:0,declined:0,eraPending:0,selectionScenarios:0,levelScenarios:0,syntheticOnly:true};
  for(const action of ['originChoiceAndGrant','featureGrant'])assert((originGrantPrepared.summary.byAction[action]||0)===(contractWorkQueue.summary.byAction[action]||0),'functionalOriginGrantRehearsalMismatch');
  let originGrantPath,originGrantDoc;
  for(const owner of originGrantPrepared.owners.slice().sort((a,b)=>a.coordinate.localeCompare(b.coordinate))){
   const [origin,path,kind,index]=JSON.parse(owner.coordinate);
   assert(origin==='homebrew','functionalOriginGrantRehearsalMismatch');
   if(originGrantPath!==path){originGrantPath=path;originGrantDoc=brew.readJson(path);}
   const raw=originGrantDoc[kind][index];assert(digest(raw)===owner.inputFingerprint,'functionalOriginGrantRehearsalMismatch');
   for(const f of owner.fields){
    const value=f.path.split('/').slice(1).reduce((v,k)=>v[k],raw);assert(digest(value)===f.rawFingerprint,'functionalOriginGrantRehearsalMismatch');
    const rulesEra=['2014','2024'].includes(owner.rulesEra)?owner.rulesEra:'2014';
    const request={schemaVersion:'dnd-upstream-origin-grant-request.v1',contextFingerprint:originGrantPrepared.fingerprint,ownerId:owner.ownerId,path:f.path,rulesEra,operation:'lookup'};
    const review={fieldFingerprint:f.fingerprint,rulesEra,scope:'lookup',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic declaration',ruleReference:'fixture-only'};
    const result=originGrantSession.evaluate({...request,review});
    if(f.status!=='literalVerified'){assert(result.reason==='fieldEvidencePending','functionalOriginGrantRehearsalMismatch');originGrantRehearsal.pending++;continue;}
    if(owner.rulesEra!==rulesEra){assert(result.reason==='ownerEditionMismatch','functionalOriginGrantRehearsalMismatch');originGrantRehearsal.eraPending++;continue;}
    assert(result.status==='contextSatisfied'&&result.grantAuthorized===false&&result.selectionAuthorized===false&&result.writeAuthorized===false&&originGrantSession.evaluate(request).reason==='editionReviewPending'&&originGrantSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalOriginGrantRehearsalMismatch');
    originGrantRehearsal.matched++;originGrantRehearsal.declined++;
    const p=result.result;
    if(p.kind==='literalOriginField')assert(digest(p.value)===digest(value),'functionalOriginGrantRehearsalMismatch');
    else if(p.kind==='weightedAbilityDeclaration')assert(digest(p.options)===digest(value.choose.weighted.from)&&digest(p.weights)===digest(value.choose.weighted.weights),'functionalOriginGrantRehearsalMismatch');
    else if(p.kind==='literalGrantSchedule'){
     for(let level=1;level<=20;level++){
      const s=value.progression,expected=Array.isArray(s)?s[level-1]:Object.hasOwn(s,'*')?s['*']:s[String(level)];
      const actual=originGrantSession.evaluate({...request,operation:'level',level,review:{...review,scope:'level'}});
      assert(expected===undefined?actual.reason==='scheduleLevelPending':actual.status==='contextSatisfied'&&actual.result.count===expected,'functionalOriginGrantScheduleMismatch');originGrantRehearsal.levelScenarios++;
     }
    }else{
     const c=value.choose;
     if(p.kind==='finiteAbilityAlternative'){
      assert(p.max===(value.max??20)&&digest(p.fixed)===digest(Object.entries(value).filter(([k])=>['str','dex','con','int','wis','cha'].includes(k)).map(([ability,amount])=>({ability,amount}))),'functionalOriginGrantRehearsalMismatch');
      if(c)assert(p.choice.amount===(c.amount??1),'functionalOriginGrantRehearsalMismatch');
     }else assert(digest(p.fixed)===digest(Object.keys(value).filter(k=>value[k]===true)),'functionalOriginGrantRehearsalMismatch');
     if(c)assert(digest(p.choice.options)===digest(c.from)&&p.choice.count===(c.count??1),'functionalOriginGrantRehearsalMismatch');
     const selected=c?c.from.slice(0,c.count??1):[];
     const q={...request,operation:'selection',review:{...review,scope:'selection'},selected};
     assert(originGrantSession.evaluate(q).status==='contextSatisfied'&&originGrantSession.evaluate({...q,selected:[...selected,'invalid-fixture-option']}).status==='contextNotSatisfied','functionalOriginGrantSelectionMismatch');
     originGrantRehearsal.selectionScenarios+=2;
    }
   }
  }
  assert(originGrantRehearsal.matched+originGrantRehearsal.eraPending===originGrantPrepared.summary.literalVerified&&originGrantRehearsal.pending===originGrantPrepared.summary.fieldPending,'functionalOriginGrantRehearsalMismatch');
  observe('qualifiedReferenceContracts');
  const qualifiedReferenceSession=verified.qualifiedReferenceSession,qualifiedPrepared=qualifiedReferenceSession.prepared,qualifiedReferenceRehearsal={...qualifiedPrepared.summary,matched:0,pending:0,declined:0,syntheticOnly:true};
  assert(qualifiedPrepared.summary.obligations===(contractWorkQueue.summary.byAction.qualifiedReference||0),'functionalQualifiedReferenceRehearsalMismatch');
  const qualifiedOutputs=new Map(),collectionLedger=new Map();
  for(const l of manifest.ledger){
   collectionLedger.set(l.coordinate,l);
   for(const o of l.outputs)qualifiedOutputs.set(o.id,{coordinate:l.coordinate,inputFingerprint:l.inputFingerprint,outputFingerprint:o.fingerprint});
  }
  for(const owner of qualifiedPrepared.owners){
   const source=qualifiedOutputs.get(owner.ownerId);
   assert(source&&source.coordinate===owner.coordinate&&source.inputFingerprint===owner.inputFingerprint&&source.outputFingerprint===owner.outputFingerprint,'functionalQualifiedReferenceRehearsalMismatch');
   for(const e of owner.edges){
    const rulesEra=['2014','2024'].includes(owner.rulesEra)?owner.rulesEra:'2014';
    const request={schemaVersion:'dnd-upstream-qualified-reference-request.v1',contextFingerprint:qualifiedPrepared.fingerprint,edgeFingerprint:e.fingerprint,rulesEra};
    const review={edgeFingerprint:e.fingerprint,rulesEra,scope:'literalReferenceIdentityOnly',ownerOutputFingerprint:owner.outputFingerprint,endpointOutputFingerprint:e.endpoint?.outputFingerprint??null,compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic identity query',ruleReference:'fixture-only'};
    const result=qualifiedReferenceSession.evaluate({...request,review});
    if(e.status==='identityLookupReady'){
     const target=qualifiedOutputs.get(e.endpoint.id);
     assert(target&&target.coordinate===e.endpoint.coordinate&&target.inputFingerprint===e.endpoint.inputFingerprint&&target.outputFingerprint===e.endpoint.outputFingerprint&&e.endpoint.rulesEra===owner.rulesEra&&e.endpoint.derived===false&&e.endpoint.type==='canonical','functionalQualifiedReferenceRehearsalMismatch');
     assert(result.status==='contextSatisfied'&&digest(result.result.endpoint)===digest(e.endpoint)&&result.dependencyClosureAuthorized===false&&result.writeAuthorized===false&&qualifiedReferenceSession.evaluate(request).reason==='editionReviewPending'&&qualifiedReferenceSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalQualifiedReferenceRehearsalMismatch');
     qualifiedReferenceRehearsal.matched++;qualifiedReferenceRehearsal.declined++;
    }else{assert(result.status==='contextPending'&&result.reason===e.status,'functionalQualifiedReferenceRehearsalMismatch');qualifiedReferenceRehearsal.pending++;}
   }
  }
  assert(qualifiedReferenceRehearsal.matched===(qualifiedPrepared.summary.byStatus.identityLookupReady||0)&&qualifiedReferenceRehearsal.matched+qualifiedReferenceRehearsal.pending===qualifiedPrepared.summary.edges,'functionalQualifiedReferenceRehearsalMismatch');
  observe('collectionContracts');
  const collectionSession=verified.collectionSession,collectionPrepared=collectionSession.prepared,collectionRehearsal={...collectionPrepared.summary,matched:0,pending:0,declined:0,syntheticOnly:true};
  for(const action of ['qualifiedDefinition','includeCollection'])assert(collectionPrepared.summary.byAction[action]===(contractWorkQueue.summary.byAction[action]||0),'functionalCollectionRehearsalMismatch');
  const collectionRecords=new Map(collectionPrepared.collections.map(c=>[c.fingerprint,c]));
  for(const record of collectionPrepared.records){
   const owner=qualifiedOutputs.get(record.ownerId);
   assert(owner&&owner.coordinate===record.coordinate&&owner.outputFingerprint===record.ownerOutputFingerprint&&owner.inputFingerprint===record.inputFingerprint,'functionalCollectionRehearsalMismatch');
   const rulesEra=['2014','2024'].includes(record.rulesEra)?record.rulesEra:'2014';
   const request={schemaVersion:'dnd-upstream-collection-request.v1',contextFingerprint:collectionPrepared.fingerprint,recordFingerprint:record.fingerprint,rulesEra};
   if(record.status==='collectionLookupReady'){
    const review={recordFingerprint:record.fingerprint,ownerOutputFingerprint:record.ownerOutputFingerprint,rulesEra,scope:'collectionIdentityLookupOnly',collectionFingerprints:record.collectionFingerprints,compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic collection lookup',ruleReference:'fixture-only'};
    const result=collectionSession.evaluate({...request,review});
    assert(result.status==='contextSatisfied'&&result.mergeAuthorized===false&&result.dependencyClosureAuthorized===false&&result.writeAuthorized===false&&collectionSession.evaluate(request).reason==='editionReviewPending'&&collectionSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalCollectionRehearsalMismatch');
    assert(result.result.collections.length===record.collectionFingerprints.length,'functionalCollectionRehearsalMismatch');
    for(const [index,c] of result.result.collections.entries()){
     assert(digest(c)===digest(collectionRecords.get(record.collectionFingerprints[index]))&&c.action===record.action&&c.ownerEra===record.rulesEra,'functionalCollectionRehearsalMismatch');
     for(const w of c.witnesses){
      const l=collectionLedger.get(w.coordinate);
      const o=c.action==='qualifiedDefinition'?l?.referenceOutput:l?.outputs.find(o=>o.id===w.id);
      assert(l&&o&&l.inputFingerprint===w.inputFingerprint&&o.id===w.id&&o.fingerprint===w.outputFingerprint&&(c.action==='qualifiedDefinition'?o.usage==='definitionSupport':w.targetEra===record.rulesEra),'functionalCollectionRehearsalMismatch');
     }
    }
    collectionRehearsal.matched++;collectionRehearsal.declined++;
   }else{
    assert(collectionSession.evaluate(request).reason==='collectionEvidenceIncomplete','functionalCollectionRehearsalMismatch');collectionRehearsal.pending++;
   }
  }
  assert(collectionRehearsal.matched===collectionPrepared.summary.byStatus.collectionLookupReady&&collectionRehearsal.matched+collectionRehearsal.pending===collectionPrepared.summary.outputRecords,'functionalCollectionRehearsalMismatch');
  observe('publicationAccessContracts');
  const publicationAccessSession=verified.publicationAccessSession,publicationAccessPrepared=publicationAccessSession.prepared,publicationAccessRehearsal={...publicationAccessPrepared.summary,matched:0,pending:0,editionPending:0,declined:0,syntheticOnly:true};
  for(const action of ['publicationRelationship','spellAccessAndChoice'])assert(publicationAccessPrepared.summary.byAction[action]===(contractWorkQueue.summary.byAction[action]||0),'functionalPublicationAccessRehearsalMismatch');
  for(const record of publicationAccessPrepared.records){
   const owner=qualifiedOutputs.get(record.ownerId);
   assert(owner&&owner.coordinate===record.coordinate&&owner.inputFingerprint===record.inputFingerprint&&owner.outputFingerprint===record.ownerOutputFingerprint,'functionalPublicationAccessRehearsalMismatch');
   for(const field of record.fields){
    const rulesEra=['2014','2024'].includes(record.rulesEra)?record.rulesEra:'2014';
    const request={schemaVersion:'dnd-upstream-publication-access-request.v1',contextFingerprint:publicationAccessPrepared.fingerprint,fieldFingerprint:field.fingerprint,rulesEra};
    const review={fieldFingerprint:field.fingerprint,ownerOutputFingerprint:record.ownerOutputFingerprint,projectionFingerprint:digest(field.projection??null),rulesEra,scope:'declarationLookupOnly',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic declaration query',ruleReference:'fixture-only'};
    const result=publicationAccessSession.evaluate({...request,review});
    if(field.status!=='lookupReady'){assert(result.reason==='declarationPending','functionalPublicationAccessRehearsalMismatch');publicationAccessRehearsal.pending++;continue;}
    if(record.rulesEra!==rulesEra){assert(result.reason==='ownerEditionMismatch','functionalPublicationAccessRehearsalMismatch');publicationAccessRehearsal.editionPending++;continue;}
    assert(result.status==='contextSatisfied'&&digest(result.result)===digest(field.projection)&&result.aliasAuthorized===false&&result.precedenceAuthorized===false&&result.grantAuthorized===false&&result.writeAuthorized===false&&publicationAccessSession.evaluate(request).reason==='editionReviewPending'&&publicationAccessSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalPublicationAccessRehearsalMismatch');
    const endpoint=field.projection.endpoint;
    if(endpoint){
     const target=qualifiedOutputs.get(endpoint.id);
     assert(target&&target.coordinate===endpoint.coordinate&&target.inputFingerprint===endpoint.inputFingerprint&&target.outputFingerprint===endpoint.outputFingerprint&&endpoint.rulesEra===record.rulesEra,'functionalPublicationAccessRehearsalMismatch');
    }
    if(field.projection.type==='literalPublicationCitation'){
     const v={source:field.projection.sourceCode,...(Object.hasOwn(field.projection,'page')?{page:field.projection.page}:{})};
     assert(digest(v)===field.rawFingerprint&&field.projection.publicationIdentity==='notEstablished','functionalPublicationAccessRehearsalMismatch');
    }
    publicationAccessRehearsal.matched++;publicationAccessRehearsal.declined++;
   }
  }
  assert(publicationAccessRehearsal.matched+publicationAccessRehearsal.pending+publicationAccessRehearsal.editionPending===publicationAccessPrepared.summary.fields,'functionalPublicationAccessRehearsalMismatch');
  observe('residualContracts');
  const residualContractSession=verified.residualContractSession,residualContractPrepared=residualContractSession.prepared,residualContractRehearsal={...residualContractPrepared.summary,matched:0,pending:0,declined:0,contextNotSatisfied:0,syntheticOnly:true};
  for(const action of ['crossOwnerGrant','itemIdentityMigration','itemConversion','conversionDiagnostic','itemTypeDefinition']){
   const expected=contractWorkQueue.rows.filter(r=>r.status==='partialReview').reduce((n,r)=>n+r.work.filter(w=>w.action===action).length,0);
   assert((residualContractPrepared.summary.byAction[action]||0)===expected,'functionalResidualContractRehearsalMismatch');
  }
  for(const record of residualContractPrepared.records){
   const owner=qualifiedOutputs.get(record.ownerId);
   assert(owner&&owner.coordinate===record.coordinate&&owner.inputFingerprint===record.inputFingerprint&&owner.outputFingerprint===record.ownerOutputFingerprint,'functionalResidualContractRehearsalMismatch');
   for(const field of record.fields){
    const rulesEra=['2014','2024'].includes(record.rulesEra)?record.rulesEra:'2014';
    const request={schemaVersion:'dnd-upstream-residual-contract-request.v1',contextFingerprint:residualContractPrepared.fingerprint,fieldFingerprint:field.fingerprint,rulesEra};
    const review={fieldFingerprint:field.fingerprint,ownerOutputFingerprint:record.ownerOutputFingerprint,projectionFingerprint:digest(field.projection??null),rulesEra,scope:'residualEvidenceLookupOnly',compatible:true,reviewer:'disposable-ci-fixture',reason:'synthetic residual query',ruleReference:'fixture-only'};
    if(field.status!=='lookupReady'||record.rulesEra!==rulesEra){
     assert(residualContractSession.evaluate({...request,review}).status==='contextPending','functionalResidualContractRehearsalMismatch');residualContractRehearsal.pending++;continue;
    }
    assert(residualContractSession.evaluate(request).reason==='editionReviewPending'&&residualContractSession.evaluate({...request,review:{...review,compatible:false}}).reason==='editionDeclined','functionalResidualContractRehearsalMismatch');
    residualContractRehearsal.declined++;
    const p=field.projection;
    let classContext;
    if(p.type==='crossOwnerDeclaration'){
     for(const endpoint of [p.feature,p.originalOwner,p.declaringOwner]){
      const target=qualifiedOutputs.get(endpoint.id);
      assert(target&&target.coordinate===endpoint.coordinate&&target.inputFingerprint===endpoint.inputFingerprint&&target.outputFingerprint===endpoint.outputFingerprint,'functionalResidualContractRehearsalMismatch');
     }
     assert(residualContractSession.evaluate({...request,review}).reason==='classContextRequired','functionalResidualContractRehearsalMismatch');
     classContext={instanceId:'fixture',classInventoryComplete:true,classInstances:[{instanceId:'fixture',classId:p.classId,rulesEra,level:p.level,...(p.recipientKind==='subclass'?{subclassId:p.recipientId}:{})}]};
     const absent=residualContractSession.evaluate({...request,review,classContext:{...classContext,classInstances:[]}});
     assert(absent.status!=='contextSatisfied','functionalResidualContractRehearsalMismatch');
    }else if(p.type==='literalCustomTypeDefinition'){
     const l=collectionLedger.get(p.endpoint.coordinate);
     assert(l?.referenceOutput?.id===p.endpoint.id&&l.referenceOutput.usage==='definitionSupport'&&l.referenceOutput.fingerprint===p.endpoint.outputFingerprint&&l.inputFingerprint===p.endpoint.inputFingerprint,'functionalResidualContractRehearsalMismatch');
    }else assert(p.type==='unappliedIdentityProposal'&&p.from.id===record.ownerId&&!qualifiedOutputs.has(p.target.id),'functionalResidualContractRehearsalMismatch');
    const result=residualContractSession.evaluate({...request,review,...(classContext?{classContext}:{})});
    assert(result.grantAuthorized===false&&result.migrationAuthorized===false&&result.diagnosticClosureAuthorized===false&&result.writeAuthorized===false,'functionalResidualContractRehearsalMismatch');
    if(result.status==='contextSatisfied'){assert(digest(result.result)===digest(p),'functionalResidualContractRehearsalMismatch');residualContractRehearsal.matched++;}
    else if(result.status==='contextPending')residualContractRehearsal.pending++;
    else residualContractRehearsal.contextNotSatisfied++;
   }
  }
  assert(residualContractRehearsal.matched+residualContractRehearsal.pending+residualContractRehearsal.contextNotSatisfied===residualContractPrepared.summary.fields,'functionalResidualContractRehearsalMismatch');
  observe('contractCoverage');
  const contractCoverage=require('./functional-contract-coverage').buildContractCoverage(contractWorkQueue,verified,referenceContractReconciliation);
  const obligationIndex=new Map(contractWorkQueue.rows.map(r=>[r.coordinate,r]));
  for(const record of contractCoverage.records){
   const r=obligationIndex.get(record.coordinate),work=r?.work.find(w=>w.diagnostic===record.diagnostic);
   assert(r&&work&&work.action===record.action&&work.groupId===record.groupId&&work.owner===record.owner&&r.inputFingerprint===record.inputFingerprint&&r.ledgerFingerprint===record.ledgerFingerprint&&record.semanticClosure==='notEstablished'&&record.runtimeEligible===false,'functionalContractCoverageRehearsalMismatch');
   const expected=r.referenceOutput?[r.referenceOutput]:r.outputs;
   assert(record.outputs.length===expected.length&&record.outputs.every((o,n)=>o.id===expected[n].id&&o.outputFingerprint===expected[n].fingerprint),'functionalContractCoverageRehearsalMismatch');
  }
  assert(contractCoverage.summary.obligations===contractWorkQueue.summary.obligations&&contractCoverage.summary.semanticClosureEstablished===0&&contractCoverage.approval===false&&contractCoverage.runtimeEligible===false,'functionalContractCoverageRehearsalMismatch');
  observe('initialCatalogContract');
  const {buildInitialCatalogContract,publicInitialCatalogSummary}=require('./functional-initial-catalog-contract');
  const candidate=buildInitialCatalogContract(plan,manifest,auxiliary,verified.dependencies,pendingConsultation,unattributedEvidence);
  assert(candidate.inventory.observedEvidence.verifiedUnattributedEvidenceRows===unattributedEvidence.summary.rows&&candidate.inventory.observedEvidence.privatelyAccountedRows+candidate.inventory.observedEvidence.excludedRows+candidate.inventory.observedEvidence.namedSourcePendingRows===manifest.ledger.length,'functionalInitialCatalogObservedCoverageMismatch');
  assert(candidate.inventory.consultation.verifiedPendingConsultationRows===pendingMaterialization.rows&&candidate.inventory.consultation.remainingSelectedRows===0,'functionalInitialCatalogConsultationCoverageMismatch');
  assert(candidate.readiness.status==='blocked'&&candidate.runtimeEligible===false&&candidate.inventory.canonicalItems===readback.items&&candidate.inventory.referenceRecords===readback.references,'functionalRehearsalInitialCatalogMismatch');
  const {buildReviewReadiness,publicReviewReadinessSummary}=require('./functional-review-readiness');
  const readiness=buildReviewReadiness(brew,inventory,draft,selection,plan,manifest,candidate);
  assert(readiness.summary.homebrew.approvedSources===approved.reviewSummary.approved&&readiness.summary.homebrew.identityPendingSources===approved.reviewSummary.identityPending&&readiness.summary.syntheticDecisions===approved.reviewSummary.approved,'functionalRehearsalReviewReadinessMismatch');
  const {buildClosurePlan,publicClosurePlanSummary}=require('./functional-closure-plan');
  const closurePlan=buildClosurePlan(plan,manifest,{contract:candidate,readiness,scopeQueue,attribution:attributionUnapproved,obligations:specialistObligations});
  assert(closurePlan.summary.physicalRows.pending===scopeQueue.summary.pending&&closurePlan.summary.attribution.pending===attributionUnapproved.summary.pendingAttributionWork&&closurePlan.transition.gate19A==='blocked'&&closurePlan.runtimeEligible===false,'functionalRehearsalClosurePlanMismatch');
  console.log(JSON.stringify({phase:'completed',scope:'disposableMainAndBrewCreatureOriginClassFeatureItemSpellSourcesReviewOnly',ownerScope:{target:owner.ownerScope.target,sourceCounts:owner.scope.counts,brewReview:approved.reviewSummary,privateComposition,batch:batch.summary,mainDependencyBatch:dependentBatch.summary,multiSourceBatch:multiBatch.summary,dependencyClosureBatch:closureBatch.summary,partialIndexBatch:partialBatch.summary,classScaleBatch:classScaleBatch.summary,creatureScaleBatch:creatureScaleBatch.summary,itemScaleBatch:itemScaleBatch.summary,featureSpellScaleBatch:featureSpellScaleBatch.summary,classExpansionBatch:classExpansionBatch.summary,reviewQueue:reviewQueue.summary,dependencyProposal:dependencyProposal.summary,multiSourceProposal:multiSourceProposal.summary,standaloneWaves:standaloneWaves.summary,standaloneWaveResult,physicalRecovery:{candidates:recovered.length,multiDeclarationCandidates:recovered.filter(c=>c.fileDeclarationCount>1).length,isolatedCandidates:isolatedPhysical.length,isolatedSyntheticReviewSources:isolatedPhysical.length,syntheticReviewSources:physicalBatch.length,rootRows:physicalBudget}},summary,readback,directContextRehearsal,conditionalSourceRehearsal,directDeclarationShapes,directOptionShapes,alternativeSpellContextRehearsal,alternativeSpellPolicyRehearsal,selectorContextRehearsal,editionReview:{...editionSession.prepared.worksheet.summary,disposition:editionSynthetic.summary,syntheticOnly:true},identityReconciliation:identityReconciliation.summary,sourceIdentityEvidence:sourceIdentityEvidence.summary,identityReferenceReview:{...identityDisposition.summary,syntheticOnly:true},identityDecisionGuide:identityDecisionGuide.summary,scopeDecisionMatrix:{...matrixSynthetic.summary,syntheticOnly:true},pendingMaterialization,pendingConsultation:require('./functional-pending-consultation').publicPendingConsultationSummary(pendingConsultation),persistedConsultation:persistedConsultation??null,auxiliary:{inventory:auxiliaryWorksheet.counts,syntheticDisposition:auxiliary.summary},initialCatalog:publicInitialCatalogSummary(candidate),reviewReadiness:publicReviewReadinessSummary(readiness),residual:residual.summary,scopeQueue:scopeQueue.summary,attribution:attribution.summary,neutralSupport:neutralSupport.summary,neutralDisposition:neutralDisposition.summary,neutralBatchEvidence,neutralReviewGuide:neutralReviewGuide.summary,unattributedEvidence:unattributedEvidence.summary,residualReview:residualReview.summary,residualDisposition:{...residualDisposition.summary,syntheticOnly:true},attributionDisposition:{unapproved:{summary:attributionUnapproved.summary,gate:attributionUnapproved.gate},synthetic:{summary:attributionSynthetic.summary,gate:attributionSynthetic.gate,syntheticOnly:true}},attributionWorkQueue:{unapproved:workUnapproved.queue.summary,synthetic:{...workSynthetic.queue.summary,syntheticOnly:true}},attributionSpecialistInputs:{unapproved:specialistUnapproved.specialistInputs.summary,synthetic:{...specialistSynthetic.specialistInputs.summary,syntheticOnly:true}},mainFileIndexEvidence:{...mainFileIndexEvidence.summary,syntheticOnly:true},mainMetadataEvidence:{...mainMetadataEvidence.summary,syntheticOnly:true},brewIndexEvidence:{...brewIndexEvidence.summary,syntheticOnly:true},brewSharedDeclarationEvidence:{...brewSharedDeclarationEvidence.summary,syntheticOnly:true},mainLookupEvidence:{...mainLookupEvidence.summary,syntheticOnly:true},mainNavigationEvidence:{...mainNavigationEvidence.summary,syntheticOnly:true},brewMetadataEvidence:{...brewMetadataEvidence.summary,syntheticOnly:true},mechanicalSupportEvidence:{...mechanicalSupportEvidence.summary,syntheticOnly:true},mechanicalTableRehearsal,creatureFeatureRehearsal,creatureCompositionRehearsal,crRehearsal,creatureEstimateRehearsal,linkedLootReview:{...lootSynthetic.summary,syntheticOnly:true},linkedLootContextRehearsal,mechanicalContractRehearsal,contractWorkQueue:contractWorkQueue.summary,crossFileOptionalOwners:readback.crossFileOptionalOwners,deckCardRehearsal,itemGroupRehearsal,rewardSpellRehearsal,referenceRuleRehearsal,referenceContractReconciliation:referenceContractReconciliation.summary,itemMechanicalRehearsal,derivedCreatureRehearsal,classChoiceRehearsal,originGrantRehearsal,qualifiedReferenceRehearsal,collectionRehearsal,publicationAccessRehearsal,residualContractRehearsal,contractCoverage:contractCoverage.summary,specialistCoverage:{...specialistCoverage.summary,syntheticOnly:true},specialistObligations:{...specialistObligations.summary,syntheticOnly:true},attributionExecution:{...attributionExecution.summary,syntheticOnly:true},closurePlan:{...publicClosurePlanSummary(closurePlan),syntheticOnly:true},executionPackages:{...executionPackages.summary,syntheticPriorOnly:true},reproduction:reproduction?{files:reproduction.files,bytes:reproduction.bytes,identicalBytes:reproduction.identicalBytes,rawReportVerified:!!reproduction.rawDependencies,fingerprint:reproduction.fingerprint}:null,complete:false,runtimeEligible:false}));
  // Staging failures must be visible to CI, but known coverage gaps are
  // reported rather than asserting a false completion gate.
  assert(manifest.validation.status==='stagingValid'&&readback.items>0&&readback.references>0,'functionalRehearsalStagingBlocked');
  assert((summary.byOrigin.homebrew.convertedReview||0)>0&&(summary.coverage.byFamily.homebrew.metadata?.referenceOutputs||0)>0,'functionalRehearsalBrewCoverageMissing');
 }catch(e){
  console.error(JSON.stringify({phase,error:typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalRehearsalUnexpectedError',complete:false,runtimeEligible:false}));
  process.exitCode=1;
 }finally{
  timing('cleanup');
  fs.rmSync(temp,{recursive:true,force:true});
  const cpu=process.cpuUsage(totalCpu);
  console.log(JSON.stringify({metric:'functionalTotalTiming',elapsedMs:Number((process.hrtime.bigint()-totalStart)/1000000n),cpuMs:Math.round((cpu.user+cpu.system)/1000),maxRssKiB:process.resourceUsage().maxRSS}));
 }
}
module.exports={summarizeRuns,summarizeLedger,verifyPrivateReadback};
if(require.main===module)main(process.argv.slice(2));
