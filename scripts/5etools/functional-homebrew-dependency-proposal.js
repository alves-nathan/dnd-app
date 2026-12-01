'use strict';
// Bounded proposal, never approval. Reuses the exact-source dependency
// selection algorithm; metadata closure is not runtime dependency closure.
const {digest}=require('./integrated-review');
const {prepareDependencyClosureBatch}=require('./functional-homebrew-rehearsal-batch');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function prepareDependencyReviewProposal(draft,worksheet,priorIds=[],{maxFilesPerEra=12,maxRootRowsPerEra=1500}={}){
 const {fingerprint,...body}=draft;
 assert(draft.schemaVersion==='dnd-upstream-functional-corpus.v1'&&draft.executable===false&&digest(body)===fingerprint,'functionalDependencyReviewProposalBindingMismatch');
 const prior=new Set(priorIds),candidates=new Map(worksheet.candidates.map(c=>[c.selectionId,c]));
 for(const id of prior)assert(candidates.get(id)?.status==='reviewRequired','functionalDependencyReviewProposalPriorInvalid');
 const batch=prepareDependencyClosureBatch(draft,worksheet,prior,{maxFilesPerEra,maxRootRowsPerEra,priority:'classWorkload'});
 const selected=batch.selected.map(s=>{
  const c=candidates.get(s.selectionId);
  assert(c?.status==='reviewRequired'&&c.sourceId===s.sourceId&&c.path===s.path&&c.editionCandidate===s.rulesEra&&!prior.has(s.selectionId),'functionalDependencyReviewProposalBindingMismatch');
  return {selectionId:s.selectionId,sourceId:s.sourceId,path:s.path,editionCandidate:s.rulesEra,sourceFingerprint:c.fingerprint,blob:c.blob,dependencies:c.dependencies,approved:false,classification:null,rulesEra:null};
 });
 const decisions=selected.map(s=>({sourceId:s.sourceId,fingerprint:s.sourceFingerprint,mainCommit:draft.commits.main,homebrewCommit:draft.commits.homebrew,approved:false,reviewer:'',evidence:'',classification:null,rulesEra:null,usagePolicy:'localReviewOnly'}));
 const proposal={schemaVersion:'dnd-upstream-dependency-review-proposal.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint},priorSelectionIds:[...prior].sort(),selected,decisionsTemplate:{schemaVersion:'dnd-upstream-functional-review-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions},summary:batch.summary,scope:'privateDependencyReviewProposalOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...proposal,fingerprint:digest(proposal)};
}
module.exports={prepareDependencyReviewProposal};
