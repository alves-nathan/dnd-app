'use strict';
// Whole-file review packages, not dependency closure or source approval.
const {digest}=require('./integrated-review');
const {buildHomebrewReviewQueue}=require('./functional-homebrew-review-queue');
const {buildDecisionTemplate,composeReviewBatches}=require('./functional-homebrew-review-decisions');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const routes=new Set(['multiSourceReview','dependencyReview','physicalIdentityReview']);
function prepareGroupedReviewPackages(draft,worksheet){
 const queue=buildHomebrewReviewQueue(draft,worksheet),groups=[],byRoute={};
 for(const g of queue.groups){
  if(!routes.has(g.route))continue;
  assert(['2014','2024'].includes(g.editionCandidate)&&g.members.length>0,'functionalGroupedReviewPackageMismatch');
  const body={groupId:g.groupId,groupFingerprint:g.fingerprint,route:g.route,editionCandidate:g.editionCandidate,path:g.path,blob:g.blob,dependencies:g.dependencies,members:g.members,rootRows:g.rootRows,decisionsTemplate:buildDecisionTemplate(draft,worksheet,g.members.map(m=>m.sourceId)),dependencyClosure:'notEstablished',approval:false,runtimeEligible:false,executable:false};
  groups.push({...body,fingerprint:digest(body)});
  const t=byRoute[g.route]??={groups:0,sources:0,rootRows:0};t.groups++;t.sources+=g.members.length;t.rootRows+=g.rootRows;
 }
 const all=groups.flatMap(g=>g.members);
 assert(new Set(all.map(m=>m.sourceId)).size===all.length,'functionalGroupedReviewPackageMismatch');
 const body={schemaVersion:'dnd-upstream-grouped-review-packages.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,queue:queue.fingerprint},groups,summary:{byRoute,groups:groups.length,sources:all.length,rootRows:groups.reduce((n,g)=>n+g.rootRows,0)},approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function composeGroupedReviewDecisions(draft,worksheet,proposal,doc,priorDecisions=[]){
 const {fingerprint,...body}=proposal;
 assert(proposal.schemaVersion==='dnd-upstream-grouped-review-packages.v1'&&proposal.approval===false&&proposal.executable===false&&digest(body)===fingerprint&&proposal.bindings.corpus===draft.fingerprint&&proposal.bindings.worksheet===worksheet.fingerprint&&digest(proposal.commits)===digest(draft.commits),'functionalGroupedReviewPackageMismatch');
 assert(doc?.schemaVersion==='dnd-upstream-grouped-review-decisions.v1'&&doc.proposalFingerprint===fingerprint&&Array.isArray(doc.batches)&&doc.batches.length>0&&Array.isArray(priorDecisions),'functionalGroupedReviewDecisionsInvalid');
 const composed=composeReviewBatches(draft,worksheet,doc.batches,priorDecisions,batch=>{
  const g=proposal.groups.find(g=>g.groupId===batch?.groupId);
  return g&&g.fingerprint===batch.packageFingerprint?{key:g.groupId,members:g.members,editionCandidate:g.editionCandidate,decisionsTemplate:g.decisionsTemplate}:null;
 });
 const {waves,...summary}=composed.summary;
 return {...composed,summary:{groups:waves,...summary,dependencyClosure:'notEstablished'}};
}
module.exports={prepareGroupedReviewPackages,composeGroupedReviewDecisions};
