'use strict';
// Partition the entire remaining independent review route, not just a
// repeatedly enlarged prefix. Proposals remain unapproved and private.
const {digest}=require('./integrated-review');
const {buildHomebrewReviewQueue}=require('./functional-homebrew-review-queue');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function prepareStandaloneReviewWaves(draft,worksheet,priorIds=[],{maxSourcesPerEra=64,maxRootRowsPerEra=5000}={}){
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>0,'functionalStandaloneWaveBudgetInvalid');
 const queue=buildHomebrewReviewQueue(draft,worksheet),prior=new Set(priorIds),candidates=new Map(worksheet.candidates.map(c=>[c.selectionId,c]));
 for(const id of prior)assert(candidates.get(id)?.status==='reviewRequired','functionalStandaloneWavePriorInvalid');
 const waves=[],oversized=[],selected=[],byEra={};
 for(const era of ['2014','2024']){
  const eligible=queue.groups.filter(g=>g.route==='standaloneReview'&&g.editionCandidate===era&&!g.members.some(m=>prior.has(m.selectionId))).sort((a,b)=>b.rootRows-a.rootRows||b.classRows-a.classRows||cmp(a.groupId,b.groupId));
  const buckets=[];
  const stats={eligibleSources:eligible.length,eligibleRootRows:0,waves:0,scheduledSources:0,scheduledRootRows:0,oversizedSources:0,oversizedRootRows:0,firstWaveSources:0,firstWaveRootRows:0};
  for(const g of eligible){
   const m=g.members[0],c=candidates.get(m.selectionId);
   assert(g.members.length===1&&c?.status==='reviewRequired'&&c.sourceId===m.sourceId&&c.fingerprint===m.sourceFingerprint&&c.path===g.path&&c.blob===g.blob&&c.fileDeclarationCount===1&&c.fileIndexCount===1&&c.fileMetadataFingerprint&&!c.identityBasis&&c.dependencies.length===0,'functionalStandaloneWaveGroupMismatch');
   const member={selectionId:m.selectionId,sourceId:m.sourceId,sourceFingerprint:m.sourceFingerprint,path:g.path,blob:g.blob,editionCandidate:era,rootRows:g.rootRows,classRows:g.classRows,approved:false,classification:null,rulesEra:null};
   stats.eligibleRootRows+=g.rootRows;
   if(g.rootRows>maxRootRowsPerEra){oversized.push(member);stats.oversizedSources++;stats.oversizedRootRows+=g.rootRows;continue;}
   let bucket=buckets.find(b=>b.members.length<maxSourcesPerEra&&b.rootRows+g.rootRows<=maxRootRowsPerEra);
   if(!bucket){bucket={editionCandidate:era,members:[],rootRows:0,classRows:0};buckets.push(bucket);}
   bucket.members.push(member);bucket.rootRows+=g.rootRows;bucket.classRows+=g.classRows;
   stats.scheduledSources++;stats.scheduledRootRows+=g.rootRows;
  }
  for(const [index,b] of buckets.entries()){
   const decisions=b.members.map(m=>({sourceId:m.sourceId,fingerprint:m.sourceFingerprint,mainCommit:draft.commits.main,homebrewCommit:draft.commits.homebrew,approved:false,reviewer:'',evidence:'',classification:null,rulesEra:null,usagePolicy:'localReviewOnly'}));
   const body={...b,ordinal:index+1,decisionsTemplate:{schemaVersion:'dnd-upstream-functional-review-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions},approval:false,runtimeEligible:false,executable:false};
   waves.push({...body,fingerprint:digest(body)});
  }
  if(buckets.length){selected.push(...buckets[0].members);stats.firstWaveSources=buckets[0].members.length;stats.firstWaveRootRows=buckets[0].rootRows;}
  stats.waves=buckets.length;byEra[era]=stats;
  assert(stats.scheduledSources+stats.oversizedSources===stats.eligibleSources&&stats.scheduledRootRows+stats.oversizedRootRows===stats.eligibleRootRows,'functionalStandaloneWaveCoverageMismatch');
 }
 const all=[...waves.flatMap(w=>w.members),...oversized];
 assert(new Set(all.map(m=>m.selectionId)).size===all.length&&new Set(all.map(m=>m.sourceId)).size===all.length&&all.every(m=>!prior.has(m.selectionId))&&waves.every(w=>w.members.length<=maxSourcesPerEra&&w.rootRows<=maxRootRowsPerEra),'functionalStandaloneWaveCoverageMismatch');
 const priorStandalone=queue.groups.filter(g=>g.route==='standaloneReview'&&g.members.some(m=>prior.has(m.selectionId))).length;
 assert(all.length+priorStandalone===(queue.summary.byRoute.standaloneReview?.sources??0),'functionalStandaloneWaveCoverageMismatch');
 const body={schemaVersion:'dnd-upstream-standalone-review-waves.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,queue:queue.fingerprint},priorSelectionIds:[...prior].sort(),waves,oversized,selected,summary:{byEra,priorStandalone,remainingSources:all.length,remainingRootRows:all.reduce((n,m)=>n+m.rootRows,0),waveCount:waves.length,firstWaveSources:selected.length,firstWaveRootRows:selected.reduce((n,m)=>n+m.rootRows,0),maxSourcesPerEra,maxRootRowsPerEra},scope:'privateStandaloneReviewWavesOnly',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={prepareStandaloneReviewWaves};
