'use strict';
// Review retained Main and narrowly qualified Homebrew cross-owner declarations. Keep the
// original feature owner and explicit direct progression untouched.
const {digest}=require('./integrated-review');
const {identity,makeResolver}=require('./resolver');
const {featureTarget}=makeResolver([]);
const brew=require('./functional-homebrew-cross-owner-grants');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const era=v=>['2014','2024'].includes(v);
const uidOf=(r,kind)=>typeof r==='string'?r:r?.[kind];
const raw=i=>i?.payload?.mechanics?.upstreamClassRecord;
function matchesUid(kind,uid,key){
 try{return identity(kind,featureTarget(kind,uid))===key;}catch{return false;}
}
function listsTarget(i,field,kind,key){
 const values=raw(i)?.[field];
 return Array.isArray(values)&&values.some(v=>matchesUid(kind,uidOf(v,kind),key));
}
function buildCrossOwnerGrantContract(manifest,items){
 const outputs=new Map();
 for(const l of manifest.ledger)for(const o of l.outputs)outputs.set(o.id,l);
 function bound(i,kind,key){
  const p=i?.provenance,l=outputs.get(i?.id);
  const origin=p?.origin==='5etools'?'main':p?.origin==='homebrew'?'homebrew':null;
  if(!p||!l||!origin||!['partialReview','convertedReview'].includes(l.status)||p.commit!==manifest.commits[origin]||p.entityKey!==key||l.coordinate!==JSON.stringify([origin,p.path,kind,p.index])||l.sourceId!==JSON.stringify([origin,p.sourceCode])||raw(i)?.source!==p.sourceCode||i.metadata?.versionOrigin)return false;
  if(origin==='homebrew'&&(!raw(i)||digest(raw(i))!==l.inputFingerprint||p.lineage?.length!==0))return false;
  try{return identity(kind,raw(i))===key;}catch{return false;}
 }
 const summary={owners:0,grants:0,verified:0,pending:0,eraReviewPending:0,semanticPending:0,byBasis:{},byIssue:{}},records=[];
 for(const i of items.values()){
  const m=i.payload?.mechanics;
  const fields=['inheritedFeatureGrantReferences','explicitCrossOwnerFeatureGrantReferences'];
  const homebrew=i.provenance?.origin==='homebrew';
  if(homebrew&&i.kind==='subclass')assert(brew.verifyHomebrewSubclassGrantProjection(i,items),'functionalHomebrewCrossOwnerGrantEvidenceMismatch');
  if(!fields.some(f=>m?.[f]!==undefined))continue;
  assert((i.provenance?.origin==='5etools'||homebrew&&i.kind==='subclass'&&m[fields[0]]===undefined)&&['class','subclass'].includes(i.kind)&&fields.every(f=>m[f]===undefined||Array.isArray(m[f])),'functionalCrossOwnerGrantDeclarationMismatch');
  summary.owners++;
  const kind=i.kind,featureKind=kind==='class'?'classFeature':'subclassFeature',field=kind==='class'?'classFeatures':'subclassFeatures';
  const values=raw(i)?.[field],available=new Map();
  if(Array.isArray(values))for(const v of values){const k=digest(v);available.set(k,(available.get(k)||0)+1);}
  const ancestry=new Set(i.provenance.lineage??[]);
  const isAncestor=key=>ancestry.has(JSON.stringify(['main',key]));
  for(const f of fields)for(const [index,g] of (m[f]??[]).entries()){
   const issues=new Set(),owner=items.get(g?.ownerId),feature=items.get(g?.featureId),declaring=items.get(g?.declaringOwnerId),inherited=f===fields[0];
   const basis=g?.basis;
   const allowedBasis=homebrew?!inherited&&basis===brew.basis:inherited?basis==='copyAncestry':['explicitSameClassReference','inheritedExplicitSameClassReference'].includes(basis);
   if(!allowedBasis||g?.status!==(inherited?'inheritedGrantReviewPending':'explicitCrossOwnerGrantReviewPending'))issues.add('grantBasisPending');
   if(!bound(i,kind,i.provenance.entityKey)||!bound(owner,kind,g?.ownerKey)||!bound(feature,featureKind,g?.featureKey)||!bound(declaring,kind,g?.declaringOwnerKey)||owner?.kind!==kind||declaring?.kind!==kind||feature?.kind!=='feature')issues.add('grantEndpointPending');
   const uid=g?.uid,rawKey=g?.raw===undefined?null:digest(g.raw);
   if(rawKey===null||!available.get(rawKey)||uidOf(g.raw,featureKind)!==uid||!matchesUid(featureKind,uid,g?.featureKey))issues.add('recipientDeclarationPending');
   else available.set(rawKey,available.get(rawKey)-1);
   if(!owner||owner.id===i.id||!feature||feature.payload.levelGained!==g?.level||!Number.isInteger(g?.level)||g.level<1||g.level>20||feature.payload.sourceType!==featureKind||
      feature.payload.classId!==(kind==='class'?owner?.id:owner?.payload.classId)||(kind==='subclass'?feature.payload.subclassId!==owner?.id:feature.payload.subclassId!==undefined)||
      !owner.payload.featureIds?.includes(feature.id)||!owner.payload.progression?.some(l=>l.level===g.level&&l.featureIds?.includes(feature.id))||!listsTarget(owner,field,featureKind,g?.featureKey))issues.add('originalOwnershipPending');
   if(i.payload.featureIds?.includes(g?.featureId)||i.payload.progression?.some(l=>l.featureIds?.includes(g?.featureId)))issues.add('crossOwnerDirectGrantConflict');
   if(basis==='copyAncestry'){
    if(declaring?.id!==owner?.id||!isAncestor(g?.ownerKey))issues.add('copyAncestryPending');
   }else if(['explicitSameClassReference','inheritedExplicitSameClassReference'].includes(basis)){
    if(kind!=='subclass'||!owner||!declaring||declaring.id===owner.id||declaring.payload.classId!==owner.payload.classId||!listsTarget(declaring,field,featureKind,g?.featureKey)||
      (basis==='explicitSameClassReference'?declaring.id!==i.id:declaring.id===i.id||!isAncestor(g?.declaringOwnerKey)))issues.add('explicitDeclarationPending');
   }
   if(homebrew)assert(allowedBasis&&issues.size===0&&brew.verified(i,owner,feature,g),'functionalHomebrewCrossOwnerGrantEvidenceMismatch');
   else if([owner,feature,declaring].some(x=>x&&x.provenance?.origin!=='5etools'))issues.add('grantEndpointPending');
   const eras=[i,owner,feature,declaring].map(x=>x?.source?.rulesEra);
   const eraCompatibility=eras.every(era)&&new Set(eras).size===1?'notEstablished':'reviewRequired';
   const status=issues.size?'structurePending':'structureVerified';
   summary.grants++;summary[issues.size?'pending':'verified']++;summary.semanticPending++;
   if(eraCompatibility==='reviewRequired')summary.eraReviewPending++;
   bump(summary.byBasis,allowedBasis?basis:'unknown');
   for(const issue of issues)bump(summary.byIssue,issue);
   records.push({recipientId:i.id,recipientKind:kind,classId:kind==='class'?i.id:i.payload.classId??null,level:g?.level??null,recipientEra:i.source?.rulesEra??null,ownerEra:owner?.source?.rulesEra??null,featureEra:feature?.source?.rulesEra??null,declaringOwnerEra:declaring?.source?.rulesEra??null,basis:allowedBasis?basis:'unknown',literalDeclaration:typeof g?.raw==='string',field:f,index,grantFingerprint:digest(g),ownerId:g?.ownerId??null,featureId:g?.featureId??null,declaringOwnerId:g?.declaringOwnerId??null,status,issues:[...issues].sort(cmp),eraCompatibility,semanticClosure:'notEstablished',runtimeEligible:false});
  }
 }
 records.sort((a,b)=>cmp(a.recipientId,b.recipientId)||cmp(a.field,b.field)||a.index-b.index);
 assert(summary.grants===summary.verified+summary.pending&&summary.semanticPending===summary.grants&&records.length===summary.grants,'functionalCrossOwnerGrantAccountingMismatch');
 return {summary,records,scope:'retainedCrossOwnerDeclarationAndLineageOnly',semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={buildCrossOwnerGrantContract};
