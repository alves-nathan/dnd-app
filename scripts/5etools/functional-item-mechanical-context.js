'use strict';
// Private, direct, input-bound item facts and hypothetical charge budgets.
// No equipment modifier, recharge event, attunement, spell or write is applied.
const {digest}=require('./integrated-review');
const assert=(ok,c='functionalItemMechanicalBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const code='homebrewItemMechanicsReviewPending';
const kinds=new Set(['equipment','weapon','armor','magicItem']);
const bonusFields=['bonusAc','bonusWeapon','bonusWeaponAttack','bonusWeaponDamage','bonusSpellAttack','bonusSpellSaveDc','bonusSavingThrow','bonusAbilityCheck','bonusProficiencyBonus'];
function projectItemFields(raw,{onlyFields}={}){
 const fields=[];
 function field(key,value,projection){
  if(onlyFields&&!onlyFields.has(key))return;
  fields.push({path:'/'+key,rawFingerprint:digest(value),status:projection?'literalVerified':'fieldPending',...(projection?{projection}:{}),mechanicalEffectAuthorized:false});
 }
 for(const key of bonusFields){
  if(!Object.hasOwn(raw,key))continue;
  const v=raw[key],n=typeof v==='number'?v:typeof v==='string'&&/^[+-]?\d{1,2}$/.test(v)?Number(v):NaN;
  field(key,v,int(n,-30,30)?{kind:'literalBonus',value:n}:null);
 }
 if(Object.hasOwn(raw,'charges')){
  const v=raw.charges;
  field('charges',v,int(v,1,1000)?{kind:'fixedChargeCapacity',value:v}:null);
 }
 if(Object.hasOwn(raw,'recharge')){
  const v=raw.recharge;
  field('recharge',v,typeof v==='string'&&['dawn','dusk','midnight','restLong','restShort','longRest','shortRest'].includes(v)?{kind:'literalRechargeMarker',value:v,resetSemantics:'notEstablished'}:null);
 }
 if(Object.hasOwn(raw,'rechargeAmount')){
  const v=raw.rechargeAmount,m=typeof v==='string'?/^([1-9]\d?)d([1-9]\d?)(?:\s*\+\s*(\d{1,2}))?$/.exec(v):null;
  field('rechargeAmount',v,int(v,0,1000)?{kind:'literalRechargeAmount',value:v}:m&&int(Number(m[1]),1,20)&&[4,6,8,10,12,20].includes(Number(m[2]))?{kind:'boundedDiceDeclaration',count:Number(m[1]),sides:Number(m[2]),add:Number(m[3]??0),randomRollAuthorized:false}:null);
 }
 for(const key of ['weight','value','ac','reload']){
  if(!Object.hasOwn(raw,key))continue;
  const v=raw[key],ok=!(key==='value'&&Object.hasOwn(raw,'currencyConversion'))&&typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e9&&(!['ac','reload'].includes(key)||Number.isSafeInteger(v));
  field(key,v,ok?{kind:'literalScalar',value:v}:null);
 }
 for(const key of ['packContents','additionalEntries','attachedSpells','reqAttune','baseItem','property','mastery','dmg1','dmg2','dmgType','range','entries','modifySpeed','ability','resist','immune','conditionImmune','vulnerable','bonusWeaponCritDamage','bonusSavingThrowConcentration','chargesAlt','rechargeAlt'])if(Object.hasOwn(raw,key))field(key,raw[key],null);
 return fields;
}
function buildItemMechanicalContext(plan,manifest,packs,snapshots,{sharedReadOnly=false}={}){
 const target=manifest.ledger.filter(l=>l.status==='partialReview'&&l.diagnostics.includes(code));
 const coords=new Set(target.map(l=>l.coordinate));
 const rows=new Map(plan.rows.filter(r=>coords.has(JSON.stringify([r.origin,r.path,r.kind,r.index]))).map(r=>[JSON.stringify([r.origin,r.path,r.kind,r.index]),r]));
 const targetIds=new Set(target.flatMap(l=>l.outputs.map(o=>o.id))),items=new Map();
 for(const pack of packs)for(const i of pack.items)if(targetIds.has(i.id)){
  assert(!items.has(i.id));items.set(i.id,{item:i,packId:pack.id});
 }
 const owners=[],fields=new Map(),ownerIndex=new Map(),summary={physicalRows:target.length,outputRecords:0,directRecords:0,unsupportedRecords:0,fields:0,literalVerified:0,fieldPending:0,byField:{},byReason:{},semanticClosureEstablished:0,runtimeEligible:false};
 let lastPath,lastOrigin,lastDoc;
 for(const l of target){
  const r=rows.get(l.coordinate);assert(r&&r.origin==='homebrew'&&r.disposition==='included'&&r.valueFingerprint===l.inputFingerprint&&r.sourceId===l.sourceId&&l.outputs.length>0);
  const snapshot=snapshots[r.origin];assert(snapshot&&snapshot.commit===plan.commits[r.origin]&&snapshot.files.get(r.path)===r.blob);
  if(lastPath!==r.path||lastOrigin!==r.origin){lastPath=r.path;lastOrigin=r.origin;lastDoc=snapshot.readJson(r.path);}
  const raw=lastDoc[r.kind]?.[r.index];assert(rec(raw)&&digest(raw)===r.valueFingerprint);
  for(const o of l.outputs){
   const entry=items.get(o.id),i=entry?.item;
   assert(i&&entry.packId===o.packId&&digest(i)===o.fingerprint&&kinds.has(i.kind)&&i.provenance.origin==='homebrew'&&i.provenance.path===r.path&&i.provenance.index===r.index&&i.provenance.blob===r.blob&&i.provenance.commit===snapshot.commit&&!ownerIndex.has(i.id));
   const direct=['item','baseitem'].includes(r.kind)&&!['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))&&!i.metadata?.homebrewCopyReview&&!i.metadata?.homebrewVariantReview&&rec(i.payload?.mechanics?.upstreamItem)&&digest(i.payload.mechanics.upstreamItem)===r.valueFingerprint;
   const reason=direct?'directPhysicalItem':'derivedOrNonidenticalPayload';
   const projected=direct?projectItemFields(raw):[];
   const ownerFields=projected.map(f=>{
    const result=seal({...f,ownerId:i.id,inputFingerprint:r.valueFingerprint,outputFingerprint:o.fingerprint});
    fields.set(JSON.stringify([i.id,f.path]),result);summary.fields++;summary[f.status]++;const by=summary.byField[f.path]??={};summary.byField[f.path]=by;bump(by,f.status);return result;
   });
   const owner=seal({coordinate:l.coordinate,ownerId:i.id,inputFingerprint:r.valueFingerprint,outputFingerprint:o.fingerprint,rulesEra:i.source.rulesEra,status:direct?'directFieldsObserved':'unsupportedOwner',reason,fields:ownerFields});
   ownerIndex.set(i.id,owner);owners.push(owner);summary.outputRecords++;summary[direct?'directRecords':'unsupportedRecords']++;bump(summary.byReason,reason);
  }
 }
 assert(rows.size===target.length&&items.size===summary.outputRecords&&summary.fields===summary.literalVerified+summary.fieldPending);
 const prepared=seal({schemaVersion:'dnd-upstream-item-mechanical-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,owners:owners.sort((a,b)=>cmp(a.ownerId,b.ownerId)),semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-item-mechanical-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.ownerId)&&['2014','2024'].includes(q.rulesEra)&&['fieldLookup','hypotheticalChargeBudget'].includes(q.operation)&&text(q.path),'functionalItemMechanicalRequestInvalid');
  if(q.operation==='hypotheticalChargeBudget')assert(q.path==='/charges'&&int(q.used,0,1000)&&int(q.requested,1,1000),'functionalItemMechanicalRequestInvalid');
  const owner=ownerIndex.get(q.ownerId),f=fields.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(f&&review.fieldFingerprint===f.fingerprint&&review.rulesEra===q.rulesEra&&review.scope===q.operation&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalItemMechanicalReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(f){
   if(f.status!=='literalVerified')reason='fieldEvidencePending';
   else if(owner.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else if(q.operation==='fieldLookup'){status='contextSatisfied';reason='reviewedFieldMatched';result=clone(f.projection);}
   else if(f.projection.kind==='fixedChargeCapacity'){
    const capacity=f.projection.value;
    if(q.used>capacity){status='contextNotSatisfied';reason='usedExceedsCapacity';}
    else{const remaining=capacity-q.used;status=q.requested<=remaining?'contextSatisfied':'contextNotSatisfied';reason=q.requested<=remaining?'hypotheticalCapacityAvailable':'hypotheticalCapacityExceeded';result={capacity,used:q.used,requested:q.requested,remaining};}
   }else reason='chargeCapacityPending';
  }
  return seal({schemaVersion:'dnd-upstream-item-mechanical-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,modifierAuthorized:false,consumeAuthorized:false,rechargeAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:require('./functional-prepared-report').exposePrepared(prepared,sharedReadOnly),evaluate};
}
module.exports={buildItemMechanicalContext,projectItemFields};
