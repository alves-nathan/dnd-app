'use strict';
// Atomic review proposals for complete, independently qualified multifile
// declarations. No automatic approval, edition assignment or shared owner.
const {digest}=require('./integrated-review');
const {buildHomebrewReviewQueue}=require('./functional-homebrew-review-queue');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function prepareMultiSourceReviewProposal(draft,worksheet,priorIds=[],{maxFilesPerEra=8,maxRootRowsPerEra=1500}={}){
 assert(Number.isSafeInteger(maxFilesPerEra)&&maxFilesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalMultiSourceProposalBudgetInvalid');
 const queue=buildHomebrewReviewQueue(draft,worksheet),prior=new Set(priorIds),candidates=new Map(worksheet.candidates.map(c=>[c.selectionId,c]));
 for(const id of prior)assert(candidates.get(id)?.status==='reviewRequired','functionalMultiSourceProposalPriorInvalid');
 const stats=()=>({eligibleFiles:0,selectedFiles:0,selectedSources:0,rootRows:0,classRows:0,budgetBlocked:0,priorFiles:0});
 const byEra={'2014':stats(),'2024':stats()},selected=[],groups=[];
 for(const g of queue.groups){
  if(g.route!=='multiSourceReview')continue;
  const era=g.editionCandidate,t=byEra[era];
  assert(t&&g.members.length>1&&Array.isArray(g.dependencies)&&g.dependencies.length===0,'functionalMultiSourceProposalGroupMismatch');
  if(g.members.some(m=>prior.has(m.selectionId))){t.priorFiles++;continue;}
  t.eligibleFiles++;
  if(t.selectedFiles>=maxFilesPerEra||t.rootRows+g.rootRows>maxRootRowsPerEra){t.budgetBlocked++;continue;}
  const members=g.members.map(m=>{
   const c=candidates.get(m.selectionId);
   assert(c?.status==='reviewRequired'&&c.path===g.path&&c.blob===g.blob&&c.editionCandidate===era&&c.fingerprint===m.sourceFingerprint&&c.sourceId===m.sourceId&&c.fileDeclarationCount===g.members.length&&c.fileIndexCount===g.members.length&&!c.identityBasis&&!c.fileMetadataFingerprint,'functionalMultiSourceProposalGroupMismatch');
   return {selectionId:m.selectionId,sourceId:m.sourceId,sourceFingerprint:m.sourceFingerprint,path:g.path,blob:g.blob,editionCandidate:era,approved:false,classification:null,rulesEra:null};
  });
  groups.push({groupId:g.groupId,groupFingerprint:g.fingerprint,editionCandidate:era,sourceIds:members.map(m=>m.sourceId),rootRows:g.rootRows,classRows:g.classRows,approval:false});
  selected.push(...members);t.selectedFiles++;t.selectedSources+=members.length;t.rootRows+=g.rootRows;t.classRows+=g.classRows;
 }
 assert(new Set(selected.map(m=>m.selectionId)).size===selected.length&&new Set(selected.map(m=>m.sourceId)).size===selected.length&&Object.values(byEra).every(t=>t.selectedFiles<=maxFilesPerEra&&t.rootRows<=maxRootRowsPerEra),'functionalMultiSourceProposalCoverageMismatch');
 const decisions=selected.map(s=>({sourceId:s.sourceId,fingerprint:s.sourceFingerprint,mainCommit:draft.commits.main,homebrewCommit:draft.commits.homebrew,approved:false,reviewer:'',evidence:'',classification:null,rulesEra:null,usagePolicy:'localReviewOnly'}));
 const body={schemaVersion:'dnd-upstream-multisource-review-proposal.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,queue:queue.fingerprint},priorSelectionIds:[...prior].sort(),selected,groups,decisionsTemplate:{schemaVersion:'dnd-upstream-functional-review-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions},summary:{byEra,additionalSources:selected.length,additionalFiles:groups.length,maxFilesPerEra,maxRootRowsPerEra},scope:'privateMultiSourceReviewProposalOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={prepareMultiSourceReviewProposal};
