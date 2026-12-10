'use strict';
// Review-only derived item and creature facts. Reuse existing bounded
// expansion/lineage verifiers, then corroborate literals independently.
const {digest}=require('./integrated-review');
const {verifyVariantOutput,verifyVariantBaseEndpoint,pendingCodes,payloadFields}=require('./functional-homebrew-variants');
const {verifyCopyOutput}=require('./functional-homebrew-copy');
const {projectItemFields}=require('./functional-item-mechanical-context');
const assert=(ok,c='functionalDerivedCreatureBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const actions={homebrewVariantSemanticsReviewPending:'variantMechanicalContract',homebrewCopySemanticsReviewPending:'copyMechanicalContract',homebrewCreatureSemanticsReviewPending:'creatureMechanicalContract'};
const variantLiteralFields=new Set(['bonusAc','bonusWeapon','bonusWeaponAttack','bonusWeaponDamage','bonusSpellAttack','bonusSpellSaveDc','bonusSavingThrow','bonusAbilityCheck','bonusProficiencyBonus','charges','recharge','rechargeAmount','weight','value','ac','reload']);
function projectCreatureFields(raw){
 const fields=[];
 const add=(key,value,projection)=>fields.push({path:'/'+key,rawFingerprint:digest(value),status:projection?'literalVerified':'fieldPending',...(projection?{projection}:{}),mechanicalEffectAuthorized:false});
 for(const k of ['str','dex','con','int','wis','cha'])if(Object.hasOwn(raw,k)){
  const v=raw[k];add(k,v,int(v,1,30)?{kind:'abilityScore',value:v,modifier:Math.floor((v-10)/2)}:null);
 }
 if(Object.hasOwn(raw,'ac')){
  const v=raw.ac,a=Array.isArray(v)&&v.length===1?v[0]:null;
  const n=int(a,0,100)?a:rec(a)&&int(a.ac,0,100)&&Object.keys(a).every(k=>['ac','from'].includes(k))&&(!Object.hasOwn(a,'from')||Array.isArray(a.from)&&a.from.every(text))?a.ac:null;
  add('ac',v,n!==null?{kind:'unconditionalDeclaredAc',value:n}:null);
 }
 if(Object.hasOwn(raw,'hp')){
  const v=raw.hp,ok=rec(v)&&int(v.average,0,100000)&&typeof v.formula==='string'&&Object.keys(v).every(k=>['average','formula'].includes(k));
  add('hp',v,ok?{kind:'declaredAverageHp',value:v.average,formula:v.formula,formulaEvaluationAuthorized:false}:null);
 }
 if(Object.hasOwn(raw,'speed')){
  const v=raw.speed,ok=int(v,0,10000)||rec(v)&&Object.keys(v).length>0&&Object.entries(v).every(([k,n])=>['walk','fly','swim','climb','burrow'].includes(k)&&int(n,0,10000));
  add('speed',v,ok?{kind:'literalMovement',value:clone(v)}:null);
 }
 // A printed bonus is a declaration, not a reconstructed proficiency or
 // modifier. Reject the whole map if any member is conditional/unknown.
 const abilityKeys=new Set(['str','dex','con','int','wis','cha']);
 const skillKeys=new Set(['acrobatics','animal handling','arcana','athletics','deception','history','insight','intimidation','investigation','medicine','nature','perception','performance','persuasion','religion','sleight of hand','stealth','survival']);
 for(const [key,allowed,kind] of [['save',abilityKeys,'declaredSavingThrowBonuses'],['skill',skillKeys,'declaredSkillBonuses']]){
  if(!Object.hasOwn(raw,key))continue;
  const value=raw[key],entries=rec(value)?Object.entries(value):[];
  const ok=entries.length>0&&entries.every(([k,v])=>allowed.has(k)&&typeof v==='string'&&/^[+-]\d+$/.test(v)&&int(Number(v),-100,100));
  add(key,value,ok?{kind,value:Object.fromEntries(entries.map(([k,v])=>[k,Number(v)])),proficiencyInferred:false}:null);
 }
 for(const k of ['cr','resist','immune','conditionImmune','vulnerable','trait','action','bonus','reaction','legendary','mythic','spellcasting','legendaryGroup','senses','languages','size','type'])if(Object.hasOwn(raw,k))add(k,raw[k],null);
 return fields;
}
function buildDerivedCreatureContext(plan,manifest,packs,snapshots,rows=new Map(plan.rows.map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),{sharedReadOnly=false}={}){
 const target=manifest.ledger.filter(l=>l.status==='partialReview'&&l.diagnostics.some(d=>Object.hasOwn(actions,d)));
 const all=new Map();
 for(const pack of packs)for(const item of pack.items){assert(!all.has(item.id));all.set(item.id,{item,packId:pack.id});}
 const owners=[],ownerIndex=new Map(),fields=new Map(),summary={physicalRows:target.length,outputRecords:0,byAction:{},byStatus:{},fields:0,literalVerified:0,fieldPending:0,semanticClosureEstablished:0,runtimeEligible:false};
 let lastKey,lastDoc;
 function physical(r){
  const s=snapshots[r.origin],key=JSON.stringify([r.origin,r.path]);
  assert(s&&s.commit===plan.commits[r.origin]&&s.files.get(r.path)===r.blob);
  if(key!==lastKey){lastKey=key;lastDoc=s.readJson(r.path);}
  const raw=lastDoc[r.kind]?.[r.index];assert(rec(raw)&&digest(raw)===r.valueFingerprint);return raw;
 }
 for(const l of target){
  const r=rows.get(l.coordinate);assert(r?.origin==='homebrew'&&r.disposition==='included'&&r.valueFingerprint===l.inputFingerprint&&r.sourceId===l.sourceId&&l.outputs.length);
  const raw=physical(r),work=l.diagnostics.filter(d=>Object.hasOwn(actions,d)).map(d=>actions[d]);
  for(const a of work)bump(summary.byAction,a);
  for(const o of l.outputs){
   const entry=all.get(o.id),i=entry?.item;
   assert(i&&entry.packId===o.packId&&digest(i)===o.fingerprint&&i.provenance.origin==='homebrew'&&i.provenance.commit===plan.commits.homebrew&&i.provenance.path===r.path&&i.provenance.index===r.index&&i.provenance.blob===r.blob&&!ownerIndex.has(i.id));
   let status='unsupportedOwner',projected=[],witnesses=[];
   function add(f,sourceRow,sourcePath){
    projected.push({...f,witness:{coordinate:coord(sourceRow),inputFingerprint:sourceRow.valueFingerprint,path:sourcePath}});
   }
   if(work.includes('variantMechanicalContract')){
    assert(verifyVariantOutput(r,i,rows,plan.commits));
    const e=i.metadata.homebrewVariantReview,b=e.base,br=rows.get(coord(b)),baseRaw=physical(br),target=all.get(b.endpointId),endpoint=target?.item,bl=ledger.get(coord(b));
    const output=bl?.outputs.find(x=>x.id===b.endpointId);
    assert(endpoint&&output&&output.packId===target.packId&&digest(endpoint)===output.fingerprint&&['weapon','armor','equipment'].includes(endpoint.kind)&&!endpoint.metadata?.variantTemplateKey&&endpoint.source.rulesEra===i.source.rulesEra&&endpoint.provenance.entityKey===b.key&&endpoint.provenance.path===br.path&&endpoint.provenance.index===br.index&&endpoint.provenance.blob===br.blob&&digest(baseRaw)===digest(b.raw));
    assert(verifyVariantBaseEndpoint(baseRaw,endpoint,e));
    for(const p of e.pendingExpressions??[]){
     const field=p.field,property=field+'Expression';
     assert(Object.hasOwn(pendingCodes,field)&&l.diagnostics.includes(pendingCodes[field])&&!Object.hasOwn(baseRaw,field)&&!Object.hasOwn(i.payload,payloadFields[field])&&p.expression===raw.inherits[property]);
     add({path:'/'+property,rawFingerprint:digest(raw.inherits[property]),status:'fieldPending',mechanicalEffectAuthorized:false},r,'/inherits/'+property);
    }
    witnesses.push({kind:'variantBase',coordinate:coord(br),inputFingerprint:br.valueFingerprint,endpointId:b.endpointId,outputFingerprint:output.fingerprint});
    const h=raw.inherits,expanded=i.payload.mechanics.upstreamItem;
    for(const field of ['value','weight']){
     const property=field+'Expression',n=require('./magic-item-converter').constantVariantExpression(field,h[property]);
     if(n===undefined)continue;
     assert(expanded[field]===n);
     add({path:'/'+property,rawFingerprint:digest(h[property]),status:'literalVerified',projection:{kind:'constantVariantExpression',field,value:n},mechanicalEffectAuthorized:false},r,'/inherits/'+property);
    }
    for(const f of projectItemFields(expanded,{onlyFields:variantLiteralFields})){
     const k=f.path.slice(1);
     // Do not interpret a transformation. Only literals identical to
     // their explicit inheritance source or unchanged base are eligible.
     if(f.status!=='literalVerified'||!variantLiteralFields.has(k))continue;
     if(Object.hasOwn(h,k+'Expression')||Object.hasOwn(h,k+'Mult'))continue;
     if(Object.hasOwn(h,k)&&digest(h[k])===f.rawFingerprint)add(f,r,'/inherits/'+k);
     else if(k!=='value'&&!Object.hasOwn(h,k)&&Object.hasOwn(baseRaw,k)&&digest(baseRaw[k])===f.rawFingerprint)add(f,br,'/'+k);
    }
    status='variantLiteralsObserved';
   }
   if(work.includes('copyMechanicalContract')){
    assert(i.metadata?.homebrewCopyReview&&verifyCopyOutput(r,i,rows,plan.commits));
    const e=i.metadata.homebrewCopyReview;
    let prior=raw;
    const seen=new Set([l.coordinate]);
    for(const c of e.chain){
     const k=coord(c),br=rows.get(k),v=physical(br);
     assert(!seen.has(k)&&prior._copy?.source===v.source&&text(prior._copy?.name)&&text(v.name)&&prior._copy.name.trim().toLowerCase()===v.name.trim().toLowerCase());
     seen.add(k);prior=v;
     witnesses.push({kind:'copyParent',coordinate:k,inputFingerprint:br.valueFingerprint});
    }
    assert(!Object.hasOwn(prior,'_copy'));
    add({path:'/copyLineage',rawFingerprint:digest(raw._copy),status:'literalVerified',projection:{kind:'verifiedLineage',chainLength:e.chain.length,resolvedFingerprint:e.resolvedFingerprint,modificationsAuthorized:false},mechanicalEffectAuthorized:false},r,'/_copy');
    status='copyLineageObserved';
   }
   if(work.includes('creatureMechanicalContract')){
    assert(i.kind==='creatureStatBlock');
    const v=i.payload.mechanics.upstreamCreature,direct=digest(v)===r.valueFingerprint&&!i.metadata?.homebrewCopyReview;
    if(direct){
     for(const f of projectCreatureFields(raw))add(f,r,f.path);
     status='creatureLiteralsObserved';
    }
   }
   const ownerFields=projected.map(f=>{
    const result=seal({...f,ownerId:i.id,outputFingerprint:o.fingerprint});
    const k=JSON.stringify([i.id,f.path]);assert(!fields.has(k));fields.set(k,result);summary.fields++;summary[f.status]++;return result;
   });
   const owner=seal({coordinate:l.coordinate,inputFingerprint:r.valueFingerprint,ownerId:i.id,outputFingerprint:o.fingerprint,rulesEra:i.source.rulesEra,work,status,witnesses,fields:ownerFields});
   owners.push(owner);ownerIndex.set(i.id,owner);summary.outputRecords++;bump(summary.byStatus,status);
  }
 }
 assert(summary.fields===summary.literalVerified+summary.fieldPending);
 const prepared=seal({schemaVersion:'dnd-upstream-derived-creature-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,owners:owners.sort((a,b)=>cmp(a.ownerId,b.ownerId)),semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-derived-creature-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.ownerId)&&text(q.path)&&['2014','2024'].includes(q.rulesEra),'functionalDerivedCreatureRequestInvalid');
  const owner=ownerIndex.get(q.ownerId),f=fields.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(f&&review.fieldFingerprint===f.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='literalDerivedOrCreatureLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalDerivedCreatureReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(f){
   if(f.status!=='literalVerified')reason='fieldEvidencePending';
   else if(owner.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedLiteralMatched';result=clone(f.projection);}
  }
  return seal({schemaVersion:'dnd-upstream-derived-creature-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),modifierAuthorized:false,grantAuthorized:false,creatureMutationAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:require('./functional-prepared-report').exposePrepared(prepared,sharedReadOnly),evaluate};
}
module.exports={buildDerivedCreatureContext,projectCreatureFields};
