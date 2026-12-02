'use strict';
// Source-identity evidence is distinct from raw entity equivalence. No alias,
// reclassification, upstream patch, source approval or exclusion is applied.
const {digest}=require('./integrated-review');
const {readBrewManifest,sourceId}=require('./homebrew-policy');
const {inspectHomebrewSources}=require('./functional-homebrew-review');
const {selectFunctionalCorpus}=require('./functional-corpus');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sealed=x=>{const {fingerprint,...body}=x;return digest(body)===fingerprint;};
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const knownReasons=new Set(['ambiguousOrMissingDeclaration','mainNamespaceCollision','indexDeclarationMismatch','fileMetadataInvalid']);
function buildSourceIdentityEvidence(snapshot,inventory,draft,selection,worksheet,plan,reconciliation){
 const scope=selectFunctionalCorpus(draft,selection),decisions=new Map(scope.sources.map(s=>[s.id,s.decision?.disposition??null]));
 assert(snapshot.commit===draft.commits.homebrew&&digest(inventory)===draft.bindings.inventory&&digest(inventory.commits)===digest({main:draft.commits.main,homebrew:draft.commits.homebrew})&&worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&sealed(worksheet)&&worksheet.corpusFingerprint===draft.fingerprint&&worksheet.scopeFingerprint===scope.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&sealed(plan)&&plan.bindings.corpus===draft.fingerprint&&plan.bindings.scope===scope.fingerprint&&digest(plan.commits)===digest(draft.commits)&&reconciliation.schemaVersion==='dnd-upstream-identity-reconciliation.v1'&&sealed(reconciliation)&&reconciliation.bindings.inputPlan===plan.fingerprint&&reconciliation.bindings.worksheet===worksheet.fingerprint&&digest(reconciliation.commits)===digest(draft.commits)&&reconciliation.approval===false&&reconciliation.runtimeEligible===false,'functionalSourceIdentityEvidenceBindingMismatch');
 const rebuilt=[...inspectHomebrewSources(snapshot,inventory,draft.commits,decisions).values()].sort((a,b)=>cmp(a.selectionId,b.selectionId));
 assert(digest(rebuilt)===digest(worksheet.candidates),'functionalSourceIdentityEvidenceWorksheetMismatch');
 const pending=new Map(worksheet.candidates.filter(c=>c.status==='identityPending').map(c=>[c.selectionId,c]));
 const manifest=readBrewManifest(snapshot,{includeUnindexed:true}),declarations=new Map(),mainCodes=new Map(),brewCodes=new Map();
 function push(map,k,v){const a=map.get(k)||[];a.push(v);map.set(k,a);}
 for(const f of manifest.files.values())for(const d of f.declarations)push(declarations,norm(d.code),{path:f.path,blob:f.blob,index:d.index,code:d.code,metadataFingerprint:digest(d.metadata),editionCandidate:f.editionCandidate,metaIssues:[...f.metaIssues].sort(cmp),fileDeclarationCount:f.declarations.length,fileIndexCount:f.indexCodes.length});
 for(const s of scope.sources){
  if(!norm(s.source))continue;
  push(s.origin==='main'?mainCodes:brewCodes,norm(s.source),s.id);
 }
 for(const s of inventory.sources)if(s.origin==='main'&&norm(s.code)){
  const key=norm(s.code),id=JSON.stringify(['main',s.code]);
  if(!(mainCodes.get(key)||[]).includes(id))push(mainCodes,key,id);
 }
 const recRows=new Map(reconciliation.rows.map(r=>[r.coordinate,r])),recSources=new Map(reconciliation.sources.map(s=>[s.sourceId,s])),bySource=new Map();
 assert(recRows.size===reconciliation.rows.length&&recSources.size===pending.size,'functionalSourceIdentityEvidenceCoverageMismatch');
 for(const r of plan.rows){
  if(r.origin!=='homebrew'||r.disposition!=='included'||!pending.has(r.sourceId))continue;
  const l=recRows.get(coord(r));
  assert(l&&l.sourceId===r.sourceId&&l.blob===r.blob&&l.inputFingerprint===r.valueFingerprint&&l.ledgerStatus==='homebrewPending'&&!r.homebrewReview,'functionalSourceIdentityEvidenceRowMismatch');
  push(bySource,r.sourceId,{coordinate:coord(r),path:r.path,blob:r.blob,kind:r.kind,inputFingerprint:r.valueFingerprint,attribution:r.attribution,rawEquivalence:l.status});
 }
 const summary={pendingSources:pending.size,withSelectedRows:0,withoutSelectedRows:0,selectedRows:0,byReason:{},byRoute:{},rowsByRoute:{},byIndexCardinality:{},byDeclarationCardinality:{},selectedByDeclarationEvidence:{},selectedRowsByDeclarationEvidence:{}};
 const records=[];
 for(const [id,c] of pending){
  const code=JSON.parse(id)[1],key=norm(code),idx=(manifest.indexed.get(key)||[]).map(v=>({...v,blob:snapshot.files.get(v.path)})).sort((a,b)=>cmp(a.path,b.path)||cmp(a.code,b.code)),decl=(declarations.get(key)||[]).sort((a,b)=>cmp(a.path,b.path)||a.index-b.index),rows=(bySource.get(id)||[]).sort((a,b)=>cmp(a.coordinate,b.coordinate)),m=(mainCodes.get(key)||[]).sort(cmp),b=(brewCodes.get(key)||[]).sort(cmp);
  assert(c.sourceId===sourceId(code)&&Array.isArray(c.reasons)&&c.reasons.length>0&&c.reasons.every(r=>knownReasons.has(r))&&recSources.has(id)&&digest(recSources.get(id).reasons)===digest(c.reasons),'functionalSourceIdentityEvidenceCandidateMismatch');
  const cardinality=n=>n===0?'none':n===1?'one':'multiple';
  const route=!rows.length?'noSelectedContentReview':m.length?'namespaceReview':b.length>1?'caseCollisionReview':idx.length!==1||decl.length!==1?'declarationReview':c.reasons.includes('fileMetadataInvalid')?'metadataReview':'indexBindingReview';
  const rowFiles=[...new Set(rows.map(r=>r.path))].sort(cmp);
  const exact=decl.filter(v=>v.code===code),sameFile=exact.filter(v=>rowFiles.length===1&&rowFiles[0]===v.path);
  const declarationEvidence=!decl.length?'noDeclaration':decl.length>1?'ambiguousDeclaration':!exact.length?'literalCodeMismatch':!sameFile.length?'declarationOutsideSelectedFile':idx.length?'indexedDeclarationPending':decl[0].fileDeclarationCount>1?'unindexedMultiDeclarationPending':'unindexedSingleDeclarationPending';
  if(rows.length){bump(summary.selectedByDeclarationEvidence,declarationEvidence);bump(summary.selectedRowsByDeclarationEvidence,declarationEvidence,rows.length);}
  const body={selectionId:id,sourceId:c.sourceId,reasons:c.reasons,route,declarationEvidence,indexEntries:idx,declarations:decl,mainNamespaceCandidates:m,brewNamespaceCandidates:b,selectedRows:rows,rowFiles,decision:'unresolved',approval:false,runtimeEligible:false,executable:false};
  records.push({...body,fingerprint:digest(body)});
  bump(summary,rows.length?'withSelectedRows':'withoutSelectedRows');summary.selectedRows+=rows.length;
  for(const reason of new Set(c.reasons))bump(summary.byReason,reason);
  bump(summary.byRoute,route);bump(summary.rowsByRoute,route,rows.length);
  bump(summary.byIndexCardinality,cardinality(idx.length));bump(summary.byDeclarationCardinality,cardinality(decl.length));
 }
 assert(records.length===pending.size&&summary.withSelectedRows===reconciliation.summary.observedSources&&summary.selectedRows===reconciliation.summary.rows&&summary.selectedRows===recRows.size&&summary.withSelectedRows+summary.withoutSelectedRows===summary.pendingSources,'functionalSourceIdentityEvidenceCoverageMismatch');
 const body={schemaVersion:'dnd-upstream-source-identity-evidence.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,worksheet:worksheet.fingerprint,inputPlan:plan.fingerprint,reconciliation:reconciliation.fingerprint},summary,records:records.sort((a,b)=>cmp(a.selectionId,b.selectionId)),scope:'privateSourceIdentityEvidenceOnly',identityMigration:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildSourceIdentityEvidence};
