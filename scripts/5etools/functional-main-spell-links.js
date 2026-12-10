'use strict';
// Resolve the selected Main spell access declaration against the emitted
// Main class identity. Never fall back to an unqualified name or Brew.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=(source,name)=>JSON.stringify([source,name.trim().toLowerCase()]);
// Upstream pinned converterutils-spell-sources.js, _SpellSourceClasses:
// null represents an unqualified declaration, a literal source identifies
// the publication defining the class list membership. No automatic policy.
function parseClassAccessDetails(details){
 if(details===true)return {kind:'unconditional'};
 if(!details||typeof details!=='object'||Array.isArray(details)||Object.keys(details).length!==1||!Array.isArray(details.definedInSources))return {kind:'unsupported'};
 const sources=details.definedInSources;
 if(!sources.length||!sources.some(v=>v!==null)||sources.some(v=>v!==null&&(!text(v)||v.trim()!==v))||new Set(sources).size!==sources.length)return {kind:'unsupported'};
 return {kind:'publicationDefined',unqualified:sources.includes(null),sources:sources.filter(v=>v!==null).sort(cmp)};
}
function bindMainSpellLinks(items,emit){
 const classes=new Map(),records=[],summary={spells:0,selectedDeclarations:0,linked:0,pending:0,alreadyTyped:0,conditionalLinked:0,withoutSelectedDeclarations:0,byStatus:{}};
 for(const i of items.values()){
  if(i.kind!=='class'||i.provenance?.origin!=='5etools'||i.metadata?.versionOrigin)continue;
  const raw=i.payload.mechanics?.upstreamClassRecord,p=i.provenance;
  if(!text(raw?.name)||!text(raw.source)||raw.source!==p.sourceCode||raw.name.trim().toLowerCase()!==i.name?.trim().toLowerCase())continue;
  try{if(identity('class',raw)!==p.entityKey)continue;}catch{continue;}
  const k=key(raw.source,raw.name),list=classes.get(k)??[];
  list.push(i);classes.set(k,list);
 }
 for(const i of items.values()){
  if(i.kind!=='spell'||i.provenance?.origin!=='5etools')continue;
  summary.spells++;
  const m=i.payload.mechanics?.upstreamSpell,list=m?.selectedClassAccess;
  if(!Array.isArray(list)||!list.length){summary.withoutSelectedDeclarations++;continue;}
  const multiplicity=new Map();
  for(const r of list)if(text(r?.source)&&text(r?.name)){
   const k=key(r.source,r.name);multiplicity.set(k,(multiplicity.get(k)||0)+1);
  }
  for(const [ordinal,r] of list.entries()){
   let status,target,condition;
   if(!text(r?.source)||!text(r?.name)||r.details===undefined||!m.access?.class?.[r.source]||!Object.hasOwn(m.access.class[r.source],r.name)||digest(m.access.class[r.source][r.name])!==digest(r.details))status='accessWitnessPending';
   else if(multiplicity.get(key(r.source,r.name))!==1)status='duplicateAccessPending';
   else{
    const candidates=classes.get(key(r.source,r.name))??[];
    if(candidates.length!==1)status=candidates.length?'classEndpointAmbiguous':'classEndpointMissing';
    else{
     target=candidates[0];
     condition=parseClassAccessDetails(r.details);
     if(condition.kind==='unsupported')status='conditionalAccessPending';
     else if(i.payload.classIds?.includes(target.id))status=condition.kind==='unconditional'?'alreadyTyped':'conditionalTypedConflictPending';
     else{
      emit(i,'spellClass','/mechanics/upstreamSpell/selectedClassAccess/'+ordinal,target.id,'class');
      status=condition.kind==='publicationDefined'?'linkedConditional':'linked';
     }
    }
   }
   summary.selectedDeclarations++;summary[status==='linked'||status==='linkedConditional'?'linked':status==='alreadyTyped'?'alreadyTyped':'pending']++;
   if(status==='linkedConditional')summary.conditionalLinked++;
   summary.byStatus[status]=(summary.byStatus[status]||0)+1;
   records.push({spellId:i.id,ordinal,witnessFingerprint:digest(r??null),status,...(target?{classId:target.id}:{}),...(condition?{condition}:{}),semanticClosure:'notEstablished',runtimeEligible:false});
  }
 }
 records.sort((a,b)=>cmp(a.spellId,b.spellId)||a.ordinal-b.ordinal);
 assert(records.length===summary.selectedDeclarations&&summary.selectedDeclarations===summary.linked+summary.alreadyTyped+summary.pending,'functionalMainSpellLinkAccountingMismatch');
 return {summary,records,scope:'selectedMainDirectClassAccessOnly',semanticClosure:'notEstablished',runtimeEligible:false};
}
// Optional variant lists are not direct classIds.
function bindMainVariantSpellLinks(items,emit){
 const classes=new Map(),records=[],summary={declarations:0,linked:0,pending:0,byStatus:{}};
 for(const i of items.values()){
  if(i.kind!=='class'||i.provenance?.origin!=='5etools'||i.metadata?.versionOrigin)continue;
  const raw=i.payload.mechanics?.upstreamClassRecord,p=i.provenance;
  if(!text(raw?.name)||raw.source!==p.sourceCode||!text(raw.source))continue;
  try{if(identity('class',raw)!==p.entityKey)continue;}catch{continue;}
  const k=key(raw.source,raw.name),list=classes.get(k)??[];list.push(i);classes.set(k,list);
 }
 const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 for(const i of items.values()){
  if(i.kind!=='spell'||i.provenance?.origin!=='5etools')continue;
  const access=i.payload.mechanics?.upstreamSpell?.access?.classVariant;
  if(access===undefined)continue;
  function add(parts,value,status,target,condition){
   summary.declarations++;summary[status==='linked'?'linked':'pending']++;
   summary.byStatus[status]=(summary.byStatus[status]||0)+1;
   records.push({spellId:i.id,path:parts,witnessFingerprint:digest(value),status,...(target?{classId:target.id}:{}),...(condition?{condition}:{}),semanticClosure:'notEstablished',runtimeEligible:false});
  }
  if(!rec(access)||!Object.keys(access).length){add([],access,'lookupShapePending');continue;}
  for(const [source,group] of Object.entries(access)){
   if(!text(source)||!rec(group)||!Object.keys(group).length){add([source],group,'lookupShapePending');continue;}
   const counts=new Map();
   for(const name of Object.keys(group))if(text(name)){const k=key(source,name);counts.set(k,(counts.get(k)||0)+1);}
   for(const [name,value] of Object.entries(group)){
    const parts=[source,name];
    if(!text(name)){add(parts,value,'lookupShapePending');continue;}
    const k=key(source,name),candidates=classes.get(k)??[],condition=parseClassAccessDetails(value);
    if(counts.get(k)!==1){add(parts,value,'duplicateAccessPending');continue;}
    if(candidates.length!==1){add(parts,value,candidates.length?'classEndpointAmbiguous':'classEndpointMissing');continue;}
    if(condition.kind==='unsupported'){add(parts,value,'conditionalAccessPending',candidates[0]);continue;}
    const ptr=x=>x.replace(/~/g,'~0').replace(/\//g,'~1');
    emit(i,'spellClassVariant','/mechanics/upstreamSpell/access/classVariant/'+parts.map(ptr).join('/'),candidates[0].id,'class');
    add(parts,value,'linked',candidates[0],condition);
   }
  }
 }
 records.sort((a,b)=>cmp(a.spellId,b.spellId)||cmp(JSON.stringify(a.path),JSON.stringify(b.path)));
 assert(records.length===summary.declarations&&summary.declarations===summary.linked+summary.pending,'functionalMainVariantSpellAccountingMismatch');
 return {summary,records,semanticClosure:'notEstablished',runtimeEligible:false};
}
module.exports={bindMainSpellLinks,parseClassAccessDetails,bindMainVariantSpellLinks};
