'use strict';
// Partition the remaining review queue, preserving whole-file context.
// No identity resolution, inferred edition or approval from a proposal.
const {digest}=require('./integrated-review');
const {buildHomebrewReviewQueue}=require('./functional-homebrew-review-queue');
const {buildDecisionTemplate,decisionBindingMatches}=require('./functional-homebrew-review-decisions');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sorted=xs=>[...xs].sort((a,b)=>cmp(a.sourceId,b.sourceId));
const text=v=>typeof v==='string'&&v.trim().length>0;
function prepareExecutionPackages(draft,worksheet,priorDecisions=[]){
 const queue=buildHomebrewReviewQueue(draft,worksheet),template=buildDecisionTemplate(draft,worksheet);
 const allowed=new Map(template.decisions.map(d=>[d.sourceId,d])),prior=new Map();
 const candidates=new Map(worksheet.candidates.map(c=>[c.selectionId,c]));
 const reviewCandidates=new Map(worksheet.candidates.filter(c=>c.status==='reviewRequired').map(c=>[c.sourceId,c]));
 assert(candidates.size===worksheet.candidates.length&&reviewCandidates.size===allowed.size,'functionalExecutionPackageCoverageMismatch');
 for(const d of priorDecisions){
  assert(decisionBindingMatches(d,allowed.get(d?.sourceId))&&d.approved===true&&!prior.has(d.sourceId),'functionalExecutionPackagePriorMismatch');
  prior.set(d.sourceId,d);
 }
 const packages=[],identityCases=[],seen=new Set(),buckets=new Map();
 const summary={sources:queue.summary.sources,priorApproved:prior.size,reviewSources:0,identityPending:0,reviewRootRows:0,identityRootRows:0,priorRootRows:0,byRoute:{},packages:0,oversizedPackages:0};
 // 64/5000 mirrors existing standalone review budgets; whole groups are
 // never truncated. Oversized groups remain explicitly reviewable.
 function finish(bucket){
  const {route,editionCandidate,groups,members,rootRows}=bucket;
  const body={route,editionCandidate,groups,members,rootRows,oversized:members.length>64||rootRows>5000,decisionsTemplate:buildDecisionTemplate(draft,worksheet,members.map(m=>m.sourceId)),approval:false,runtimeEligible:false,executable:false};
  packages.push({...body,packageId:'source-review:'+digest([route,editionCandidate,members.map(m=>m.sourceId)]),fingerprint:digest(body)});
 }
 for(const g of queue.groups){
  const pending=[];
  const t=summary.byRoute[g.route]??={sources:0,priorApproved:0,reviewSources:0,identityPending:0,rootRows:0};
  for(const m of g.members){
   // Selection identity is literal and origin-qualified. The normalized
   // review sourceId may collide for identityPending candidates, which
   // must remain separate cases and never become approval candidates.
   assert(!seen.has(m.selectionId),'functionalExecutionPackageCoverageMismatch');seen.add(m.selectionId);
   t.sources++;t.rootRows+=m.rootRows;
   const candidate=candidates.get(m.selectionId);
   assert(candidate&&candidate.sourceId===m.sourceId,'functionalExecutionPackageCoverageMismatch');
   if(g.route==='identityResolution'){
    // A pending literal code can share a normalized review identifier
    // with an independently valid indexed declaration. Check the exact
    // candidate, not the existence of that other candidate's template.
    assert(candidate.status==='identityPending'&&reviewCandidates.get(m.sourceId)?.selectionId!==m.selectionId,'functionalExecutionPackageIdentityMismatch');
    const body={groupId:g.groupId,groupFingerprint:g.fingerprint,member:m,route:'identityResolution',priority:m.rootRows?'selectedRootEvidenceRequired':'indirectReferenceEvidenceRequired',decision:'unresolved',approval:false,runtimeEligible:false,executable:false};
    identityCases.push({...body,fingerprint:digest(body)});
    t.identityPending++;summary.identityPending++;summary.identityRootRows+=m.rootRows;
   }else{
    assert(candidate.status==='reviewRequired'&&reviewCandidates.get(m.sourceId)?.selectionId===m.selectionId&&allowed.has(m.sourceId),'functionalExecutionPackageCoverageMismatch');
    if(prior.has(m.sourceId)){
     t.priorApproved++;summary.priorRootRows+=m.rootRows;
    }else{
     pending.push(m);t.reviewSources++;summary.reviewSources++;summary.reviewRootRows+=m.rootRows;
    }
   }
  }
  if(!pending.length)continue;
  const rootRows=pending.reduce((n,m)=>n+m.rootRows,0);
  const group={groupId:g.groupId,groupFingerprint:g.fingerprint,...(g.path?{path:g.path,blob:g.blob,dependencies:g.dependencies}:{}),members:g.members.map(m=>({...m,priorApproved:reviewCandidates.get(m.sourceId)?.selectionId===m.selectionId&&prior.has(m.sourceId)}))};
  const k=JSON.stringify([g.route,g.editionCandidate]);
  let bucket=buckets.get(k);
  if(bucket&&(bucket.members.length+pending.length>64||bucket.rootRows+rootRows>5000)){finish(bucket);bucket=undefined;}
  if(!bucket){bucket={route:g.route,editionCandidate:g.editionCandidate,groups:[],members:[],rootRows:0};buckets.set(k,bucket);}
  bucket.groups.push(group);bucket.members.push(...pending);bucket.rootRows+=rootRows;
 }
 for(const b of buckets.values())finish(b);
 packages.sort((a,b)=>b.rootRows-a.rootRows||cmp(a.packageId,b.packageId));
 identityCases.sort((a,b)=>b.member.rootRows-a.member.rootRows||cmp(a.member.selectionId,b.member.selectionId));
 summary.packages=packages.length;summary.oversizedPackages=packages.filter(p=>p.oversized).length;
 const pendingIds=packages.flatMap(p=>p.members.map(m=>m.sourceId));
 const identityIds=identityCases.map(c=>c.member.selectionId);
 const pendingSelections=packages.flatMap(p=>p.members.map(m=>m.selectionId));
 const approvedSelections=[...prior.keys()].map(id=>reviewCandidates.get(id)?.selectionId);
 const partition=[...identityIds,...pendingSelections,...approvedSelections];
 assert(partition.length===candidates.size&&new Set(partition).size===candidates.size&&partition.every(id=>candidates.has(id)),'functionalExecutionPackageCoverageMismatch');
 assert(identityIds.length===summary.identityPending&&new Set(identityIds).size===identityIds.length,'functionalExecutionPackageIdentityMismatch');
 assert(seen.size===summary.sources&&new Set(pendingIds).size===summary.reviewSources&&pendingIds.length===summary.reviewSources&&summary.priorApproved+summary.reviewSources+summary.identityPending===summary.sources&&summary.reviewRootRows+summary.identityRootRows+summary.priorRootRows===queue.summary.rootRows&&summary.identityPending===worksheet.counts.identityPending,'functionalExecutionPackageCoverageMismatch');
 const body={schemaVersion:'dnd-upstream-source-execution-packages.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,queue:queue.fingerprint,prior:digest(sorted(priorDecisions))},packages,identityCases,summary,approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
function composeExecutionPackageDecisions(draft,worksheet,proposal,doc,priorDecisions=[]){
 const rebuilt=prepareExecutionPackages(draft,worksheet,priorDecisions);
 assert(digest(rebuilt)===digest(proposal),'functionalExecutionPackageStale');
 return composeVerifiedPackageDecisions(draft,worksheet,rebuilt,doc,priorDecisions);
}
// Only privately reconstructed proposals enter this path.
function composeVerifiedPackageDecisions(draft,worksheet,proposal,doc,priorDecisions){
 assert(doc?.schemaVersion==='dnd-upstream-source-execution-decisions.v1'&&doc.proposalFingerprint===proposal.fingerprint&&Array.isArray(doc.batches)&&doc.batches.length>0,'functionalExecutionPackageDocumentInvalid');
 const prior=new Map(priorDecisions.map(d=>[d.sourceId,d])),byId=new Map(proposal.packages.map(p=>[p.packageId,p])),seen=new Set();
 let reviewed=0,approved=0,declined=0;
 for(const batch of doc.batches){
  const p=byId.get(batch?.packageId);
  assert(p&&batch.packageFingerprint===p.fingerprint&&!seen.has(p.packageId),'functionalExecutionPackageMembershipMismatch');seen.add(p.packageId);
  const template=p.decisionsTemplate,decisions=batch.decisions;
  assert(decisions?.schemaVersion===template.schemaVersion&&decisions.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(decisions.decisions)&&decisions.decisions.length===template.decisions.length,'functionalExecutionPackageIncomplete');
  const expected=new Map(template.decisions.map(d=>[d.sourceId,d]));
  for(const d of decisions.decisions){
   assert(decisionBindingMatches(d,expected.get(d?.sourceId))&&!prior.has(d.sourceId),'functionalExecutionPackageMembershipMismatch');
   expected.delete(d.sourceId);
   assert(text(d.reviewer)&&text(d.evidence),'functionalExecutionPackageEvidenceRequired');
   // A mixed/unknown edition requires an explicit per-member decision.
   // Known file edition hints remain guarded; exceptional overrides use
   // the original apply route after independent evidence review.
   assert(d.approved?['homebrew','third-party'].includes(d.classification)&&['2014','2024'].includes(d.rulesEra)&&(p.editionCandidate==='unknown'||d.rulesEra===p.editionCandidate):d.classification===null&&d.rulesEra===null,'functionalExecutionPackageClassificationMismatch');
   reviewed++;if(d.approved){prior.set(d.sourceId,d);approved++;}else declined++;
  }
  assert(expected.size===0,'functionalExecutionPackageIncomplete');
 }
 return {decisionsDoc:{...buildDecisionTemplate(draft,worksheet),decisions:sorted(prior.values())},summary:{packages:seen.size,reviewed,approved,declined,priorApproved:priorDecisions.length,totalApproved:prior.size,complete:false,runtimeEligible:false,executable:false}};
}
// Replay explicitly submitted documents against the proposal rebuilt after
// each round. A refusal is recorded as review history, not approval or scope
// exclusion. No round can bypass the existing per-package validation.
function composeExecutionPackageSeries(draft,worksheet,doc,priorDecisions=[]){
 assert(doc?.schemaVersion==='dnd-upstream-source-execution-series.v1'&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.rounds)&&doc.rounds.length>0,'functionalExecutionSeriesInvalid');
 let current=sorted(priorDecisions),reviewed=0,approved=0,declined=0;
 const latest=new Map(),rounds=[];
 const initialPriorFingerprint=digest(current);
 let proposal=prepareExecutionPackages(draft,worksheet,current);
 for(const [index,round] of doc.rounds.entries()){
  const priorFingerprint=digest(current);
  assert(proposal.bindings.prior===priorFingerprint,'functionalExecutionSeriesAccountingMismatch');
  const composed=composeVerifiedPackageDecisions(draft,worksheet,proposal,round,current);
  // Only retain decisions from a fully validated round. Store private
  // literal decisions, including declines, without exposing them in logs.
  const decisions=round.batches.flatMap(b=>b.decisions.decisions);
  for(const d of decisions)latest.set(d.sourceId,d.approved?'approved':'declined');
  current=composed.decisionsDoc.decisions;
  reviewed+=composed.summary.reviewed;approved+=composed.summary.approved;declined+=composed.summary.declined;
  const body={ordinal:index+1,proposalFingerprint:proposal.fingerprint,documentFingerprint:digest(round),priorFingerprint,resultFingerprint:digest(current),summary:composed.summary,document:JSON.parse(JSON.stringify(round))};
  rounds.push({...body,fingerprint:digest(body)});
  if(body.resultFingerprint!==priorFingerprint)proposal=prepareExecutionPackages(draft,worksheet,current);
 }
 const finalProposal=proposal;
 const latestDeclined=[...latest.values()].filter(v=>v==='declined').length;
 const summary={rounds:rounds.length,reviewed,approved,declined,distinctReviewed:latest.size,latestDeclined,priorApproved:priorDecisions.length,totalApproved:current.length,awaitingReview:finalProposal.summary.reviewSources,identityPending:finalProposal.summary.identityPending,remainingPackages:finalProposal.summary.packages,complete:false,runtimeEligible:false,executable:false};
 assert(summary.reviewed===approved+declined&&summary.totalApproved===summary.priorApproved+approved&&latestDeclined<=summary.awaitingReview,'functionalExecutionSeriesAccountingMismatch');
 const receipt={schemaVersion:'dnd-upstream-source-execution-receipt.v1',bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,initialPrior:initialPriorFingerprint,finalPrior:digest(current),finalProposal:finalProposal.fingerprint},rounds,summary,approval:false,complete:false,runtimeEligible:false,executable:false};
 return {decisionsDoc:{...buildDecisionTemplate(draft,worksheet),decisions:current},receipt:{...receipt,fingerprint:digest(receipt)},summary};
}
module.exports={prepareExecutionPackages,composeExecutionPackageDecisions,composeExecutionPackageSeries};
