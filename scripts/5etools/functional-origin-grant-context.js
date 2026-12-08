'use strict';
// Physical declarations only. Alternatives are separate; no union of grants,
// inherited subrace grants, resource consumption, or state mutation.
const {digest}=require('./integrated-review');
const {exposePrepared}=require('./functional-prepared-report');
const {normalizeSchedule,scheduledCount}=require('./semantic-eligibility');
const assert=(ok,c='functionalOriginGrantBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.length>0&&v.trim()===v&&!/[{}|\r\n]/.test(v);
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const actions={homebrewOriginSemanticsReviewPending:'originChoiceAndGrant',homebrewFeatureGrantReviewPending:'featureGrant'};
const abilities=['str','dex','con','int','wis','cha'];
const skills=new Set(['acrobatics','animal handling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleight of hand','stealth','survival']);
const finiteNames=v=>Array.isArray(v)&&v.length>0&&v.every(text)&&new Set(v).size===v.length;
const specialNames=new Set(['other','any','anyStandard','anyExotic','anyArtisansTool','anyMusicalInstrument','choose','anySkill','anyTool','anyLanguage']);
const profFields=['skillProficiencies','toolProficiencies','languageProficiencies','weaponProficiencies','armorProficiencies','savingThrowProficiencies','expertise','skillToolLanguageProficiencies'];
function projectOriginGrantFields(raw,kind){
 const fields=[];
 const add=(path,value,projection)=>fields.push({path,rawFingerprint:digest(value),status:projection?'literalVerified':'fieldPending',...(projection?{projection}:{}),grantAuthorized:false});
 for(const k of profFields){
  if(!Object.hasOwn(raw,k))continue;
  const v=raw[k];
  if(!Array.isArray(v)||!v.length){add('/'+k,v,null);continue;}
  v.forEach((g,n)=>{
   let projection=null;
   if(rec(g)&&Object.keys(g).length&&['skillProficiencies','toolProficiencies','languageProficiencies'].includes(k)){
    const validName=x=>text(x)&&!specialNames.has(x)&&!/^any/i.test(x)&&(k!=='skillProficiencies'||skills.has(x));
    const fixed=[],choices=[];let ok=true;
    for(const [key,value] of Object.entries(g)){
     if(key==='choose'){
      const c=value;
      if(!rec(c)||Object.keys(c).some(x=>!['from','count'].includes(x))||!finiteNames(c.from)||!c.from.every(validName)||!int(c.count??1,1,c.from.length)){ok=false;continue;}
      choices.push({options:clone(c.from),count:c.count??1});
     }else if(value===true&&validName(key))fixed.push(key);
     else ok=false;
    }
    if(ok&&choices.length<=1&&(!choices.length||choices[0].options.every(x=>!fixed.includes(x))))projection={kind:'finiteProficiencyAlternative',category:k,ordinal:n,fixed,...(choices.length?{choice:choices[0]}:{}),alternativeSelectionAuthorized:false};
   }
   add('/'+k+'/'+n,g,projection);
  });
 }
 if(Object.hasOwn(raw,'ability')){
  const v=raw.ability;
  if(!Array.isArray(v)||!v.length)add('/ability',v,null);
  else v.forEach((g,n)=>{
   let projection=null;
   if(rec(g)&&Object.keys(g).length&&Object.keys(g).every(k=>abilities.includes(k)||['choose','max'].includes(k))&&int(g.max??20,1,30)){
    const fixed=Object.entries(g).filter(([k])=>abilities.includes(k)).map(([ability,amount])=>({ability,amount}));
    const c=g.choose,validChoice=c===undefined||rec(c)&&Object.keys(c).every(k=>['from','count','amount'].includes(k))&&finiteNames(c.from)&&c.from.every(a=>abilities.includes(a)&&!fixed.some(f=>f.ability===a))&&int(c.count??1,1,c.from.length)&&int(c.amount??1,1,10);
    if(fixed.every(f=>int(f.amount,1,10))&&validChoice&&(fixed.length||c))projection={kind:'finiteAbilityAlternative',ordinal:n,fixed,max:g.max??20,...(c?{choice:{options:clone(c.from),count:c.count??1,amount:c.amount??1}}:{}),alternativeSelectionAuthorized:false};
   }
   // Weighted alternatives are evaluated independently, not collapsed into
   // an inferred background rule or combined with another group.
   if(rec(g)&&Object.keys(g).length===1&&rec(g.choose)&&Object.keys(g.choose).length===1&&rec(g.choose.weighted)){
    const w=g.choose.weighted;
    if(Object.keys(w).every(k=>['from','weights'].includes(k))&&finiteNames(w.from)&&w.from.every(a=>abilities.includes(a))&&Array.isArray(w.weights)&&w.weights.length>0&&w.weights.length<=w.from.length&&w.weights.every(a=>int(a,1,10)))projection={kind:'weightedAbilityDeclaration',ordinal:n,options:clone(w.from),weights:clone(w.weights),maximumScore:'notEstablished',alternativeSelectionAuthorized:false};
   }
   add('/ability/'+n,g,projection);
  });
 }
 for(const [k,selector] of [['optionalfeatureProgression','featureType'],['featProgression','category']]){
  if(!Object.hasOwn(raw,k))continue;
  const v=raw[k];if(!Array.isArray(v)||!v.length){add('/'+k,v,null);continue;}
  v.forEach((g,n)=>{
   const schedule=rec(g)?normalizeSchedule(g.progression):null;
   add('/'+k+'/'+n,g,rec(g)&&Object.keys(g).every(x=>['name',selector,'progression'].includes(x))&&finiteNames(g[selector])&&schedule?.status==='structured'?{kind:'literalGrantSchedule',selector:{field:selector,codes:clone(g[selector])},schedule,selectionSemantics:'notEstablished'}:null);
  });
 }
 for(const k of ['size','speed','darkvision','blindsight']){
  if(!Object.hasOwn(raw,k))continue;
  const v=raw[k],ok=k==='size'?typeof v==='string'&&['T','S','M','L','H','G'].includes(v)||finiteNames(v)&&v.every(x=>['T','S','M','L','H','G'].includes(x)):k==='speed'?int(v,0,10000)||rec(v)&&Object.keys(v).length>0&&Object.entries(v).every(([key,n])=>['walk','fly','swim','climb','burrow'].includes(key)&&int(n,0,10000)):int(v,0,10000);
  add('/'+k,v,ok?{kind:'literalOriginField',value:clone(v)}:null);
 }
 for(const k of ['additionalSpells','consumes','feats','startingEquipment','prerequisite','fromFeature','resist','immune','vulnerable','conditionImmune','creatureTypes','entries'])if(Object.hasOwn(raw,k))add('/'+k,raw[k],null);
 return fields;
}
function buildOriginGrantContext(plan,manifest,packs,snapshots,rows,{sharedReadOnly=false}={}){
 const target=manifest.ledger.filter(l=>l.status==='partialReview'&&l.diagnostics.some(d=>Object.hasOwn(actions,d)));
 const ids=new Set(target.flatMap(l=>l.outputs.map(o=>o.id))),items=new Map();
 for(const pack of packs)for(const item of pack.items)if(ids.has(item.id)){assert(!items.has(item.id));items.set(item.id,{item,packId:pack.id});}
 const owners=[],ownerById=new Map(),fields=new Map(),summary={physicalRows:target.length,outputRecords:0,byAction:{},byStatus:{},fields:0,literalVerified:0,fieldPending:0,byProjection:{},semanticClosureEstablished:0,runtimeEligible:false};
 let lastKey,lastDoc;
 for(const l of target){
  const r=rows.get(l.coordinate);assert(r?.origin==='homebrew'&&r.disposition==='included'&&r.valueFingerprint===l.inputFingerprint&&r.sourceId===l.sourceId&&l.outputs.length);
  const s=snapshots[r.origin],key=JSON.stringify([r.origin,r.path]);assert(s?.commit===plan.commits[r.origin]&&s.files.get(r.path)===r.blob);
  if(lastKey!==key){lastKey=key;lastDoc=s.readJson(r.path);}
  const raw=lastDoc[r.kind]?.[r.index];assert(rec(raw)&&digest(raw)===r.valueFingerprint);
  const work=l.diagnostics.filter(d=>Object.hasOwn(actions,d)).map(d=>actions[d]);work.forEach(a=>bump(summary.byAction,a));
  for(const o of l.outputs){
   const e=items.get(o.id),i=e?.item;
   assert(i&&e.packId===o.packId&&digest(i)===o.fingerprint&&i.provenance.origin==='homebrew'&&i.provenance.commit===s.commit&&i.provenance.path===r.path&&i.provenance.index===r.index&&i.provenance.blob===r.blob&&!ownerById.has(i.id));
   const m=i.payload?.mechanics,original=r.kind==='condition'?m?.upstreamCondition:r.kind==='subrace'?m?.subraceRecord:['race','background'].includes(r.kind)?m?.upstreamOrigin:m?.upstreamFeature;
   const direct=rec(original)&&digest(original)===r.valueFingerprint&&!i.metadata?.homebrewCopyReview&&!['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k));
   const status=!direct?'unsupportedOwner':r.kind==='subrace'?'childDeclarationOnly':'directDeclaration';
   const ownerFields=(direct?projectOriginGrantFields(raw,r.kind):[]).map(f=>{
    const value=seal({...f,ownerId:i.id,inputFingerprint:r.valueFingerprint,outputFingerprint:o.fingerprint});
    const k=JSON.stringify([i.id,f.path]);assert(!fields.has(k));fields.set(k,value);summary.fields++;summary[f.status]++;if(f.projection)bump(summary.byProjection,f.projection.kind);return value;
   });
   const owner=seal({coordinate:l.coordinate,inputFingerprint:r.valueFingerprint,outputFingerprint:o.fingerprint,ownerId:i.id,rulesEra:i.source.rulesEra,status,work,fields:ownerFields});
   owners.push(owner);ownerById.set(i.id,owner);summary.outputRecords++;bump(summary.byStatus,status);
  }
 }
 assert(summary.outputRecords===items.size&&summary.fields===summary.literalVerified+summary.fieldPending);
 const prepared=seal({schemaVersion:'dnd-upstream-origin-grant-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,owners:owners.sort((a,b)=>cmp(a.ownerId,b.ownerId)),semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-origin-grant-request.v1'&&q.contextFingerprint===prepared.fingerprint&&typeof q.ownerId==='string'&&typeof q.path==='string'&&['2014','2024'].includes(q.rulesEra)&&['lookup','selection','level'].includes(q.operation),'functionalOriginGrantRequestInvalid');
  if(q.operation==='selection')assert(Array.isArray(q.selected)&&q.selected.length<=100&&q.selected.every(text),'functionalOriginGrantRequestInvalid');
  if(q.operation==='level')assert(int(q.level,1,20),'functionalOriginGrantRequestInvalid');
  const owner=ownerById.get(q.ownerId),f=fields.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(f&&review.fieldFingerprint===f.fingerprint&&review.rulesEra===q.rulesEra&&review.scope===q.operation&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(x=>typeof x==='string'&&x.trim()),'functionalOriginGrantReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(f){
   if(f.status!=='literalVerified')reason='fieldEvidencePending';
   else if(owner.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else if(q.operation==='lookup'){status='contextSatisfied';reason='reviewedDeclarationMatched';result=clone(f.projection);}
   else if(q.operation==='level'&&f.projection.kind==='literalGrantSchedule'){
    const count=scheduledCount(f.projection.schedule,q.level);
    if(count===undefined)reason='scheduleLevelPending';
    else{status='contextSatisfied';reason='declaredCountMatched';result={count,level:q.level};}
   }else if(q.operation==='selection'&&['finiteAbilityAlternative','finiteProficiencyAlternative'].includes(f.projection.kind)){
    const c=f.projection.choice,selected=q.selected,ok=c?selected.length===c.count&&new Set(selected).size===selected.length&&selected.every(x=>c.options.includes(x)):selected.length===0;
    status=ok?'contextSatisfied':'contextNotSatisfied';reason=ok?'declaredChoiceShapeMatched':'declaredChoiceShapeMismatch';result={selected:clone(selected),selectionShapeOnly:true};
   }else reason='operationPending';
  }
  return seal({schemaVersion:'dnd-upstream-origin-grant-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,selectionAuthorized:false,allocationAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:exposePrepared(prepared,sharedReadOnly),evaluate};
}
module.exports={buildOriginGrantContext,projectOriginGrantFields};
