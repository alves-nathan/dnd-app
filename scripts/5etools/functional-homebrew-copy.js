'use strict';
// Preflight every exact copy edge before invoking the existing bounded resolver.
// No template execution, undeclared cross-file inheritance or version expansion.
const {makeResolver}=require('./resolver');
const {digest}=require('./integrated-review');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fail=code=>{throw Object.assign(Error(code),{code});};
function createApprovedCopyResolver(records,rows,manifest,scope,mainIndex,commits){
 const resolver=makeResolver(records,{functionalMods:true});
 const unique=new Map();
 for(const r of records)unique.set(r.id,unique.has(r.id)?null:r);
 function resolve(root){
  if(!Object.hasOwn(root.entity,'_copy'))return {entity:root.entity,lineage:[]};
  const rootRow=rows.get(coord(root)),era=rootRow?.homebrewReview?.rulesEra;
  if(!['2014','2024'].includes(era))fail('homebrewCopyEditionPending');
  const seen=new Set(),chain=[];
  let current=root;
  for(;;){
   if(seen.has(current.id))fail('homebrewCopyCycle');
   if(seen.size>=100)fail('homebrewCopyDepthPending');
   seen.add(current.id);
   const row=rows.get(coord(current)),raw=current.entity;
   if(unique.get(current.id)!==current||row?.disposition!=='included'||row.blob!==current.blob||
      digest(raw)!==row.valueFingerprint||row.sourceId!==JSON.stringify([current.origin,raw.source]))fail('homebrewCopyInputPending');
   if(['_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k)))fail('homebrewCopyVersionOrTemplatePending');
   if(current.origin==='homebrew'){
    const b=row.homebrewReview,node=scope.nodes.get(current.path);
    if(!b||b.path!==current.path||b.blob!==current.blob||b.rulesEra!==era||node?.status!=='scopeReady')fail('homebrewCopyApprovalPending');
   }else{
    const link=mainIndex.lookup('main',[current.kind],{name:raw.name,source:raw.source});
    if(link.status!=='resolvedIdentity'||mainIndex.byId.get(link.targetId)?.source.rulesEra!==era)fail('homebrewCopyMainEndpointPending');
   }
   if(current!==root)chain.push({origin:current.origin,commit:commits[current.origin],path:current.path,kind:current.kind,index:current.index,blob:current.blob,key:current.key,
    sourceId:row.sourceId,inputFingerprint:row.valueFingerprint});
   if(!Object.hasOwn(raw,'_copy'))break;
   const c=raw._copy;
   if(!rec(c)||!norm(c.name)||!norm(c.source)||Object.hasOwn(c,'_templates'))fail('homebrewCopyQualifierPending');
   const code=norm(c.source);
   if(scope.mainCodes.has(code)&&scope.brewCodes.has(code))fail('homebrewCopyNamespaceCollision');
   const base=resolver.lookup(current.origin,current.kind,c);
   if(base.entity.source!==c.source||norm(base.entity.name)!==norm(c.name))fail('homebrewCopyQualifierPending');
   if(current.origin==='homebrew'){
    const node=scope.nodes.get(current.path),file=manifest.files.get(current.path);
    if(base.origin==='homebrew'&&base.path===current.path){
     if(!file?.internalCopies.includes(current.kind))fail('homebrewCopyDeclarationPending');
    }else if(!node?.edges.some(e=>e.field==='dependencies'&&e.kind===current.kind&&e.source===c.source&&
       (base.origin==='main'?e.status==='mainSelectedScope':e.status==='homebrewSelectedScope'&&e.targetPath===base.path)))fail('homebrewCopyDeclarationPending');
   }else if(base.origin!=='main')fail('homebrewCopyNamespaceCollision');
   current=base;
  }
  const resolved=resolver.resolve(root);
  if(resolved.lineage.length!==chain.length||!chain.every((r,i)=>resolved.lineage[i]===JSON.stringify([r.origin,r.key]))||
     resolved.entity.source!==root.entity.source||resolved.entity.name!==root.entity.name)fail('homebrewCopyLineageMismatch');
  return {...resolved,copyEvidence:{activation:'review-required',runtimeEligible:false,raw:root.entity,chain,resolvedFingerprint:digest(resolved.entity)}};
 }
 return {resolve};
}
function verifyCopyOutput(row,item,rows,commits){
 const evidence=item.metadata?.homebrewCopyReview;
 const lineage=item.provenance.lineage;
 if(!evidence)return Array.isArray(lineage)&&lineage.length===0;
 if(evidence.activation!=='review-required'||evidence.runtimeEligible!==false||!rec(evidence.raw?._copy)||digest(evidence.raw)!==row.valueFingerprint||
   !Array.isArray(evidence.chain)||!evidence.chain.length||!Array.isArray(lineage)||lineage.length!==evidence.chain.length)return false;
 const raw=item.payload.mechanics?.upstreamSpellRecord??item.payload.mechanics?.upstreamFeature??item.payload.mechanics?.upstreamItem??item.payload.mechanics?.upstreamCreature;
 if(!raw||digest(raw)!==evidence.resolvedFingerprint)return false;
 return evidence.chain.every((c,i)=>{
  const r=rows.get(coord(c));
  return r?.disposition==='included'&&c.commit===commits[c.origin]&&r.blob===c.blob&&r.sourceId===c.sourceId&&r.valueFingerprint===c.inputFingerprint&&
   (c.origin==='main'||c.origin==='homebrew'&&r.homebrewReview?.rulesEra===row.homebrewReview?.rulesEra)&&
   lineage[i]===JSON.stringify([c.origin,c.key]);
 });
}
module.exports={createApprovedCopyResolver,verifyCopyOutput};
