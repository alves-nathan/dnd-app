'use strict';
// Check the remaining explicit typed edges against retained conversion
// witnesses. Structural verification is not a mechanical grant.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const norm=x=>typeof x==='string'?x.trim().toLowerCase():'';
const text=x=>typeof x==='string'&&x.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function checkEndpoint(w,target,expectedKind,expectedRaw){
 const p=target?.provenance;
 if(!w||!p||!expectedRaw||w.kind!==expectedKind||w.endpointId!==target.id||!['main','homebrew'].includes(w.origin)||p.origin!==(w.origin==='main'?'5etools':'homebrew')||p.commit!==w.commit||p.blob!==w.blob||p.path!==w.path||p.index!==w.index||p.entityKey!==w.key||w.sourceId!==JSON.stringify([w.origin,p.sourceCode])||!text(w.inputFingerprint)||digest(expectedRaw)!==w.inputFingerprint||target.metadata?.variantTemplateKey||target.metadata?.versionOrigin)return false;
 return true;
}
function validateRemainingLinks(items,edges){
 const summary={checkedEdges:0,verifiedEdges:0,pendingEdges:0,classContractEdges:0,byRelation:{},byIssue:{}};
 const grouped=new Map(),access=new Map();
 // Duplicate physical targets in the same list are not independent grants.
 for(const e of edges){
  const key=JSON.stringify([e.fromId,e.relation,e.path.replace(/\/\d+$/,''),e.targetId]);
  grouped.set(key,(grouped.get(key)||0)+1);
 }
 for(const i of items.values())if(i.kind==='spell'){
  const direct=i.payload.mechanics?.upstreamSpell?.selectedClassAccess;
  const byKey=new Map();
  if(Array.isArray(direct))for(const r of direct){
   if(!text(r?.name)||!text(r?.source))continue;
   const key=JSON.stringify([r.source,norm(r.name)]),list=byKey.get(key)||[];
   list.push(r);byKey.set(key,list);
  }
  access.set(i.id,byKey);
 }
 for(const e of edges){
  if(e.classLinkContract){summary.classContractEdges++;continue;}
  const from=items.get(e.fromId),to=items.get(e.resolvedItemId),p=from.payload,m=p.mechanics??{},issues=new Set();
  const dup=grouped.get(JSON.stringify([e.fromId,e.relation,e.path.replace(/\/\d+$/,''),e.targetId]))>1;
  if(dup)issues.add('duplicateLinkInField');
  if(e.status!=='resolvedIdentity'||!to)issues.add('endpointPending');
  else if(e.relation==='spellClass'){
   const raw=to.payload.mechanics?.upstreamClassRecord,source=to.provenance?.sourceCode;
   const rows=access.get(from.id)?.get(JSON.stringify([source,norm(raw?.name??to.name)]))??[];
   if(rows.length!==1||!text(source)||!raw||raw.source!==source||norm(raw.name)!==norm(to.name))issues.add('spellClassAccessWitnessPending');
   else{
    const r=rows[0],upstream=m.upstreamSpell,brew=from.metadata?.homebrewSpellAccess;
    if(from.provenance?.origin==='homebrew'){
     const matches=brew?.direct?.filter(v=>v.status==='resolvedIdentity'&&v.targetId===to.id&&v.raw?.source===r.source&&norm(v.raw?.name)===norm(r.name))??[];
     if(matches.length!==1||r.details!==true||brew.activation!=='review-required'||brew.runtimeEligible!==false)issues.add('spellClassAccessWitnessPending');
    }else{
     const sourceAccess=upstream?.access?.class?.[r.source];
     if(!sourceAccess||!Object.hasOwn(sourceAccess,r.name)||digest(sourceAccess[r.name])!==digest(r.details))issues.add('spellClassAccessWitnessPending');
    }
    const condition=require('./functional-main-spell-links').parseClassAccessDetails(r.details);
    if(condition.kind==='unconditional')e.spellListCondition=condition;
    else if(from.provenance?.origin==='5etools'&&e.path.startsWith('/mechanics/upstreamSpell/selectedClassAccess/')&&condition.kind==='publicationDefined')e.spellListCondition=condition;
    else issues.add('conditionalSpellAccessPending');
   }
  }else if(e.relation==='spellClassVariant'){
   const raw=to.payload.mechanics?.upstreamClassRecord,source=to.provenance?.sourceCode,prefix='/mechanics/upstreamSpell/access/classVariant/';
   const parts=e.path.startsWith(prefix)?e.path.slice(prefix.length).split('/').map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~')):[];
   const group=m.upstreamSpell?.access?.classVariant?.[parts[0]];
   const name=parts[1],condition=require('./functional-main-spell-links').parseClassAccessDetails(group?.[name]);
   if(parts.length!==2||from.provenance?.origin!=='5etools'||to.provenance?.origin!=='5etools'||to.metadata?.versionOrigin||!raw||raw.source!==source||parts[0]!==source||!text(name)||norm(name)!==norm(raw.name)||!group||!Object.hasOwn(group,name)||condition.kind==='unsupported')issues.add('spellClassVariantWitnessPending');
   else e.spellListCondition=condition;
  }else if(e.relation==='originParent'){
   const w=from.metadata?.homebrewOriginParent,raw=m.subraceRecord,base=m.baseRecord,targetRaw=to.payload.mechanics?.upstreamOrigin;
   if(from.kind!=='species'||to.id===from.id||!checkEndpoint(w,to,'race',targetRaw)||!base||digest(base)!==w.inputFingerprint||!raw||raw.raceSource!==base.source||norm(raw.raceName)!==norm(base.name)||m.parent?.key!==w.key||w.activation!=='review-required'||w.runtimeEligible!==false)issues.add('originParentWitnessPending');
  }else if(e.relation==='variantBase'){
   const v=from.metadata?.homebrewVariantReview,w=v?.base,b=from.metadata?.variantBase,targetRaw=to.payload.mechanics?.upstreamItem;
   if(to.id===from.id||!checkEndpoint(w,to,'baseitem',targetRaw)||!w.raw||digest(w.raw)!==w.inputFingerprint||!b||b.name!==w.raw.name||b.source!==w.raw.source||b.path!==w.path||b.index!==w.index||b.blob!==w.blob||v.activation!=='review-required'||v.runtimeEligible!==false||!m.upstreamItem||digest(m.upstreamItem)!==v.expandedFingerprint)issues.add('variantBaseWitnessPending');
  }else if(e.relation==='speciesOwner'){
   if(to.id===from.id||!Array.isArray(to.payload.featureIds)||!to.payload.featureIds.includes(from.id))issues.add('speciesOwnerReciprocityPending');
  }else if(e.relation==='featureGrant'){
   // Species owner is the only direct non-class owner field in this model.
   // Background/feat grants lack a reciprocal structural witness.
   if(from.kind==='species'){
    if(to.payload.speciesId!==from.id||to.payload.classId!==undefined||to.payload.subclassId!==undefined)issues.add('speciesGrantOwnerPending');
   }else issues.add('nonClassGrantWitnessPending');
  }else if(e.relation==='actionCondition'){
   if(to.payload.conditionId!==e.targetId)issues.add('conditionIdentityMismatch');
   // Identity alone says nothing about trigger, duration, or stacking.
   issues.add('conditionApplicationContractPending');
  }else if(e.relation==='featGrant'||e.relation==='prerequisite'){
   issues.add(e.relation==='featGrant'?'featGrantWitnessPending':'prerequisiteContractPending');
  }else issues.add('unrecognizedRelationContract');
  const status=issues.size?'structurePending':'structureVerified';
  e.remainingLinkContract={status,issues:[...issues].sort(cmp),eraCompatibility:e.crossEra?'reviewRequired':'notEstablished',semanticClosure:'notEstablished',runtimeEligible:false};
  summary.checkedEdges++;summary[issues.size?'pendingEdges':'verifiedEdges']++;
  const counts=summary.byRelation[e.relation]??={checked:0,verified:0,pending:0};
  counts.checked++;counts[issues.size?'pending':'verified']++;
  for(const issue of issues)bump(summary.byIssue,issue);
 }
 assert(summary.checkedEdges+summary.classContractEdges===edges.length&&summary.verifiedEdges+summary.pendingEdges===summary.checkedEdges,'functionalRemainingLinkContractAccountingMismatch');
 return {summary,semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={validateRemainingLinks};
