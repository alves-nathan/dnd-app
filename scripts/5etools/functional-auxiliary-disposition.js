'use strict';
// Disposition is an explicit owner decision about retained evidence, not
// an exclusion, conversion, runtime grant or proof of dependency closure.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {digest}=require('./integrated-review');
const {auxiliaryRole,safeAuxiliaryCategory}=require('./functional-reference-pack');
const {verifyReviewDirectory}=require('./functional-review-readback');
const {privateOutput}=require('./functional-homebrew-review-workflow');
const {openSnapshot,buildInventory}=require('./inventory');
const {verifyPinnedInputs}=require('./functional-corpus');
const {buildFunctionalInputPlan}=require('./functional-input-plan');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const seal=b=>({...b,fingerprint:digest(b)});
const text=v=>typeof v==='string'&&v.trim().length>0;
const canonical=new Map(Object.entries({spell:'spells',monster:'creatures',item:'items',baseitem:'items',magicvariant:'items',class:'classes',subclass:'classes',classFeature:'classes',subclassFeature:'classes',race:'origins',subrace:'origins',background:'origins',feat:'features',optionalfeature:'features',condition:'conditions'}));
const referenceKinds=new Set(['itemProperty','itemType','itemMastery','language','skill','sense','legendaryGroup','variantrule','table','tableGroup','deity','itemGroup','action','status','disease','reward','vehicle','trap','hazard','object','psionic','charoption','facility','deck','card','cult','boon']);
const fluffKinds=new Set(['raceFluff','subraceFluff','classFluff','subclassFluff','backgroundFluff','featFluff','optionalfeatureFluff','spellFluff','monsterFluff','itemFluff','conditionFluff','vehicleFluff','objectFluff','trapFluff','hazardFluff','deityFluff','rewardFluff']);
function family(kind,lane){
 if(['supportMetadata','supportValue'].includes(lane))return 'metadata';
 if(canonical.has(kind))return canonical.get(kind);
 if(referenceKinds.has(kind))return 'knownReference';
 if(fluffKinds.has(kind))return 'fluff';
 return 'other';
}
function allowed(role){
 const list=['requireConsultation','requireMechanicalSupport','keepPending'];
 if(role==='externalToolEvidence')list.push('retainTechnicalEvidence');
 if(role==='sourceAndDependencyEvidence')list.push('retainSourceEvidence');
 return list;
}
function prepareAuxiliaryDisposition(manifest){
 const {fingerprint,...body}=manifest;
 assert(manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.scope==='privateReviewPacksOnly'&&manifest.activation==='review-required'&&manifest.complete===false&&manifest.runtimeEligible===false&&manifest.executable===false&&digest(body)===fingerprint,'functionalAuxiliaryManifestInvalid');
 const groups=new Map(),coordinates=new Set(),byFamily={},byRole={};let preserved=0,missing=0;
 for(const l of manifest.ledger){
  if(l.status!=='auxiliaryPending')continue;
  assert(!coordinates.has(l.coordinate)&&!l.outputs.length,'functionalAuxiliaryLedgerMismatch');coordinates.add(l.coordinate);
  const [origin,path,kind]=JSON.parse(l.coordinate),ref=l.referenceOutput;
  assert(['main','homebrew'].includes(origin)&&text(path)&&text(kind),'functionalAuxiliaryCoordinateInvalid');
  const category=ref?safeAuxiliaryCategory(ref.auxiliaryCategory):'notPreserved';
  const role=ref?auxiliaryRole(category):'notPreserved',f=family(kind,l.lane);
  if(ref){assert(ref.usage==='auxiliaryPending'&&ref.auxiliaryCategory===category&&ref.auxiliaryRole===role,'functionalAuxiliaryRoleMismatch');preserved++;}else missing++;
  byFamily[f]=(byFamily[f]||0)+1;byRole[role]=(byRole[role]||0)+1;
  const key=JSON.stringify([l.sourceId,origin,path,kind,l.lane,category,role]),g=groups.get(key)||{sourceId:l.sourceId,origin,path,kind,lane:l.lane,category,role,family:f,rows:[]};
  g.rows.push({coordinate:l.coordinate,inputFingerprint:l.inputFingerprint,...(ref?{referenceId:ref.id,referenceFingerprint:ref.fingerprint}:{})});groups.set(key,g);
 }
 assert(preserved===manifest.pendingReview.auxiliaryEvidenceRecords&&preserved+missing===manifest.counts.auxiliaryPending,'functionalAuxiliaryDenominatorMismatch');
 const candidates=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([key,g])=>{
  const rowSet=g.rows.sort((a,b)=>cmp(a.coordinate,b.coordinate)),groupId='auxiliary:'+digest(key),rowFingerprint=digest(rowSet);
  return {...g,groupId,rowFingerprint,rows:rowSet,allowedDispositions:g.role==='notPreserved'?['requireConsultation','requireMechanicalSupport','keepPending']:allowed(g.role)};
 });
 const worksheet=seal({schemaVersion:'dnd-upstream-auxiliary-worksheet.v1',manifestFingerprint:fingerprint,commits:manifest.commits,candidates,counts:{groups:candidates.length,preserved,missing,byFamily,byRole},complete:false,runtimeEligible:false,executable:false});
 return {worksheet,decisionsTemplate:{schemaVersion:'dnd-upstream-auxiliary-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:candidates.map(g=>({groupId:g.groupId,rowFingerprint:g.rowFingerprint,disposition:null,reviewer:'',reason:''}))}};
}
function applyAuxiliaryDisposition(manifest,worksheet,doc){
 const rebuilt=prepareAuxiliaryDisposition(manifest);
 assert(digest(rebuilt.worksheet)===digest(worksheet),'functionalAuxiliaryWorksheetStale');
 assert(doc?.schemaVersion==='dnd-upstream-auxiliary-decisions.v1'&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions),'functionalAuxiliaryDecisionsInvalid');
 const byId=new Map(worksheet.candidates.map(g=>[g.groupId,g])),decisions=new Map();
 for(const d of doc.decisions){
  const g=byId.get(d?.groupId);
  assert(g&&!decisions.has(d.groupId)&&d.rowFingerprint===g.rowFingerprint,'functionalAuxiliaryDecisionBindingMismatch');
  assert(d.disposition===null||g.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason),'functionalAuxiliaryDispositionNotAuthorized');
  decisions.set(d.groupId,d.disposition===null?null:{groupId:d.groupId,rowFingerprint:d.rowFingerprint,disposition:d.disposition,reviewer:d.reviewer,reason:d.reason});
 }
 const byDisposition={},groups=[];let undecidedRows=0,technicalEvidenceRows=0,sourceEvidenceRows=0,requiredWorkRows=0;
 for(const g of worksheet.candidates){
  const decision=decisions.get(g.groupId)??null,disposition=decision?.disposition??'undecided',n=g.rows.length;
  byDisposition[disposition]=(byDisposition[disposition]||0)+n;
  if(disposition==='undecided'||disposition==='keepPending')undecidedRows+=n;
  else if(disposition==='retainTechnicalEvidence')technicalEvidenceRows+=n;
  else if(disposition==='retainSourceEvidence')sourceEvidenceRows+=n;
  else requiredWorkRows+=n;
  groups.push({groupId:g.groupId,rowFingerprint:g.rowFingerprint,rows:n,decision});
 }
 const summary={rows:worksheet.counts.preserved+worksheet.counts.missing,undecidedRows,technicalEvidenceRows,sourceEvidenceRows,requiredWorkRows,byDisposition};
 assert(summary.rows===undecidedRows+technicalEvidenceRows+sourceEvidenceRows+requiredWorkRows,'functionalAuxiliaryDispositionAccountingMismatch');
 return seal({schemaVersion:'dnd-upstream-auxiliary-disposition.v1',manifestFingerprint:manifest.fingerprint,worksheetFingerprint:worksheet.fingerprint,commits:manifest.commits,groups,summary,complete:false,runtimeEligible:false,executable:false});
}
function run(args){
 const [mode,mainDir,brewDir,draftPath,selectionPath,dir,...rest]=args;
 assert(mode==='prepare'&&rest.length===1||mode==='apply'&&rest.length===3,'functionalAuxiliaryUsageInvalid');
 const root=path.resolve(__dirname,'../..'),lock=require('./functional-inputs.json'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const main=openSnapshot(mainDir,lock.main.commit),brew=openSnapshot(brewDir,lock.homebrew.commit);verifyPinnedInputs(main,brew);
 const draft=read(draftPath),doc=read(selectionPath);
 assert(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()===draft.commits.application,'functionalAuxiliaryApplicationCommitMismatch');
 execFileSync('git',['-C',root,'diff','--quiet','HEAD','--'],{stdio:'ignore'});
 const plan=buildFunctionalInputPlan(main,brew,buildInventory(main,brew,lock.asOf),draft,doc.selection??doc);
 const {manifest}=verifyReviewDirectory(dir,plan);
 if(mode==='prepare'){
  const r=prepareAuxiliaryDisposition(manifest);privateOutput(rest[0],root,r);console.log(JSON.stringify(r.worksheet.counts));
 }else{
  const w=read(rest[0]),r=applyAuxiliaryDisposition(manifest,w.worksheet??w,read(rest[1]));privateOutput(rest[2],root,r);console.log(JSON.stringify(r.summary));
 }
}
module.exports={prepareAuxiliaryDisposition,applyAuxiliaryDisposition};
if(require.main===module){try{run(process.argv.slice(2));}catch(e){console.error(typeof e?.message==='string'&&/^functional[A-Za-z]+$/.test(e.message)?e.message:'functionalAuxiliaryFailed');process.exitCode=1;}}
