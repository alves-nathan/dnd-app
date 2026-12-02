'use strict';
// Reuse the existing origin projection; no unqualified parent, fabricated
// feat IDs, implicit official condition alias, or copy/version expansion.
const {identity}=require('./resolver');
const {digest}=require('./integrated-review');
const {physicalCandidateId}=require('./homebrew-policy');
const {sourceProjection}=require('./homebrew-pilot');
const origin=require('./origin-converter');
const {createReferenceIndex}=require('./reference-index');
const {createQualifiedReviewIndex}=require('./functional-homebrew-dependencies');
const kinds=new Set(['race','subrace','background','condition']);
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const clone=v=>JSON.parse(JSON.stringify(v));
const fail=code=>{throw Object.assign(Error(code),{code});};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function clean(e){return !['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k));}
function originProjection(raw,s,meta,commit,ctx){
 const e=raw.entity,source=sourceProjection(s,meta),kind=raw.kind,binding=ctx.row.homebrewReview;
 if(!clean(e)||e.reprintedAs?.length||e.additionalSources?.length||e.otherSources?.length)fail('homebrewOriginStructurePending');
 if(!['2014','2024'].includes(source.rulesEra)||e.edition!==undefined&&e.edition!==(source.rulesEra==='2014'?'classic':'one'))fail('homebrewOriginEditionPending');
 let item,parentEvidence;
 if(kind==='condition'){
  if(!Array.isArray(e.entries)||!e.entries.length)fail('invalidConditionEntries');
  item={kind:'condition',name:e.name,source:{...source,...(e.page===undefined?{}:{page:String(e.page)})},
   identity:{canonicalKey:'condition:'+norm(e.name),precedenceScope:source.precedenceScope},
   payload:{conditionId:physicalCandidateId(raw),mechanics:{upstreamCondition:clone(e),conditionReviewCandidate:{rulesEra:source.rulesEra,stackPolicy:'notAssessed',effectPolicy:'unreviewed',endPolicy:'unreviewed',runtimeAlias:'unapproved'}}},
   metadata:{reviewCodes:['conditionEffectsPending','conditionEndRulesPending','conditionRuntimeAliasPending','conditionClassificationPending','precedencePending'],upstreamReprintedAs:[]}};
 }else{
  let parent;
  if(kind==='subrace'){
   const {records,items,scope,rows,commits}=ctx,index=ctx.parentIndex??createReferenceIndex(records,items);
   const lookup=createQualifiedReviewIndex(records,items,scope,raw.path,source.rulesEra,index);
   const result=lookup.lookup('homebrew',['race'],{name:e.raceName,source:e.raceSource}),target=index.byId.get(result.targetId);
   if(result.status!=='resolvedIdentity'||!target||target.kind!=='species'||target.source.rulesEra!==source.rulesEra)fail('homebrewSubraceParentPending');
   const p=target.provenance,o=p.origin==='5etools'?'main':'homebrew';
   const key=coord({origin:o,path:p.path,kind:'race',index:p.index});
   parent=ctx.byCoordinate.get(key);const row=rows.get(key);
   if(!parent||parent.key!==p.entityKey||parent.blob!==p.blob||p.commit!==commits[o]||row?.disposition!=='included'||
      row.blob!==parent.blob||digest(parent.entity)!==row.valueFingerprint||!clean(parent.entity)||
      parent.entity.source!==e.raceSource||norm(parent.entity.name)!==norm(e.raceName)||
      digest(target.payload.mechanics?.upstreamOrigin)!==row.valueFingerprint||
      o==='homebrew'&&row.homebrewReview?.rulesEra!==binding.rulesEra)fail('homebrewSubraceParentEvidencePending');
   parentEvidence={origin:o,commit:p.commit,path:p.path,kind:'race',index:p.index,blob:p.blob,key:p.entityKey,sourceId:row.sourceId,inputFingerprint:row.valueFingerprint,endpointId:target.id};
  }
  const resolver={lookup(_origin,k,target){if(k!=='race'||!parent||identity('race',target)!==parent.key)fail('homebrewSubraceParentPending');return parent;},
   resolve(p){if(p!==parent)fail('homebrewSubraceParentPending');return {entity:clone(parent.entity),lineage:[]};}};
  item=origin.convert(raw,{entity:e,lineage:[]},source,commit,{resolver,originals:new Map(),parentKeys:ctx.parentKeys,featIndex:new Map()});
  if(parentEvidence)item.metadata.homebrewOriginParent={...parentEvidence,activation:'review-required',runtimeEligible:false};
 }
 item.id=physicalCandidateId(raw);
 item.precedence={relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'homebrewEditorialReviewPending'};
 item.provenance={origin:'homebrew',repository:'TheGiddyLimit/homebrew',commit,blob:raw.blob,path:raw.path,entityKey:raw.key,index:raw.index,sourceCode:e.source,resolverVersion:'19A.3c.8',lineage:parentEvidence?[JSON.stringify([parentEvidence.origin,parentEvidence.key])]:[]};
 item.metadata={...item.metadata,reviewCodes:[...new Set([...item.metadata.reviewCodes,'homebrewLocalReviewOnly','distributionBlocked','homebrewOriginSemanticsReviewPending'])].sort(cmp),
  homebrewPolicy:{sourceId:s.id,sourceFingerprint:s.fingerprint,classification:s.classification,classificationProvisional:false,distribution:'blocked',activation:'review-required'}};
 return item;
}
function originReview(item,edges){
 const links=edges.filter(e=>!e.category||e.category==='reference'||e.category==='malformed').map(e=>({path:e.path,status:e.status,...(e.relation?{relation:e.relation}:{}),...(e.tag?{tag:e.tag}:{}),...(e.status==='resolvedIdentity'&&e.targetId?{targetId:e.targetId}:{}),activation:'review-required'}));
 item.metadata.homebrewOriginReview={activation:'review-required',runtimeEligible:false,links};
 return ['homebrewOriginSemanticsReviewPending',...(links.some(e=>e.status!=='resolvedIdentity')?['homebrewOriginReferencePending']:[])];
}
function verifyOriginOutput(row,item,rows,commits){
 const m=item.payload.mechanics,raw=row.kind==='condition'?m?.upstreamCondition:row.kind==='subrace'?m?.subraceRecord:m?.upstreamOrigin;
 if(!raw||digest(raw)!==row.valueFingerprint||identity(row.kind,raw)!==item.provenance.entityKey)return false;
 const p=item.metadata?.homebrewOriginParent;
 if(row.kind!=='subrace')return !p&&item.provenance.lineage.length===0&&(row.kind!=='condition'||item.payload.conditionId===item.id&&!item.payload.officialCondition&&!m.runtimeConditionCandidate);
 if(!p||p.activation!=='review-required'||p.runtimeEligible!==false||p.kind!=='race'||!['main','homebrew'].includes(p.origin)||
    p.commit!==commits[p.origin]||item.provenance.lineage.length!==1||item.provenance.lineage[0]!==JSON.stringify([p.origin,p.key]))return false;
 const parent=rows.get(coord(p)),base=m.baseRecord;
 return parent?.disposition==='included'&&parent.blob===p.blob&&parent.sourceId===p.sourceId&&parent.valueFingerprint===p.inputFingerprint&&
  (p.origin==='main'||parent.homebrewReview?.rulesEra===row.homebrewReview?.rulesEra)&&!!base&&digest(base)===p.inputFingerprint&&identity('race',base)===p.key&&
  raw.raceSource===base.source&&norm(raw.raceName)===norm(base.name)&&m.parent?.key===p.key&&typeof p.endpointId==='string';
}
module.exports={originKinds:kinds,originProjection,originReview,verifyOriginOutput};
