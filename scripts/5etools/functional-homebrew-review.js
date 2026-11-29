'use strict';
// Functional review authorization is distinct from source selection.
// Bind the same evidence fingerprint as the historical Homebrew policy;
// neither selection nor an approval grants distribution/runtime rights.
const {readBrewManifest,sourceId}=require('./homebrew-policy');
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const norm=v=>text(v)?v.trim().toLowerCase():'';
function buildHomebrewReviewBindings(snapshot,inventory,commits,sourceDecisions,decisions=[]){
 assert(Array.isArray(decisions),'functionalHomebrewReviewInvalid');
 const bindings=new Map();
 if(!decisions.length)return bindings;
 const manifest=readBrewManifest(snapshot),declarations=new Map(),mainCodes=new Set(inventory.sources.filter(s=>s.origin==='main').map(s=>norm(s.code)));
 for(const f of manifest.files.values())for(const d of f.declarations){
  const key=norm(d.code),rows=declarations.get(key)||[];rows.push({f,d});declarations.set(key,rows);
 }
 const known=new Map([...manifest.indexed.keys()].map(code=>[sourceId(code),code])),seen=new Set();
 for(const decision of decisions){
  assert(decision&&text(decision.sourceId)&&!seen.has(decision.sourceId),'functionalHomebrewReviewInvalid');seen.add(decision.sourceId);
  const code=known.get(decision.sourceId),idx=manifest.indexed.get(code)||[],decl=declarations.get(code)||[];
  assert(idx.length===1&&decl.length===1&&!mainCodes.has(code),'functionalHomebrewSourceIdentityPending');
  const {f,d}=decl[0],selectionId=JSON.stringify(['homebrew',d.code]);
  assert(idx[0].path===f.path&&idx[0].code===d.code&&f.metaIssues.length===0&&sourceDecisions.get(selectionId)==='include','functionalHomebrewSourceIdentityPending');
  const fingerprint=digest({commits:{main:commits.main,homebrew:commits.homebrew},path:f.path,blob:f.blob,source:d.metadata,metaEdition:f.edition,licenseHints:[...f.licenseHints,...d.licenseHints]});
  assert(snapshot.commit===commits.homebrew&&decision.homebrewCommit===commits.homebrew&&decision.mainCommit===commits.main&&decision.fingerprint===fingerprint,'functionalHomebrewReviewStale');
  assert(decision.approved===true&&text(decision.reviewer)&&text(decision.evidence)&&['homebrew','third-party'].includes(decision.classification)&&['2014','2024','unknown'].includes(decision.rulesEra)&&decision.usagePolicy==='localReviewOnly','functionalHomebrewReviewNotAuthorized');
  bindings.set(selectionId,{sourceId:decision.sourceId,sourceFingerprint:fingerprint,decisionFingerprint:digest(decision),path:f.path,blob:f.blob,declarationIndex:d.index,
   classification:decision.classification,rulesEra:decision.rulesEra,distribution:'blocked',activation:'review-required',
   ...(f.indexCodes.length===1&&f.declarations.length===1?{fileMetadataFingerprint:digest(snapshot.readJson(f.path)._meta)}:{})});
 }
 return bindings;
}
function reviewForRow(row,bindings){
 if(row.origin!=='homebrew'||row.disposition!=='included')return null;
 const b=bindings.get(row.sourceId);
 if(!b||b.path!==row.path||b.blob!==row.blob)return null;
 if(row.attribution==='explicitRecord'&&row.rootArray===true)return b;
 // Only the complete _meta object of a uniquely indexed and declared
 // file is eligible; never attribute shared metadata to one source.
 if(row.kind==='_meta'&&row.lane==='supportMetadata'&&row.attribution==='uniqueIndexedFile'&&row.rootArray===false&&row.index===null&&b.fileMetadataFingerprint&&row.valueFingerprint===b.fileMetadataFingerprint)return b;
 return null;
}
module.exports={buildHomebrewReviewBindings,reviewForRow};
