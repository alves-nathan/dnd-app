'use strict';
// Explicit treatment of source-neutral support, bound to rebuilt evidence.
// Retention never proves ownership, closure, or permission to activate.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {digest}=require('./integrated-review');
const {buildNeutralSupportEvidence}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const seal=b=>({...b,fingerprint:digest(b)});
const text=v=>typeof v==='string'&&v.trim().length>0;
const roles={
 converterSampleSupport:'technicalEvidence',
 challengeRatingSupport:'mechanicalSupport',
 lootTableSupport:'mechanicalSupport',
 publicationReferenceSupport:'publicationSupport',
 tagRedirectSupport:'dependencySupport',
 spellSourceIndexSupport:'dependencySupport',
 homebrewSourceIndexSupport:'dependencySupport',
 homebrewSharedDeclarationSupport:'dependencySupport',
 homebrewTimestampIndexSupport:'technicalEvidence',
 homebrewPropertyIndexSupport:'dependencySupport',
 homebrewMetadataIndexSupport:'publicationSupport'
};
function prepareNeutralDisposition(plan,manifest,snapshots,evidence){
 const rebuilt=buildNeutralSupportEvidence(plan,manifest,snapshots);
 if(evidence)assert(digest(evidence)===digest(rebuilt),'functionalNeutralDispositionEvidenceMismatch');
 const groups=new Map();
 for(const r of rebuilt.records){
  assert(Object.hasOwn(roles,r.category),'functionalNeutralDispositionCategoryInvalid');
  const key=JSON.stringify([r.origin,r.path,r.blob,r.kind,r.category]),g=groups.get(key)||{origin:r.origin,path:r.path,blob:r.blob,kind:r.kind,category:r.category,role:roles[r.category],rows:[]};
  g.rows.push({coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,evidenceFingerprint:digest(r)});groups.set(key,g);
 }
 const candidates=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([key,g])=>{
  const rows=g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate)),allowedDispositions=['keepPending','requireConsultation','requireMechanicalSupport'];
  if(g.role==='technicalEvidence')allowedDispositions.push('retainTechnicalEvidence');
  if(g.role==='dependencySupport')allowedDispositions.push('requireDependencySupport');
  return {...g,rows,groupId:'neutral:'+digest(key),rowFingerprint:digest(rows),allowedDispositions};
 });
 assert(candidates.reduce((n,g)=>n+g.rows.length,0)===rebuilt.summary.preserved,'functionalNeutralDispositionDenominatorMismatch');
 const worksheet=seal({schemaVersion:'dnd-upstream-neutral-support-worksheet.v1',commits:plan.commits,inputPlan:plan.fingerprint,manifest:manifest.fingerprint,evidence:rebuilt.fingerprint,candidates,summary:{observedPending:rebuilt.summary.observedPending,preserved:rebuilt.summary.preserved,unclassified:rebuilt.summary.remainingUnclassifiedForNeutralSupport,groups:candidates.length},complete:false,runtimeEligible:false,executable:false});
 return {worksheet,decisionsTemplate:{schemaVersion:'dnd-upstream-neutral-support-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:candidates.map(g=>({groupId:g.groupId,rowFingerprint:g.rowFingerprint,disposition:null,reviewer:'',reason:''}))}};
}
function applyNeutralDisposition(plan,manifest,snapshots,worksheet,doc){
 const rebuilt=prepareNeutralDisposition(plan,manifest,snapshots);
 assert(digest(rebuilt.worksheet)===digest(worksheet),'functionalNeutralDispositionWorksheetStale');
 return applyVerifiedWorksheet(rebuilt.worksheet,doc);
}
// A session owns a freshly rebuilt, private worksheet. Decisions are purely
// evaluated against that immutable snapshot; nothing is persisted/authorized.
// Standalone apply still rebuilds from snapshots at its own trust boundary.
function createNeutralDispositionSession(plan,manifest,snapshots,evidence){
 const prepared=prepareNeutralDisposition(plan,manifest,snapshots,evidence);
 const clone=v=>JSON.parse(JSON.stringify(v));
 const worksheet=clone(prepared.worksheet);
 return {prepared:clone(prepared),apply(doc){return clone(applyVerifiedWorksheet(worksheet,doc));}};
}
function applyVerifiedWorksheet(worksheet,doc){
 assert(doc?.schemaVersion==='dnd-upstream-neutral-support-decisions.v1'&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions),'functionalNeutralDispositionDecisionsInvalid');
 const byId=new Map(worksheet.candidates.map(g=>[g.groupId,g])),decisions=new Map();
 for(const d of doc.decisions){
  const g=byId.get(d?.groupId);
  assert(g&&!decisions.has(d.groupId)&&d.rowFingerprint===g.rowFingerprint,'functionalNeutralDispositionDecisionBindingMismatch');
  assert(d.disposition===null||g.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason),'functionalNeutralDispositionNotAuthorized');
  decisions.set(d.groupId,d.disposition===null?null:{groupId:d.groupId,rowFingerprint:d.rowFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason});
 }
 let undecidedRows=0,technicalEvidenceRows=0,requiredWorkRows=0;
 const byDisposition={},groups=worksheet.candidates.map(g=>{
  const decision=decisions.get(g.groupId)??null,disposition=decision?.disposition??'undecided',n=g.rows.length;
  byDisposition[disposition]=(byDisposition[disposition]||0)+n;
  if(disposition==='undecided'||disposition==='keepPending')undecidedRows+=n;
  else if(disposition==='retainTechnicalEvidence')technicalEvidenceRows+=n;
  else requiredWorkRows+=n;
  return {groupId:g.groupId,rowFingerprint:g.rowFingerprint,rows:n,decision};
 });
 const summary={...worksheet.summary,undecidedRows,technicalEvidenceRows,requiredWorkRows,byDisposition};
 assert(summary.preserved===undecidedRows+technicalEvidenceRows+requiredWorkRows&&summary.observedPending===summary.preserved+summary.unclassified,'functionalNeutralDispositionAccountingMismatch');
 return seal({schemaVersion:'dnd-upstream-neutral-support-disposition.v1',commits:worksheet.commits,inputPlan:worksheet.inputPlan,manifest:worksheet.manifest,evidence:worksheet.evidence,worksheet:worksheet.fingerprint,summary,groups,ownership:'notEstablished',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
}
function run(args){
 const [mode,mainDir,brewDir,draftPath,selectionPath,dir,...rest]=args;
 assert(mode==='prepare'&&rest.length===1||mode==='apply'&&rest.length===3,'functionalNeutralDispositionUsageInvalid');
 const root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const {openSnapshot,buildInventory}=require('./inventory'),{verifyPinnedInputs}=require('./functional-corpus'),{buildFunctionalInputPlan}=require('./functional-input-plan'),{verifyReviewDirectory}=require('./functional-review-readback'),{privateOutput}=require('./functional-homebrew-review-workflow');
 const main=openSnapshot(mainDir,lock.main.commit),brew=openSnapshot(brewDir,lock.homebrew.commit);verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalNeutralDispositionApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const plan=buildFunctionalInputPlan(main,brew,buildInventory(main,brew,lock.asOf),draft,doc.selection??doc),{manifest}=verifyReviewDirectory(dir,plan),snapshots={main,homebrew:brew};
 if(mode==='prepare'){
  const r=prepareNeutralDisposition(plan,manifest,snapshots);privateOutput(rest[0],root,r);console.log(JSON.stringify(r.worksheet.summary));
 }else{
  const w=read(rest[0]),r=applyNeutralDisposition(plan,manifest,snapshots,w.worksheet??w,read(rest[1]));privateOutput(rest[2],root,r);console.log(JSON.stringify(r.summary));
 }
}
module.exports={prepareNeutralDisposition,applyNeutralDisposition,createNeutralDispositionSession};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalNeutralDispositionFailed');process.exitCode=1;}}
