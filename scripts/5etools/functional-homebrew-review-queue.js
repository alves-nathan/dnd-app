'use strict';
// Review work inventory, not an approval or inferred edition assignment.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sealed=x=>{const {fingerprint,...body}=x;return digest(body)===fingerprint;};
const count=n=>{assert(Number.isSafeInteger(n)&&n>=0,'functionalHomebrewReviewQueueRowsInvalid');return n;};
const classKinds=['class','subclass','classFeature','subclassFeature'];
function buildHomebrewReviewQueue(draft,worksheet){
 assert(draft.schemaVersion==='dnd-upstream-functional-corpus.v1'&&draft.executable===false&&sealed(draft)&&worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.executable===false&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&sealed(worksheet),'functionalHomebrewReviewQueueBindingMismatch');
 const sources=new Map(draft.sources.map(s=>[s.id,s])),seen=new Set(),files=new Map(),groups=[];
 const summary={sources:0,rootRows:0,classRows:0,byRoute:{},byEra:{'2014':0,'2024':0,unknown:0}};
 const add=(route,list,era,path)=>{
  const members=list.map(({candidate:c,rootRows,classRows})=>({selectionId:c.selectionId,sourceId:c.sourceId,rootRows,classRows,...(c.status==='reviewRequired'?{sourceFingerprint:c.fingerprint,declarationIndex:c.declarationIndex,editionCandidate:c.editionCandidate}:{reasons:c.reasons}),approved:false,classification:null,rulesEra:null})).sort((a,b)=>cmp(a.selectionId,b.selectionId));
  const rootRows=members.reduce((n,r)=>n+r.rootRows,0),classRows=members.reduce((n,r)=>n+r.classRows,0);
  const body={route,editionCandidate:era,...(path?{path,blob:list[0].candidate.blob,dependencies:list[0].candidate.dependencies}:{}),members,rootRows,classRows,decision:'unresolved',approval:false,runtimeEligible:false,executable:false};
  groups.push({...body,groupId:'brew-review:'+digest([route,path??null,members.map(m=>m.selectionId)]),fingerprint:digest(body)});
  const t=summary.byRoute[route]??={groups:0,sources:0,rootRows:0,classRows:0};
  t.groups++;t.sources+=members.length;t.rootRows+=rootRows;t.classRows+=classRows;
  summary.sources+=members.length;summary.rootRows+=rootRows;summary.classRows+=classRows;summary.byEra[era]+=members.length;
 };
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalHomebrewReviewQueueSourceMismatch');
  seen.add(c.selectionId);
  const rootRows=count(s.observations.resolverRows)+count(s.observations.otherRootRows);
  const classRows=classKinds.reduce((n,k)=>n+count(s.coverage?.[k]?.observed??0),0);
  assert(classRows<=s.observations.resolverRows,'functionalHomebrewReviewQueueRowsInvalid');
  const row={candidate:c,rootRows,classRows};
  if(c.status==='identityPending'){add('identityResolution',[row],'unknown');continue;}
  assert(c.status==='reviewRequired'&&typeof c.path==='string'&&c.path&&Array.isArray(c.dependencies),'functionalHomebrewReviewQueueSourceMismatch');
  if(c.identityBasis==='isolatedPhysicalDeclaration'){add('isolatedPhysicalReview',[row],['2014','2024'].includes(c.editionCandidate)?c.editionCandidate:'unknown',c.path);continue;}
  const group=files.get(c.path)||[];group.push(row);files.set(c.path,group);
 }
 for(const [path,list] of files){
  const first=list[0].candidate,n=first.fileDeclarationCount,idx=first.fileIndexCount;
  const era=['2014','2024'].includes(first.editionCandidate)&&list.every(r=>r.candidate.editionCandidate===first.editionCandidate)?first.editionCandidate:'unknown';
  const complete=Number.isSafeInteger(n)&&n===list.length&&n>0&&Number.isSafeInteger(idx)&&idx>=0&&idx<=n&&new Set(list.map(r=>r.candidate.declarationIndex)).size===n&&list.every(({candidate:c})=>c.blob===first.blob&&c.fileDeclarationCount===n&&c.fileIndexCount===idx&&Number.isSafeInteger(c.declarationIndex)&&c.declarationIndex>=0&&c.declarationIndex<n&&digest(c.dependencies)===digest(first.dependencies));
  let route;
  if(!complete)route='incompleteFileReview';
  else if(era==='unknown')route='editionReview';
  else if(first.dependencies.length)route='dependencyReview';
  else if(idx!==n||list.some(r=>r.candidate.identityBasis))route='physicalIdentityReview';
  else if(n>1)route='multiSourceReview';
  else if(!first.fileMetadataFingerprint)route='incompleteFileReview';
  else route='standaloneReview';
  add(route,list,era,path);
 }
 assert(summary.sources===worksheet.counts.selected&&summary.byRoute.identityResolution?.sources===worksheet.counts.identityPending||summary.sources===worksheet.counts.selected&&worksheet.counts.identityPending===0&&!summary.byRoute.identityResolution,'functionalHomebrewReviewQueueCoverageMismatch');
 assert(summary.sources===worksheet.counts.reviewRequired+worksheet.counts.identityPending,'functionalHomebrewReviewQueueCoverageMismatch');
 groups.sort((a,b)=>b.classRows-a.classRows||b.rootRows-a.rootRows||cmp(a.groupId,b.groupId));
 const body={schemaVersion:'dnd-upstream-homebrew-review-queue.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint},summary,groups,scope:'privateReviewProposalsOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildHomebrewReviewQueue};
