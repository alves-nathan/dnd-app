'use strict';
// Canonical creature projection is shared with Main; all Brew mechanics
// remain review-only. Legendary groups are evidence, not activated actions.
const {convertCreature}=require('./creature-converter');
const {sourceProjection}=require('./homebrew-pilot');
const {physicalCandidateId}=require('./homebrew-policy');
const {identity}=require('./resolver');
const {digest}=require('./integrated-review');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const clone=v=>JSON.parse(JSON.stringify(v));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const fail=code=>{throw Object.assign(Error(code),{code});};
// Publication annotations do not alter the stat block or its source identity.
// Keep them as raw editorial evidence; do not interpret them as aliases.
function publicationEvidence(e){
 const fields=['reprintedAs','additionalSources','otherSources'];
 const observed={};
 for(const k of fields){
  if(!Object.hasOwn(e,k))continue;
  if(!Array.isArray(e[k]))fail('homebrewCreaturePublicationStructurePending');
  if(e[k].length)observed[k]=clone(e[k]);
 }
 return Object.keys(observed).length?{status:'publicationRelationshipPending',activation:'review-required',runtimeEligible:false,observed}:null;
}
const exceptionalAbilityKeys=['str','dex','con','int','wis','cha'];
const sizeLabels={T:'Tiny',S:'Small',M:'Medium',L:'Large',H:'Huge',G:'Gargantuan',V:'Varies'};
const exceptionalCodes={scores:'homebrewCreatureAbilityScoreReviewPending',size:'homebrewCreatureVariableSizeReviewPending'};
// Observe, never normalize or calculate an exceptional score. "V" is the
// pinned upstream parser's literal "Varies", not a selected size category.
function exceptionalStats(e){
 const abilityScores=exceptionalAbilityKeys.flatMap(field=>{
  const v=e[field];
  if(v===null)return [{field,reason:'explicitNull'}];
  if(typeof v==='number'&&Number.isFinite(v)&&(!Number.isInteger(v)||v<1||v>30))return [{field,reason:'outsideSupportedScoreDomain'}];
  return [];
 });
 const variableSize=Array.isArray(e.size)&&e.size.includes('V')&&e.size.every(v=>typeof v==='string'&&Object.hasOwn(sizeLabels,v));
 return abilityScores.length||variableSize?{abilityScores,variableSize,activation:'review-required',runtimeEligible:false,inputFingerprint:digest(e)}:null;
}
function creatureProjection(raw,resolved,s,meta,commit){
 const e=resolved.entity,source=sourceProjection(s,meta);
 if(['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k)))fail('homebrewCreatureStructurePending');
 const publication=publicationEvidence(e);
 if(!['2014','2024'].includes(source.rulesEra)||e.edition!==undefined&&e.edition!==(source.rulesEra==='2014'?'classic':'one'))fail('homebrewCreatureEditionPending');
 const exception=!resolved.copyEvidence&&resolved.lineage?.length===0&&digest(raw.entity)===digest(e)?exceptionalStats(e):null;
 const {item}=convertCreature(raw,resolved,source,commit,{functional:true,reviewExceptionalScores:!!exception?.abilityScores.length,reviewVariableSize:exception?.variableSize===true});
 item.id=physicalCandidateId(raw);
 item.precedence={relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'homebrewEditorialReviewPending'};
 item.provenance={...item.provenance,origin:'homebrew',repository:'TheGiddyLimit/homebrew',commit,resolverVersion:'19A.3c.9'};
 item.metadata={...item.metadata,reviewCodes:[...new Set([...item.metadata.reviewCodes,'homebrewLocalReviewOnly','distributionBlocked','homebrewCreatureSemanticsReviewPending',...(publication?['homebrewCreaturePublicationRelationshipPending']:[])])].sort(cmp),
  ...(publication?{homebrewCreaturePublicationReview:publication}:{}),
  ...(exception?{homebrewCreatureExceptionalStatsReview:exception}:{}),
  homebrewPolicy:{sourceId:s.id,sourceFingerprint:s.fingerprint,classification:s.classification,classificationProvisional:false,distribution:'blocked',activation:'review-required'}};
 return item;
}
// Only exact selected root definitions may be cited, never converted to
// executable lair/legendary actions. A known Brew source shadows Main.
function groupEvidence(item,row,ctx){
 const target=item.payload.mechanics.upstreamCreature.legendaryGroup;
 if(target===undefined)return null;
 const result={raw:clone(target),status:'legendaryGroupQualifierPending',activation:'review-required'};
 if(!target||typeof target!=='object'||!norm(target.name)||!norm(target.source))return result;
 const code=norm(target.source),key=identity('legendaryGroup',target),{scope,rows,groupRecords,commits}=ctx;
 if(scope.mainCodes.has(code)&&scope.brewCodes.has(code))return {...result,status:'namespaceCollisionPending'};
 const origin=scope.brewCodes.has(code)?'homebrew':'main';
 const matches=groupRecords.get(JSON.stringify([origin,key]))||[];
 if(matches.length!==1)return {...result,status:matches.length?'ambiguousIdentity':'missingUpstreamIdentity'};
 const r=matches[0],selected=rows.get(coord(r));
 if(r.entity.source!==target.source||selected?.disposition!=='included'||selected.blob!==r.blob||digest(r.entity)!==selected.valueFingerprint||
   selected.sourceId!==JSON.stringify([origin,r.entity.source]))return {...result,status:'legendaryGroupSourcePending'};
 if(origin==='homebrew'){
  const b=selected.homebrewReview;
  if(!b||b.rulesEra!==item.source.rulesEra||b.path!==r.path||b.blob!==r.blob||scope.nodes.get(r.path)?.status!=='scopeReady')return {...result,status:'legendaryGroupApprovalPending'};
  if(r.path!==row.path&&!scope.nodes.get(row.path)?.edges.some(e=>e.status==='homebrewSelectedScope'&&e.kind==='legendaryGroup'&&e.source===target.source&&e.targetPath===r.path))return {...result,status:'undeclaredDependencyPending'};
 }
 return {...result,status:'selectedDefinitionReview',definition:{origin,commit:commits[origin],path:r.path,kind:r.kind,index:r.index,blob:r.blob,key:r.key,inputFingerprint:selected.valueFingerprint,sourceId:selected.sourceId}};
}
function creatureReview(item,edges,row,ctx){
 const links=edges.filter(e=>!e.category||e.category==='reference'||e.category==='malformed').map(e=>({path:e.path,status:e.status,...(e.relation?{relation:e.relation}:{}),...(e.tag?{tag:e.tag}:{}),...(e.status==='resolvedIdentity'&&e.targetId?{targetId:e.targetId}:{}),activation:'review-required'}));
 const group=groupEvidence(item,row,ctx);
 item.metadata.homebrewCreatureReview={activation:'review-required',runtimeEligible:false,links,...(group?{legendaryGroup:group}:{})};
 const exception=item.metadata.homebrewCreatureExceptionalStatsReview;
 return ['homebrewCreatureSemanticsReviewPending',...(exception?.abilityScores.length?[exceptionalCodes.scores]:[]),...(exception?.variableSize?[exceptionalCodes.size]:[]),...(item.metadata.homebrewCreaturePublicationReview?['homebrewCreaturePublicationRelationshipPending']:[]),...(links.some(e=>e.status!=='resolvedIdentity')?['homebrewCreatureReferencePending']:[]),...(group&&group.status!=='selectedDefinitionReview'?['homebrewCreatureLegendaryGroupPending']:[])];
}
function verifyCreatureOutput(row,item,rows,commits){
 const raw=item.payload.mechanics?.upstreamCreature;
 if(item.kind!=='creatureStatBlock'||!raw||identity('monster',raw)!==item.provenance.entityKey)return false;
 if(!item.metadata.homebrewCopyReview&&digest(raw)!==row.valueFingerprint)return false;
 const exception=exceptionalStats(raw),observed=item.metadata?.homebrewCreatureExceptionalStatsReview;
 if(digest(observed??null)!==digest(exception))return false;
 if(exception){
  if(item.metadata.homebrewCopyReview||item.provenance.lineage?.length!==0||exception.inputFingerprint!==row.valueFingerprint||!row.homebrewReview)return false;
  if(exception.abilityScores.length&&['abilityScores','abilities','abilityModifiers'].some(k=>Object.hasOwn(item.payload,k)))return false;
  if(exception.variableSize){
   const sizes=raw.size.map(v=>sizeLabels[v]),expected=sizes.length===1?sizes[0]:sizes;
   if(digest(item.payload.size)!==digest(expected))return false;
  }
 }
 if(!!item.metadata.reviewCodes?.includes(exceptionalCodes.scores)!==!!exception?.abilityScores.length||!!item.metadata.reviewCodes?.includes(exceptionalCodes.size)!==!!exception?.variableSize)return false;
 let publication;try{publication=publicationEvidence(raw);}catch{return false;}
 if(digest(publication)!==digest(item.metadata.homebrewCreaturePublicationReview??null))return false;
 if(publication&&(!item.metadata.reviewCodes?.includes('homebrewCreaturePublicationRelationshipPending')||item.precedence.relation!=='unresolved'||item.precedence.supersedes.length||item.precedence.reprints.length||item.precedence.coexistsWith.length))return false;
 const group=item.metadata.homebrewCreatureReview?.legendaryGroup;
 if(!group)return raw.legendaryGroup===undefined;
 if(digest(group.raw)!==digest(raw.legendaryGroup)||group.activation!=='review-required')return false;
 if(group.status!=='selectedDefinitionReview')return !group.definition;
 const d=group.definition,r=d&&rows.get(coord(d));
 return !!r&&r.kind==='legendaryGroup'&&r.disposition==='included'&&r.blob===d.blob&&r.sourceId===d.sourceId&&r.valueFingerprint===d.inputFingerprint&&d.commit===commits[d.origin]&&
  identity('legendaryGroup',group.raw)===d.key&&(d.origin==='main'||d.origin==='homebrew'&&r.homebrewReview?.rulesEra===row.homebrewReview?.rulesEra);
}
module.exports={creatureProjection,creatureReview,verifyCreatureOutput};
