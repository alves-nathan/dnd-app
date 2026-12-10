'use strict';
// Private review worksheet and explicit authorization, never automatic approval.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {digest}=require('./integrated-review');
const {openSnapshot,buildInventory}=require('./inventory');
const {verifyPinnedInputs,selectFunctionalCorpus}=require('./functional-corpus');
const {inspectHomebrewSources,buildHomebrewReviewBindings,inspectAndBindHomebrewSources,inspectAndBindHomebrewTransition}=require('./functional-homebrew-review');
const {buildDecisionTemplate,decisionBindingMatches,composeStandaloneWaveDecisions}=require('./functional-homebrew-review-decisions');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
function context(snapshot,inventory,draft,selection){
 assert(snapshot.commit===draft.commits.homebrew&&digest(inventory.commits)===digest({main:draft.commits.main,homebrew:draft.commits.homebrew})&&digest(inventory)===draft.bindings.inventory,'functionalReviewInventoryMismatch');
 const scope=selectFunctionalCorpus(draft,selection),decisions=new Map(scope.sources.map(s=>[s.id,s.decision?.disposition??null]));
 return {scope,decisions};
}
function buildWorksheet(draft,scope,inspected){
 const candidates=[...inspected.values()].sort((a,b)=>a.selectionId<b.selectionId?-1:a.selectionId>b.selectionId?1:0);
 const counts={selected:candidates.length,reviewRequired:candidates.filter(c=>c.status==='reviewRequired').length,identityPending:candidates.filter(c=>c.status==='identityPending').length};
 return seal({schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits:draft.commits,corpusFingerprint:draft.fingerprint,scopeFingerprint:scope.fingerprint,candidates,counts,activation:'review-required',executable:false});
}
function prepareReview(snapshot,inventory,draft,selection){
 const {scope,decisions}=context(snapshot,inventory,draft,selection);
 const worksheet=buildWorksheet(draft,scope,inspectHomebrewSources(snapshot,inventory,draft.commits,decisions));
 // Entries start unapproved. Edition hint is not an editorial classification.
 const decisionsTemplate=buildDecisionTemplate(draft,worksheet);
 return {worksheet,decisionsTemplate};
}
// Readiness still independently rebuilds scope, worksheet and approval bindings
// from the snapshot, but does not inspect the same source declarations twice.
function prepareReviewReadinessInputs(snapshot,inventory,draft,selection){
 const {scope,decisions}=context(snapshot,inventory,draft,selection);
 const {candidates,bindings}=inspectAndBindHomebrewSources(snapshot,inventory,draft.commits,decisions,selection.homebrewReviewDecisions??[]);
 return {scope,worksheet:buildWorksheet(draft,scope,candidates),bindings};
}
function validateReviewDecisions(worksheet,template,decisionsDoc){
 assert(decisionsDoc?.schemaVersion==='dnd-upstream-functional-review-decisions.v1'&&decisionsDoc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(decisionsDoc.decisions),'functionalReviewDecisionsInvalid');
 const allowed=new Map(template.decisions.map(d=>[d.sourceId,d])),seen=new Set(),approved=[];
 for(const d of decisionsDoc.decisions){
  const expected=allowed.get(d?.sourceId);
  assert(decisionBindingMatches(d,expected)&&!seen.has(d.sourceId),'functionalReviewDecisionBindingMismatch');
  seen.add(d.sourceId);
  if(d.approved)approved.push(d);
 }
 approved.sort((a,b)=>a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0);
 return approved;
}
function reviewResult(selection,scope,worksheet,approved,bindings){
 return {selection:{...selection,homebrewReviewDecisions:approved},reviewSummary:{selected:worksheet.counts.selected,approved:bindings.size,identityPending:worksheet.counts.identityPending,awaitingReview:worksheet.counts.reviewRequired-bindings.size,scopeFingerprint:scope.fingerprint,activation:'review-required',executable:false}};
}
function applyReview(snapshot,inventory,draft,selection,worksheet,decisionsDoc){
 const {scope,decisions}=context(snapshot,inventory,draft,selection);
 const rebuilt=prepareReview(snapshot,inventory,draft,selection);
 assert(digest(worksheet)===digest(rebuilt.worksheet),'functionalReviewWorksheetStale');
 const approved=validateReviewDecisions(worksheet,rebuilt.decisionsTemplate,decisionsDoc);
 const bindings=buildHomebrewReviewBindings(snapshot,inventory,draft.commits,decisions,approved);
 return reviewResult(selection,scope,worksheet,approved,bindings);
}
// Rebuild the private plan before composing waves; never trust a supplied
// proposal or automatically carry over unvalidated approval.
function applyStandaloneWaves(snapshot,inventory,draft,selection,worksheet,batchDoc){
 const rebuilt=prepareReview(snapshot,inventory,draft,selection);
 assert(digest(worksheet)===digest(rebuilt.worksheet),'functionalReviewWorksheetStale');
 const proposal=require('./functional-homebrew-standalone-waves').prepareStandaloneReviewWaves(draft,worksheet);
 const prior=selection.homebrewReviewDecisions??[];
 const composed=composeStandaloneWaveDecisions(draft,worksheet,proposal,batchDoc,prior);
 const result=applyReview(snapshot,inventory,draft,selection,worksheet,composed.decisionsDoc);
 return {...result,waveSummary:composed.summary};
}
function applyGroupedReview(snapshot,inventory,draft,selection,worksheet,doc){
 const rebuilt=prepareReview(snapshot,inventory,draft,selection);
 assert(digest(worksheet)===digest(rebuilt.worksheet),'functionalReviewWorksheetStale');
 const {prepareGroupedReviewPackages,composeGroupedReviewDecisions}=require('./functional-homebrew-grouped-review');
 const composed=composeGroupedReviewDecisions(draft,worksheet,prepareGroupedReviewPackages(draft,worksheet),doc,selection.homebrewReviewDecisions??[]);
 const result=applyReview(snapshot,inventory,draft,selection,worksheet,composed.decisionsDoc);
 return {...result,groupSummary:composed.summary};
}
function applyExecutionPackages(snapshot,inventory,draft,selection,worksheet,doc){
 const rebuilt=prepareReview(snapshot,inventory,draft,selection);
 assert(digest(worksheet)===digest(rebuilt.worksheet),'functionalReviewWorksheetStale');
 const {prepareExecutionPackages,composeExecutionPackageDecisions}=require('./functional-homebrew-execution-packages');
 const prior=selection.homebrewReviewDecisions??[];
 const composed=composeExecutionPackageDecisions(draft,worksheet,prepareExecutionPackages(draft,worksheet,prior),doc,prior);
 const result=applyReview(snapshot,inventory,draft,selection,worksheet,composed.decisionsDoc);
 return {...result,executionSummary:composed.summary};
}
function applyExecutionPackageSeries(snapshot,inventory,draft,selection,worksheet,doc){
 const prior=selection.homebrewReviewDecisions??[],{scope,decisions}=context(snapshot,inventory,draft,selection);
 const transition=inspectAndBindHomebrewTransition(snapshot,inventory,draft.commits,decisions,prior,candidates=>{
  const rebuilt=buildWorksheet(draft,scope,candidates);
  assert(digest(worksheet)===digest(rebuilt),'functionalReviewWorksheetStale');
  const template=buildDecisionTemplate(draft,rebuilt);
  const composed=require('./functional-homebrew-execution-packages').composeExecutionPackageSeries(draft,rebuilt,doc,prior);
  return {composed,decisions:validateReviewDecisions(rebuilt,template,composed.decisionsDoc)};
 });
 const {composed,decisions:approved}=transition.result;
 const result=reviewResult(selection,scope,worksheet,approved,transition.bindings);
 assert(transition.priorBindings.size===composed.summary.priorApproved&&result.reviewSummary.approved===composed.summary.totalApproved&&result.reviewSummary.awaitingReview===composed.summary.awaitingReview&&result.reviewSummary.identityPending===composed.summary.identityPending,'functionalExecutionSeriesAccountingMismatch');
 return {...result,executionSeriesSummary:composed.summary,executionReceipt:composed.receipt};
}
// Reconstruct the complete result against the original inputs, rather than
// accepting a self-consistent receipt hash as proof. This is integrity
// verification only, not authentication of a reviewer or new authorization.
function verifyExecutionPackageSeries(snapshot,inventory,draft,selection,worksheet,resultDoc,expectedReceiptFingerprint){
 const receipt=resultDoc?.executionReceipt;
 assert(receipt?.schemaVersion==='dnd-upstream-source-execution-receipt.v1'&&Array.isArray(receipt.rounds)&&receipt.rounds.length>0&&receipt.bindings?.corpus===draft.fingerprint&&receipt.bindings?.worksheet===worksheet.fingerprint,'functionalExecutionReceiptInvalid');
 const {fingerprint,...body}=receipt;
 assert(typeof expectedReceiptFingerprint==='string'&&/^[a-f0-9]{64}$/.test(expectedReceiptFingerprint)&&fingerprint===expectedReceiptFingerprint&&digest(body)===fingerprint,'functionalExecutionReceiptFingerprintMismatch');
 const replay=applyExecutionPackageSeries(snapshot,inventory,draft,selection,worksheet,{schemaVersion:'dnd-upstream-source-execution-series.v1',worksheetFingerprint:worksheet.fingerprint,rounds:receipt.rounds.map(r=>r.document)});
 assert(digest(replay)===digest(resultDoc),'functionalExecutionReceiptReplayMismatch');
 const report={schemaVersion:'dnd-upstream-source-execution-verification.v1',bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,receipt:fingerprint,initialSelection:digest(selection),finalSelection:digest(replay.selection)},summary:replay.executionSeriesSummary,integrity:'replayedExactResult',reviewerAuthentication:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false};
 return seal(report);
}
function privateOutput(file,root,value){
 const parent=fs.realpathSync(path.dirname(path.resolve(file))),rel=path.relative(fs.realpathSync(root),parent);
 assert(rel&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)),'functionalReviewOutputMustBeOutsideRepository');
 fs.writeFileSync(path.join(parent,path.basename(file)),JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
}
function run(args){
 const [mode,mainDir,brewDir,draftPath,selectionPath,...rest]=args;
 assert(['prepare','plan'].includes(mode)&&rest.length===1||['apply','apply-waves','apply-groups','apply-packages','apply-package-series'].includes(mode)&&rest.length===3||mode==='verify-package-series'&&rest.length===4,'functionalReviewUsageInvalid');
 const root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const main=openSnapshot(mainDir,lock.main.commit),brew=openSnapshot(brewDir,lock.homebrew.commit);verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath),selection=doc.selection??doc,inventory=buildInventory(main,brew,lock.asOf);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalReviewApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 if(['prepare','plan'].includes(mode)){
  const result=prepareReview(brew,inventory,draft,selection);
  if(mode==='plan'){
   const reviewQueue=require('./functional-homebrew-review-queue').buildHomebrewReviewQueue(draft,result.worksheet);
   const dependencyProposal=require('./functional-homebrew-dependency-proposal').prepareDependencyReviewProposal(draft,result.worksheet);
   const multiSourceProposal=require('./functional-homebrew-multisource-proposal').prepareMultiSourceReviewProposal(draft,result.worksheet);
   const standaloneWaves=require('./functional-homebrew-standalone-waves').prepareStandaloneReviewWaves(draft,result.worksheet);
   const groupedReview=require('./functional-homebrew-grouped-review').prepareGroupedReviewPackages(draft,result.worksheet);
   const prior=selection.homebrewReviewDecisions??[];
   const executionPackages=require('./functional-homebrew-execution-packages').prepareExecutionPackages(draft,result.worksheet,prior);
   // Revalidate prior approvals against the snapshot before exporting.
   const scope=context(brew,inventory,draft,selection);
   buildHomebrewReviewBindings(brew,inventory,draft.commits,scope.decisions,prior);
   privateOutput(rest[0],root,{...result,reviewQueue,dependencyProposal,multiSourceProposal,standaloneWaves,groupedReview,executionPackages});console.log(JSON.stringify({counts:result.worksheet.counts,reviewQueue:reviewQueue.summary,dependencyProposal:dependencyProposal.summary,multiSourceProposal:multiSourceProposal.summary,standaloneWaves:standaloneWaves.summary,groupedReview:groupedReview.summary,executionPackages:executionPackages.summary,executable:false}));
  }else{privateOutput(rest[0],root,result);console.log(JSON.stringify({...result.worksheet.counts,executable:false}));}
 }else if(mode==='verify-package-series'){
  const worksheetDoc=read(rest[0]),report=verifyExecutionPackageSeries(brew,inventory,draft,selection,worksheetDoc.worksheet??worksheetDoc,read(rest[1]),rest[2]);
  privateOutput(rest[3],root,report);console.log(JSON.stringify({fingerprint:report.fingerprint,integrity:report.integrity,reviewerAuthentication:report.reviewerAuthentication,summary:report.summary,executable:false}));
 }else{
  const worksheetDoc=read(rest[0]),apply=mode==='apply-waves'?applyStandaloneWaves:mode==='apply-groups'?applyGroupedReview:mode==='apply-packages'?applyExecutionPackages:mode==='apply-package-series'?applyExecutionPackageSeries:applyReview,result=apply(brew,inventory,draft,selection,worksheetDoc.worksheet??worksheetDoc,read(rest[1]));
  privateOutput(rest[2],root,result);console.log(JSON.stringify({...result.reviewSummary,...(result.waveSummary?{waves:result.waveSummary}:{}),...(result.groupSummary?{groups:result.groupSummary}:{}),...(result.executionSummary?{executionPackages:result.executionSummary}:{}),...(result.executionSeriesSummary?{executionSeries:result.executionSeriesSummary}:{})}));
 }
}
module.exports={prepareReview,prepareReviewReadinessInputs,applyReview,applyStandaloneWaves,applyGroupedReview,applyExecutionPackages,applyExecutionPackageSeries,verifyExecutionPackageSeries,privateOutput};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalReviewFailed');process.exitCode=1;}}
