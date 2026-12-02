'use strict';
// The sole template constructor shared by prepare and all review proposals.
// No decision is approved or assigned an edition by this constructor.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function buildDecisionTemplate(draft,worksheet,sourceIds){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.executable===false&&digest(body)===fingerprint&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits),'functionalReviewTemplateBindingMismatch');
 const allowed=new Map();
 for(const c of worksheet.candidates.filter(c=>c.status==='reviewRequired')){
  assert(typeof c.sourceId==='string'&&c.sourceId&&typeof c.fingerprint==='string'&&c.fingerprint&&!allowed.has(c.sourceId),'functionalReviewTemplateBindingMismatch');
  allowed.set(c.sourceId,c);
 }
 const ids=sourceIds??[...allowed.keys()];
 assert(Array.isArray(ids)&&new Set(ids).size===ids.length&&ids.every(id=>allowed.has(id)),'functionalReviewTemplateSourceMismatch');
 return {schemaVersion:'dnd-upstream-functional-review-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:ids.map(id=>{
  const c=allowed.get(id);
  return {sourceId:c.sourceId,fingerprint:c.fingerprint,mainCommit:draft.commits.main,homebrewCommit:draft.commits.homebrew,approved:false,reviewer:'',evidence:'',classification:null,rulesEra:null,usagePolicy:'localReviewOnly'};
 })};
}
function decisionBindingMatches(d,expected){
 return !!expected&&typeof d.approved==='boolean'&&d.sourceId===expected.sourceId&&d.fingerprint===expected.fingerprint&&d.mainCommit===expected.mainCommit&&d.homebrewCommit===expected.homebrewCommit&&d.usagePolicy===expected.usagePolicy;
}
// Select an exact, sealed wave from a freshly rebuilt proposal. A user
// decision file is separate from that proposal; no synthetic approvals.
function composeStandaloneWaveDecisions(draft,worksheet,proposal,batchDoc,priorDecisions=[]){
 const {fingerprint,...body}=proposal;
 assert(proposal.schemaVersion==='dnd-upstream-standalone-review-waves.v1'&&proposal.approval===false&&proposal.executable===false&&digest(body)===fingerprint&&proposal.bindings.corpus===draft.fingerprint&&proposal.bindings.worksheet===worksheet.fingerprint&&digest(proposal.commits)===digest(draft.commits),'functionalWaveDecisionProposalMismatch');
 assert(batchDoc?.schemaVersion==='dnd-upstream-standalone-wave-decisions.v1'&&batchDoc.proposalFingerprint===fingerprint&&Array.isArray(batchDoc.batches)&&batchDoc.batches.length>0&&Array.isArray(priorDecisions),'functionalWaveDecisionDocumentInvalid');
 return composeReviewBatches(draft,worksheet,batchDoc.batches,priorDecisions,batch=>{
  const wave=proposal.waves.find(w=>w.editionCandidate===batch?.editionCandidate&&w.ordinal===batch?.ordinal);
  return wave&&wave.fingerprint===batch.waveFingerprint?{key:JSON.stringify([wave.editionCandidate,wave.ordinal]),members:wave.members,editionCandidate:wave.editionCandidate,decisionsTemplate:wave.decisionsTemplate}:null;
 });
}
function composeReviewBatches(draft,worksheet,batches,priorDecisions,resolveBatch){
 const template=buildDecisionTemplate(draft,worksheet),allowed=new Map(template.decisions.map(d=>[d.sourceId,d]));
 const combined=new Map(),priorIds=new Set(),seenWaves=new Set(),seenSources=new Set();
 for(const d of priorDecisions){
  assert(decisionBindingMatches(d,allowed.get(d?.sourceId))&&d.approved===true&&!combined.has(d.sourceId),'functionalWaveDecisionPriorMismatch');
  combined.set(d.sourceId,d);priorIds.add(d.sourceId);
 }
 let reviewed=0,approved=0,declined=0;
 for(const batch of batches){
  const wave=resolveBatch(batch),key=wave?.key;
  assert(wave&&!seenWaves.has(key),'functionalWaveDecisionWaveMismatch');
  seenWaves.add(key);
  const expected=buildDecisionTemplate(draft,worksheet,wave.members.map(m=>m.sourceId));
  assert(digest(wave.decisionsTemplate)===digest(expected),'functionalWaveDecisionTemplateMismatch');
  const doc=batch.decisions;
  assert(doc?.schemaVersion===expected.schemaVersion&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions)&&doc.decisions.length===expected.decisions.length,'functionalWaveDecisionIncomplete');
  const members=new Map(expected.decisions.map(d=>[d.sourceId,d]));
  for(const d of doc.decisions){
   assert(decisionBindingMatches(d,members.get(d?.sourceId))&&!seenSources.has(d.sourceId)&&!priorIds.has(d.sourceId),'functionalWaveDecisionSourceMismatch');
   // An untouched template is not a reviewed decline. Both outcomes must
   // explicitly identify the reviewer and rationale.
   assert(typeof d.reviewer==='string'&&d.reviewer.trim()&&typeof d.evidence==='string'&&d.evidence.trim(),'functionalWaveDecisionEvidenceRequired');
   assert(d.approved?['homebrew','third-party'].includes(d.classification)&&d.rulesEra===wave.editionCandidate:d.classification===null&&d.rulesEra===null,'functionalWaveDecisionClassificationMismatch');
   seenSources.add(d.sourceId);reviewed++;
   if(d.approved){combined.set(d.sourceId,d);approved++;}else declined++;
  }
 }
 return {decisionsDoc:{...template,decisions:[...combined.values()].sort((a,b)=>cmp(a.sourceId,b.sourceId))},summary:{waves:seenWaves.size,reviewed,approved,declined,priorApproved:priorIds.size,totalApproved:combined.size,complete:false,runtimeEligible:false,executable:false}};
}
module.exports={buildDecisionTemplate,decisionBindingMatches,composeStandaloneWaveDecisions,composeReviewBatches};
