'use strict';
// Deterministic, bounded CI conversion cohort. This never writes a real
// approval or infers a rules edition from dates or source names.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const reasons=new Set(['ambiguousOrMissingDeclaration','mainNamespaceCollision','indexDeclarationMismatch','fileMetadataInvalid']);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function prepareRehearsalBatch(draft,worksheet,controlIds,{maxSourcesPerEra=24,maxRootRowsPerEra=600}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const sources=new Map(draft.sources.map(s=>[s.id,s])),controls=new Set(controlIds),seen=new Set(),paths=new Set(),byEra={'2014':{eligible:0,selected:0,rootRows:0},'2024':{eligible:0,selected:0,rootRows:0}},identityReasons={},editionCandidates={'2014':0,'2024':0,unknown:0};
 const candidates=[];
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');
  seen.add(c.selectionId);
  if(c.status==='identityPending'){
   for(const reason of new Set(c.reasons))bump(identityReasons,reasons.has(reason)?reason:'other');
   continue;
  }
  assert(c.status==='reviewRequired','functionalRehearsalBatchStatusInvalid');
  const era=['2014','2024'].includes(c.editionCandidate)?c.editionCandidate:'unknown';editionCandidates[era]++;
  if(controls.has(c.selectionId)){paths.add(c.path);continue;}
  // Only uniquely indexed single-source files with explicit edition and no
  // declared external metadata dependencies enter this first expansion.
  if(era==='unknown'||!c.fileMetadataFingerprint||!Array.isArray(c.dependencies)||c.dependencies.length)continue;
  const rootRows=s.observations.resolverRows+s.observations.otherRootRows;
  assert(Number.isSafeInteger(rootRows)&&rootRows>=0,'functionalRehearsalBatchRowsInvalid');
  if(!rootRows||!s.observations.resolverRows)continue;
  byEra[era].eligible++;
  candidates.push({selectionId:c.selectionId,sourceId:c.sourceId,path:c.path,rulesEra:era,rootRows});
 }
 const selected=[];
 for(const c of candidates.sort((a,b)=>cmp(a.selectionId,b.selectionId))){
  const t=byEra[c.rulesEra];
  if(paths.has(c.path)||t.selected>=maxSourcesPerEra||t.rootRows+c.rootRows>maxRootRowsPerEra)continue;
  paths.add(c.path);t.selected++;t.rootRows+=c.rootRows;selected.push(c);
 }
 return {selected,summary:{byEra,identityReasons,editionCandidates,additionalSources:selected.length,maxSourcesPerEra,maxRootRowsPerEra},scope:'disposableConversionBatchOnly',runtimeEligible:false,executable:false};
}
// Expand the disposable regression cohort without replacing the earlier
// standalone controls. A declared Main dependency is only a candidate:
// conversion still verifies the exact selected kind/source and endpoints.
function prepareMainDependencyBatch(draft,worksheet,priorIds,{maxSourcesPerEra=8,maxRootRowsPerEra=200}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
 const sources=new Map(draft.sources.map(s=>[s.id,s])),main=new Map(),brew=new Set(),seen=new Set(),prior=new Set(priorIds),paths=new Set();
 for(const s of draft.sources){
  const code=norm(s.source);if(!code)continue;
  if(s.origin==='homebrew')brew.add(code);
  else if(s.origin==='main'){const list=main.get(code)||[];list.push(s);main.set(code,list);}
 }
 const byEra={'2014':{eligible:0,selected:0,rootRows:0},'2024':{eligible:0,selected:0,rootRows:0}},candidates=[];
 const isMainDependency=d=>{
  const code=norm(d?.code),matches=main.get(code)||[];
  return d?.field==='dependencies'&&typeof d.kind==='string'&&code&&!brew.has(code)&&matches.length===1&&Object.hasOwn(matches[0].coverage??{},d.kind)&&matches[0].coverage[d.kind].observed>0;
 };
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');seen.add(c.selectionId);
  if(prior.has(c.selectionId)){if(c.path)paths.add(c.path);continue;}
  if(c.status!=='reviewRequired'||!Object.hasOwn(byEra,c.editionCandidate)||!c.fileMetadataFingerprint||!Array.isArray(c.dependencies)||!c.dependencies.length||!c.dependencies.every(isMainDependency))continue;
  const rootRows=s.observations.resolverRows+s.observations.otherRootRows;
  assert(Number.isSafeInteger(rootRows)&&rootRows>=0,'functionalRehearsalBatchRowsInvalid');
  if(!s.observations.resolverRows)continue;
  byEra[c.editionCandidate].eligible++;
  candidates.push({selectionId:c.selectionId,sourceId:c.sourceId,path:c.path,rulesEra:c.editionCandidate,rootRows});
 }
 const selected=[];
 for(const c of candidates.sort((a,b)=>cmp(a.selectionId,b.selectionId))){
  const t=byEra[c.rulesEra];
  if(paths.has(c.path)||t.selected>=maxSourcesPerEra||t.rootRows+c.rootRows>maxRootRowsPerEra)continue;
  paths.add(c.path);t.selected++;t.rootRows+=c.rootRows;selected.push(c);
 }
 return {selected,summary:{byEra,additionalSources:selected.length,maxSourcesPerEra,maxRootRowsPerEra},scope:'disposableMainDependencyBatchOnly',runtimeEligible:false,executable:false};
}
module.exports={prepareRehearsalBatch,prepareMainDependencyBatch};
