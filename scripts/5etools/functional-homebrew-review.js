'use strict';
// Functional review authorization is distinct from source selection.
// Bind the same evidence fingerprint as the historical Homebrew policy;
// neither selection nor an approval grants distribution/runtime rights.
const {readBrewManifest,sourceId}=require('./homebrew-policy');
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const norm=v=>text(v)?v.trim().toLowerCase():'';
function inspectHomebrewSources(snapshot,inventory,commits,sourceDecisions){
 assert(snapshot.commit===commits.homebrew,'functionalHomebrewReviewStale');
 const candidates=new Map();
 const manifest=readBrewManifest(snapshot,{includeUnindexed:true}),declarations=new Map(),mainCodes=new Set(inventory.sources.filter(s=>s.origin==='main').map(s=>norm(s.code)));
 const allMainCodes=new Set(mainCodes),brewSelectionCounts=new Map();
 for(const selectionId of sourceDecisions.keys()){
  const [origin,code]=JSON.parse(selectionId),normalized=norm(code);if(!normalized)continue;
  if(origin==='main')allMainCodes.add(normalized);
  if(origin==='homebrew')brewSelectionCounts.set(normalized,(brewSelectionCounts.get(normalized)||0)+1);
 }
 for(const f of manifest.files.values())for(const d of f.declarations){
  const key=norm(d.code),rows=declarations.get(key)||[];rows.push({f,d});declarations.set(key,rows);
 }
 for(const [selectionId,disposition] of sourceDecisions){
  const [origin,exactCode]=JSON.parse(selectionId);
  if(origin!=='homebrew'||disposition!=='include'||!text(exactCode))continue;
  const code=norm(exactCode),id=sourceId(code),idx=manifest.indexed.get(code)||[],decl=declarations.get(code)||[];
  const reasons=[],{f,d}=decl[0]||{};
  // A physical recovery is allowed only for an exact, globally unique
  // declaration absent from the generated index, with matching explicit
  // root evidence. Multi-declaration files require complete file evidence.
  let identityBasis;
  if(decl.length===1&&d.code===exactCode&&!f.metaIssues.length&&!allMainCodes.has(code)&&brewSelectionCounts.get(code)===1){
   // A second, independently declared source can be missing from the
   // generated index even though its file is already scanned. Require
   // every existing index entry in that file to have an exact, globally
   // unique declaration in the same file. Never repair a wrong path,
   // merge case aliases, or authorize shared metadata.
   const physical=!idx.length&&f.indexCodes.length===0&&f.declarations.length===1;
   const partial=!idx.length&&f.indexCodes.length>0&&f.indexCodes.length<f.declarations.length&&
    f.declarations.every(v=>(declarations.get(norm(v.code))||[]).length===1)&&
    f.indexCodes.every(v=>{
     const entries=manifest.indexed.get(norm(v))||[],matches=declarations.get(norm(v))||[];
     return entries.length===1&&entries[0].path===f.path&&entries[0].code===v&&matches.length===1&&matches[0].f.path===f.path&&matches[0].d.code===v&&!allMainCodes.has(norm(v));
    });
   // A wholly unindexed file with several independent declarations can
   // be reviewed only as a complete file. Do not infer missing metadata,
   // merge case aliases, or recover files with unresolved dependencies.
   const multiPhysical=!idx.length&&f.indexCodes.length===0&&f.declarations.length>1&&f.dependencies.length===0&&['2014','2024'].includes(f.editionCandidate)&&
    f.declarations.every(v=>{
     const n=norm(v.code),id=JSON.stringify(['homebrew',v.code]);
     return (declarations.get(n)||[]).length===1&&!(manifest.indexed.get(n)||[]).length&&!allMainCodes.has(n)&&brewSelectionCounts.get(n)===1&&sourceDecisions.get(id)==='include';
    });
   const isolatedPhysical=!idx.length&&f.indexCodes.length===0&&f.declarations.length>1;
   if(physical||partial||multiPhysical||isolatedPhysical){
    const raw=snapshot.readJson(f.path),rootCodes=new Set();
    for(const [kind,values] of Object.entries(raw))if(!kind.startsWith('_')&&Array.isArray(values))for(const v of values){
     const source=text(v?.source)?v.source:kind==='magicvariant'&&text(v?.inherits?.source)?v.inherits.source:null;
     if(source)rootCodes.add(source);
    }
    const completeMulti=multiPhysical&&f.declarations.every(v=>rootCodes.has(v.code))&&[...rootCodes].every(code=>f.declarations.some(v=>v.code===code));
    if(rootCodes.has(exactCode)&&(physical||partial||completeMulti))identityBasis=physical||completeMulti?'unindexedPhysicalDeclaration':'partiallyIndexedPhysicalDeclaration';
    // A unique literal declaration proves only its own physical identity.
    // If sibling declarations cannot form a complete file, retain this
    // source as reference-only after explicit review. Do not grant any
    // sibling, metadata merge, definition or canonical projection.
    else if(isolatedPhysical&&rootCodes.has(exactCode)&&[...rootCodes].filter(v=>norm(v)===code).length===1)identityBasis='isolatedPhysicalDeclaration';
   }
  }
  if(!identityBasis&&(idx.length!==1||decl.length!==1))reasons.push('ambiguousOrMissingDeclaration');
  if(allMainCodes.has(code))reasons.push('mainNamespaceCollision');
  if(!identityBasis&&f&&(idx[0]?.path!==f.path||idx[0]?.code!==d.code||d.code!==exactCode))reasons.push('indexDeclarationMismatch');
  if(f?.metaIssues.length)reasons.push('fileMetadataInvalid');
  if(reasons.length){candidates.set(selectionId,{selectionId,sourceId:id,status:'identityPending',reasons});continue;}
  const fingerprint=digest({commits:{main:commits.main,homebrew:commits.homebrew},path:f.path,blob:f.blob,source:d.metadata,metaEdition:f.edition,licenseHints:[...f.licenseHints,...d.licenseHints],...(identityBasis?{identityBasis}:{})});
  candidates.set(selectionId,{selectionId,sourceId:id,status:'reviewRequired',path:f.path,blob:f.blob,declarationIndex:d.index,fingerprint,editionCandidate:f.editionCandidate,sourceMetadata:d.metadata,licenseHints:[...f.licenseHints,...d.licenseHints],dependencies:f.dependencies,fileDeclarationCount:f.declarations.length,fileIndexCount:f.indexCodes.length,...(identityBasis?{identityBasis}:{}),
   ...(f.indexCodes.length===1&&f.declarations.length===1?{fileMetadataFingerprint:digest(snapshot.readJson(f.path)._meta)}:{})});
 }
 return candidates;
}
function buildHomebrewReviewBindings(snapshot,inventory,commits,sourceDecisions,decisions=[]){
 assert(Array.isArray(decisions),'functionalHomebrewReviewInvalid');
 const bindings=new Map();if(!decisions.length)return bindings;
 return bindInspectedSources(snapshot,commits,inspectHomebrewSources(snapshot,inventory,commits,sourceDecisions),decisions);
}
// Private: only candidates produced in this invocation may enter this path.
function bindInspectedSources(snapshot,commits,candidates,decisions){
 assert(Array.isArray(decisions),'functionalHomebrewReviewInvalid');
 const bindings=new Map(),known=new Map([...candidates.values()].filter(c=>c.status==='reviewRequired').map(c=>[c.sourceId,c])),seen=new Set();
 for(const decision of decisions){
  assert(decision&&text(decision.sourceId)&&!seen.has(decision.sourceId),'functionalHomebrewReviewInvalid');seen.add(decision.sourceId);
  const c=known.get(decision.sourceId);
  assert(c,'functionalHomebrewSourceIdentityPending');
  const {selectionId,fingerprint}=c;
  assert(snapshot.commit===commits.homebrew&&decision.homebrewCommit===commits.homebrew&&decision.mainCommit===commits.main&&decision.fingerprint===fingerprint,'functionalHomebrewReviewStale');
  assert(decision.approved===true&&text(decision.reviewer)&&text(decision.evidence)&&['homebrew','third-party'].includes(decision.classification)&&['2014','2024','unknown'].includes(decision.rulesEra)&&decision.usagePolicy==='localReviewOnly','functionalHomebrewReviewNotAuthorized');
  bindings.set(selectionId,{sourceId:decision.sourceId,sourceFingerprint:fingerprint,decisionFingerprint:digest(decision),path:c.path,blob:c.blob,declarationIndex:c.declarationIndex,
   classification:decision.classification,rulesEra:decision.rulesEra,...(c.identityBasis?{identityBasis:c.identityBasis}:{}),distribution:'blocked',activation:'review-required',
   ...(c.fileMetadataFingerprint?{fileMetadataFingerprint:c.fileMetadataFingerprint}:{})});
 }
 return bindings;
}
// Both outputs derive from one fresh immutable-snapshot inspection. No
// externally supplied candidate map, persistent cache or skipped approval checks.
function inspectAndBindHomebrewSources(snapshot,inventory,commits,sourceDecisions,decisions=[]){
 const candidates=inspectHomebrewSources(snapshot,inventory,commits,sourceDecisions);
 const bindings=bindInspectedSources(snapshot,commits,candidates,decisions);
 return {candidates,bindings};
}
// One synchronous transition against immutable snapshot inputs. The
// callback sees a detached copy, never the authoritative candidate map or
// a reusable binder. Both prior and final decisions are independently bound.
function inspectAndBindHomebrewTransition(snapshot,inventory,commits,sourceDecisions,prior,derive){
 const candidates=inspectHomebrewSources(snapshot,inventory,commits,sourceDecisions);
 const priorBindings=bindInspectedSources(snapshot,commits,candidates,prior);
 const detached=new Map([...candidates].map(([k,v])=>[k,JSON.parse(JSON.stringify(v))]));
 const result=derive(detached);
 const bindings=bindInspectedSources(snapshot,commits,candidates,result.decisions);
 return {result,bindings,priorBindings};
}
function reviewForRow(row,bindings){
 if(row.origin!=='homebrew'||row.disposition!=='included')return null;
 const b=bindings.get(row.sourceId);
 if(!b||b.path!==row.path||b.blob!==row.blob)return null;
 if(b.identityBasis==='isolatedPhysicalDeclaration'&&(!['unscannedEntity','otherCollection'].includes(row.lane)||row.attribution!=='explicitRecord'||row.rootArray!==true))return null;
 if(row.attribution==='explicitRecord'&&row.rootArray===true)return b;
 // Only the complete _meta object of a uniquely indexed and declared
 // file is eligible; never attribute shared metadata to one source.
 if(row.kind==='_meta'&&row.lane==='supportMetadata'&&row.attribution==='uniqueIndexedFile'&&row.rootArray===false&&row.index===null&&b.fileMetadataFingerprint&&row.valueFingerprint===b.fileMetadataFingerprint)return b;
 return null;
}
module.exports={buildHomebrewReviewBindings,reviewForRow,inspectHomebrewSources,inspectAndBindHomebrewSources,inspectAndBindHomebrewTransition};
