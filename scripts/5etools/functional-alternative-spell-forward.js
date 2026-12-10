'use strict';
// Forward witnesses for reverse Main spell access. Reuse the bounded
// additionalSpells parser, never expand selectors or perform UID migration.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const {spellLists}=require('./tag-uid-preview');
const {bindSelectorCandidates}=require('./functional-spell-selector');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const era=v=>['2014','2024'].includes(v);
// Only a complete explicit choose.from group with an explicit cardinality.
// Do not infer a default count, resolve filters, or collapse duplicate UIDs.
function bindLiteralChoice(e,rows,owner){
 if(e.context?.choiceCandidate!==true||e.status!=='resolvedIdentity'||e.qualifier)return null;
 const match=/^(.*)\/choose\/from\/(0|[1-9][0-9]*)$/.exec(e.path);
 if(!match)return null;
 const groupPath=match[1],parents=rows.filter(r=>r.path===groupPath&&r.status==='selectorPending');
 if(parents.length!==1)return null;
 const raw=parents[0].raw,c=raw?.choose;
 if(!raw||Object.keys(raw).length!==1||!c||Object.keys(c).length!==2||!Array.isArray(c.from)||!Number.isSafeInteger(c.count)||c.count<1||c.count>c.from.length||!c.from.every(x=>typeof x==='string'))return null;
 const candidates=[];
 for(let j=0;j<c.from.length;j++){
  const matches=rows.filter(r=>r.path===groupPath+'/choose/from/'+j);
  if(matches.length!==1)return null;
  const r=matches[0];
  if(r.raw!==c.from[j]||r.context?.choiceCandidate!==true||r.status!=='resolvedIdentity'||r.qualifier||!r.targetId||!era(r.targetEra)||r.targetEra!==owner.source?.rulesEra)return null;
  candidates.push(r.targetId);
 }
 if(new Set(candidates).size!==candidates.length||candidates[Number(match[2])]!==e.targetId)return null;
 const body={ownerId:owner.id,groupPath,rawFingerprint:digest(raw),count:c.count,candidateSpellIds:candidates};
 return {...body,groupFingerprint:digest(body)};
}
function buildAlternativeSpellForward(items,reverse,edges=[]){
 const classSelectorIndex=require('./functional-spell-selector').buildClassSelectorIndex(items,edges);
 const targets=new Map(),parsed=new Map();
 const summary={declarations:reverse.records.length,ownerBound:0,explicitUidWitness:0,choiceUidWitness:0,defaultUidCandidate:0,selectorOrMigrationPending:0,noForwardMatch:0,ownerPending:0,targetIdentityPending:0,semanticPending:reverse.records.length,boundedSelectorRecords:0,boundedSelectorWitnesses:0,classSelectorWitnesses:0,byAdditionType:{},byEra:{},byStatus:{}};
 function spellKey(i){
  if(i?.kind!=='spell'||i.provenance?.origin!=='5etools'||i.metadata?.versionOrigin)return null;
  const raw=i.payload.mechanics?.upstreamSpellRecord,p=i.provenance;
  if(!raw||raw.source!==p.sourceCode)return null;
  try{const k=identity('spell',raw);return k===p.entityKey?k:null;}catch{return null;}
 }
 for(const i of items.values()){
  const k=spellKey(i);if(k===null)continue;
  const list=targets.get(k)??[];list.push(i);targets.set(k,list);
 }
 const index={lookup(origin,kinds,target){
  if(origin!=='main'||!kinds.includes('spell'))return {status:'namespacePending'};
  let k;try{k=identity('spell',target);}catch{return {status:'unsupportedExpression'};}
  const list=targets.get(k)??[];
  return list.length===1?{status:'resolvedIdentity',targetId:list[0].id,targetEra:list[0].source?.rulesEra??'unknown'}:{status:list.length?'ambiguousTarget':'targetNotEmitted'};
 }};
 function ownerEvidence(owner){
  if(!parsed.has(owner.id)){
   const rows=spellLists(owner,index).filter(r=>r.relation==='additionalSpell');
   const byTarget=new Map();
   for(const e of rows)if(e.targetId){const list=byTarget.get(e.targetId)??[];list.push(e);byTarget.set(e.targetId,list);}
   parsed.set(owner.id,{rows,byTarget,unresolved:rows.some(e=>e.status!=='resolvedIdentity')});
  }
  return parsed.get(owner.id);
 }
 const records=[];
 for(const r of reverse.records){
  const owner=items.get(r.ownerId),spell=items.get(r.spellId),k=spellKey(spell);
  let status,witnesses=[],selectorWitnesses=[],eraStatus='notEstablished';
  if(!owner||r.status!=='qualifiedOwnerBound')status='ownerPending';
  else{
   summary.ownerBound++;
   if(era(owner.source?.rulesEra)&&era(spell?.source?.rulesEra))eraStatus=owner.source.rulesEra===spell.source.rulesEra?'sameEra':'mixedEra';
   else eraStatus='unknownEra';
   bump(summary.byEra,eraStatus);
   if(k===null||targets.get(k)?.length!==1)status='targetIdentityPending';
   else{
    const evidence=ownerEvidence(owner),matches=evidence.byTarget.get(spell.id)??[];
    const m=owner.payload.mechanics;
    const raw=r.kind==='subclass'?m.upstreamClassRecord:['feat','optionalfeature'].includes(r.kind)?m.upstreamFeature:m.upstreamOrigin;
    const descriptor=r.path.reduce((v,k)=>v?.[k],spell.payload.mechanics?.upstreamSpell?.access);
    witnesses=matches.map(e=>{
     const block=raw?.additionalSpells?.[e.context?.block],named=descriptor?.subSubclasses;
     const choiceBinding=bindLiteralChoice(e,evidence.rows,owner);
     const blockBinding=block&&typeof block==='object'&&!Array.isArray(block)?{blockFingerprint:digest(block),blockCount:raw.additionalSpells.length,descriptorCompatible:named===undefined||Array.isArray(named)&&named.length>0&&typeof block.name==='string'&&named.includes(block.name)}:null;
     return {path:e.path,rawFingerprint:digest(e.raw),context:e.context,status:e.status,...(blockBinding?{blockBinding}:{}),...(choiceBinding?{choiceBinding}:{}),...(e.qualifier?{qualifier:e.qualifier}:{}),semanticClosure:'notEstablished',runtimeEligible:false};
    });
    if(!matches.length){
     selectorWitnesses=bindSelectorCandidates(evidence.rows,spell.payload.mechanics.upstreamSpellRecord,owner,raw,descriptor,classSelectorIndex.get(spell.id)??[]);
     if(selectorWitnesses.length){summary.boundedSelectorRecords++;summary.boundedSelectorWitnesses+=selectorWitnesses.length;summary.classSelectorWitnesses+=selectorWitnesses.filter(w=>w.classEvidence?.length).length;}
    }
    if(matches.some(e=>e.status==='resolvedIdentity'&&!e.context?.choiceCandidate&&!e.qualifier))status='explicitUidWitness';
    else if(matches.some(e=>e.status==='resolvedIdentity'&&e.context?.choiceCandidate))status='choiceUidWitness';
    else if(matches.some(e=>e.status==='defaultIdentityCandidate'))status='defaultUidCandidate';
    else if(matches.length||evidence.unresolved)status='selectorOrMigrationPending';
    else status='noForwardMatch';
    for(const e of matches)bump(summary.byAdditionType,['innate','known','prepared','expanded'].includes(e.context?.additionType)?e.context.additionType:'other');
   }
  }
  summary[status]++;bump(summary.byStatus,status);
  records.push({spellId:r.spellId,ownerId:r.ownerId??null,ownerKind:r.kind,ownerEra:r.ownerEra??null,spellEra:r.spellEra??null,...(r.kind==='subclass'&&owner?{classId:owner.payload.classId??null}:{}),reversePath:r.path,reverseFingerprint:digest(r),status,eraStatus,witnesses,selectorWitnesses,semanticClosure:'notEstablished',grantAuthorized:false,runtimeEligible:false});
 }
 records.sort((a,b)=>cmp(a.spellId,b.spellId)||cmp(JSON.stringify(a.reversePath),JSON.stringify(b.reversePath)));
 assert(records.length===summary.declarations&&Object.values(summary.byStatus).reduce((n,x)=>n+x,0)===summary.declarations&&summary.ownerBound+summary.ownerPending===summary.declarations,'functionalAlternativeSpellForwardAccountingMismatch');
 return {summary,records,scope:'qualifiedForwardUidEvidenceOnly',semanticClosure:'notEstablished',grantAuthorized:false,runtimeEligible:false};
}
module.exports={buildAlternativeSpellForward};
