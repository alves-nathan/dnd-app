'use strict';
// Unsampled selected Homebrew review conversion. Reuse the canonical
// standalone projections from the historical pilot, not its sample limits.
const {collect}=require('./resolver');
const {digest}=require('./integrated-review');
const {readBrewManifest,physicalCandidateId}=require('./homebrew-policy');
const {convertCandidate,makeExplicitIndex,packFor}=require('./homebrew-pilot');
const {definitionIndex}=require('./equipment-converter');
const {extractReferences}=require('./reference-index');
const {inlineEdges,spellLists}=require('./tag-uid-preview');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const fail=code=>{throw Object.assign(Error(code),{code});};
const supported=new Set(['spell','feat','item','baseitem']);
const canonicalKinds=['spell','feat','equipment'];
function collectFunctionalHomebrew(main,brew,plan,mainRuns,validate){
 const {fingerprint,...body}=plan;
 if(digest(body)!==fingerprint||plan.commits.main!==main.commit||plan.commits.homebrew!==brew.commit||typeof validate!=='function')fail('functionalHomebrewPlanInvalid');
 const selected=plan.rows.filter(r=>r.origin==='homebrew'&&r.disposition==='included'&&r.lane==='resolverEntity'&&supported.has(r.kind));
 const result={commit:brew.commit,activation:'review-required',packs:[],diagnostics:[]};
 if(!selected.length)return {stage:'19A.3b',origin:'homebrew',kinds:canonicalKinds,result};
 const eligible=selected.filter(r=>r.homebrewReview);
 const counts={attempted:0,emitted:0,blocked:0};
 const diagnostic=(r,code)=>{result.diagnostics.push({path:r.path,index:r.index,kind:r.kind,source:JSON.parse(r.sourceId)[1],code});counts.blocked++;};
 for(const r of selected)if(!r.homebrewReview)diagnostic(r,'homebrewReviewRequired');
 if(!eligible.length)return {stage:'19A.3b',origin:'homebrew',kinds:canonicalKinds,result};
 const rows=new Map(plan.rows.map(r=>[coord(r),r])),collection=collect(main,brew),manifest=readBrewManifest(brew);
 const records=collection.records,byCoordinate=new Map(records.map(r=>[coord(r),r])),frequency=new Map(),mainKeys=new Set();
 for(const r of records){
  frequency.set(r.id,(frequency.get(r.id)||0)+1);
  if(r.origin==='main')mainKeys.add(r.key);
 }
 const mainItems=mainRuns.flatMap(run=>run.result.packs.flatMap(p=>p.items)).filter(i=>{
  const p=i.provenance;let kind;try{kind=JSON.parse(p.entityKey)[0];}catch{return false;}
  return rows.get(coord({origin:'main',path:p.path,kind,index:p.index}))?.disposition==='included';
 });
 const index=makeExplicitIndex(records,mainItems),base=main.readJson('data/items-base.json');
 // Only exact selected item-type definitions may be consumed.
 const types=(base.itemType??[]).filter((e,i)=>rows.get(coord({origin:'main',path:'data/items-base.json',kind:'itemType',index:i}))?.disposition==='included');
 const defs={types:definitionIndex(types,'abbreviation'),properties:new Map(),masteries:new Map()};
 const used=new Set(mainItems.map(i=>i.id)),groups=new Map();
 for(const row of eligible.sort((a,b)=>cmp(coord(a),coord(b)))){
  counts.attempted++;
  try{
   const raw=byCoordinate.get(coord(row)),binding=row.homebrewReview,source=JSON.parse(row.sourceId)[1],file=manifest.files.get(row.path);
   if(!raw||frequency.get(raw.id)!==1||mainKeys.has(raw.key))fail('homebrewIdentityPending');
   if(raw.blob!==row.blob||raw.entity.source!==source||digest(brew.readJson(row.path)[row.kind][row.index])!==row.valueFingerprint)fail('homebrewInputMismatch');
   const declaration=file?.declarations.find(d=>d.index===binding.declarationIndex&&d.code===source);
   if(!declaration||file.blob!==row.blob||binding.path!==row.path||binding.blob!==row.blob||file.metaIssues.length)fail('homebrewSourceBindingPending');
   // Metadata dependency merging is not implemented yet. Do not bypass
   // includes, otherSources, external or internal copies by using raw fields.
   if(file.dependencies.length)fail('homebrewFileDependencyPending');
   const s={id:binding.sourceId,code:source,fingerprint:binding.sourceFingerprint,classification:binding.classification,rulesEra:binding.rulesEra,
    precedenceScope:'homebrew-source:'+binding.sourceId,publication:{precision:'unknown',date:null,year:null,evidence:'publication-not-established'},review:{usagePolicy:'localReviewOnly'}};
   const item=convertCandidate(raw,{entity:raw.entity,lineage:[]},s,declaration.metadata,{index,defs,commit:brew.commit});
   const edges=[...extractReferences(item,index),...inlineEdges(item,index),...spellLists(item,index)];
   if(edges.some(e=>e.category==='reference'&&e.status!=='resolvedIdentity'||e.status==='resolvedIdentity'&&!index.byId.has(e.targetId)))fail('homebrewExplicitReferencePending');
   if(edges.some(e=>!e.category&&!['resolvedIdentity','editionRequired','selectorPending','conditionalExpressionPending'].includes(e.status)))fail('homebrewStructuredReferencePending');
   if(used.has(item.id)||item.id!==physicalCandidateId(raw))fail('homebrewDuplicatePhysicalId');
   item.provenance.resolverVersion='19A.3b';
   item.metadata.homebrewReview=binding;
   const externalItems=[...new Set([...edges.filter(e=>e.status==='resolvedIdentity').map(e=>e.targetId),...(item.payload.classIds??[])])].map(id=>index.byId.get(id)).filter(Boolean).map(i=>({id:i.id,kind:i.kind,...(i.kind==='condition'?{conditionId:i.payload.conditionId}:{})}));
   if(validate(packFor(item),{externalItems}).ok!==true)fail('homebrewCandidateStagingPending');
   const group=groups.get(item.source.id)||{...packFor(item),id:item.source.id+':functional',metadata:{stage:'19A.3b',activation:'review-required',distribution:'blocked',localOnly:true},items:[]};
   group.items.push(item);groups.set(item.source.id,group);used.add(item.id);counts.emitted++;
  }catch(e){diagnostic(row,e.code||'homebrewConversionPending');}
 }
 result.packs=[...groups.values()].sort((a,b)=>cmp(a.id,b.id)).map(p=>({...p,items:p.items.sort((a,b)=>cmp(a.id,b.id))}));
 if(counts.emitted+counts.blocked!==selected.length)fail('functionalHomebrewAccountingMismatch');
 result.counts=counts;
 return {stage:'19A.3b',origin:'homebrew',kinds:canonicalKinds,result};
}
module.exports={collectFunctionalHomebrew};
