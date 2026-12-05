'use strict';
// Internal consumer of the independently verified raw dependency readback.
// Literal fields only, never effect execution, action economy, qualification,
// facility construction, spell grants, purchases or character mutation.
const {digest}=require('./integrated-review');
const {scan,resolveUid}=require('./tag-uid-preview');
const assert=(ok,c)=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const integer=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000;
const paths={cult:'data/cultsboons.json',boon:'data/cultsboons.json',facility:'data/bastions.json',action:'data/actions.json',status:'data/conditionsdiseases.json',disease:'data/conditionsdiseases.json',trap:'data/trapshazards.json',hazard:'data/trapshazards.json',vehicle:'data/vehicles.json',vehicleUpgrade:'data/vehicles.json'};
const spaces=['cramped','roomy','vast'],orders=['empower','craft','research','trade','recruit','harvest'];
function projectFields(kind,v,resolve){
 const fields=[];
 const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e12;
 const flatNumbers=(x,keys)=>rec(x)&&Object.keys(x).length>0&&Object.keys(x).every(k=>keys.includes(k)&&number(x[k]));
 const add=(path,raw,status,projection)=>fields.push({path,rawFingerprint:digest(raw),status,...(projection?{projection}:{}),mechanicalEffectAuthorized:false});
 const literal=(path,raw,ok)=>add(path,raw,ok?'literalVerified':'fieldPending',ok?{value:clone(raw)}:undefined);
 function list(path,value,validator){
  if(value===undefined)return;
  if(!Array.isArray(value)||!value.length){add(path,value,'fieldPending');return;}
  value.forEach((x,i)=>literal(path+'/'+i,x,validator(x)));
 }
 function reference(path,raw,result,extra){
  const direct=['resolvedIdentity','resolvedReferenceIdentity'].includes(result.status);
  const candidate=['defaultIdentityCandidate','defaultReferenceIdentityCandidate'].includes(result.status);
  add(path,raw,direct?'identityVerified':candidate?'defaultCandidate':'fieldPending',{...extra,identity:clone(result),effectiveRedirect:'notEstablished'});
 }
 if(kind==='action'){
  if(v.time===undefined)add('/time',null,'fieldPending');
  else list('/time',v.time,x=>rec(x)&&Object.keys(x).length===2&&integer(x.number)&&x.number>0&&['action','bonus','reaction'].includes(x.unit));
  if(v.seeAlsoAction!==undefined){
   if(Array.isArray(v.seeAlsoAction))v.seeAlsoAction.forEach((x,i)=>text(x)?reference('/seeAlsoAction/'+i,x,resolve('action',x.split('|'))):add('/seeAlsoAction/'+i,x,'fieldPending'));
   else add('/seeAlsoAction',v.seeAlsoAction,'fieldPending');
  }
  if(v.fromVariant!==undefined)add('/fromVariant',v.fromVariant,'fieldPending');
 }else if(kind==='facility'){
  literal('/facilityType',v.facilityType,['basic','special'].includes(v.facilityType));
  if(v.level!==undefined)literal('/level',v.level,[5,9,13,17].includes(v.level));
  list('/space',v.space,x=>spaces.includes(x));
  list('/orders',v.orders,x=>orders.includes(x));
  list('/hirelings',v.hirelings,x=>rec(x)&&Object.keys(x).every(k=>['exact','min','space'].includes(k))&&Number(Object.hasOwn(x,'exact'))+Number(Object.hasOwn(x,'min'))===1&&integer(x.exact??x.min)&&(x.exact??x.min)>0&&(!Object.hasOwn(x,'space')||spaces.includes(x.space)));
  // Prerequisite shapes remain visible and pending; no assumed eligibility.
  if(v.prerequisite!==undefined)add('/prerequisite',v.prerequisite,'fieldPending');
 }else if(['status','disease'].includes(kind)){
  if(v.type!==undefined)literal('/type',v.type,text(v.type));
  if(v.entries!==undefined)add('/entries',v.entries,'fieldPending');
  // Keep prose pending while qualifying explicit inline references only.
  // Paths refer to physical string leaves, with original tag offsets.
  function walk(x,path,depth){
   if(depth>32)return;
   if(Array.isArray(x)){x.forEach((y,i)=>walk(y,path+'/'+i,depth+1));return;}
   if(rec(x)){for(const [k,y] of Object.entries(x))walk(y,path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1'),depth+1);return;}
   if(typeof x!=='string'||!x.includes('{@'))return;
   const parsed=scan(x);if(parsed.error)return;
   for(const n of parsed.nodes)if(n.depth===0&&['condition','status','disease','spell'].includes(n.tag))
    reference(path+'@'+n.start,n.raw,resolve(n.tag,n.parts),{start:n.start,end:n.end,entryFingerprint:digest(x),scope:'inlineRuleIdentityOnly'});
  }
  if(v.entries!==undefined)walk(v.entries,'/entries',0);
 }else if(['trap','hazard'].includes(kind)){
  if(v.trapHazType!==undefined)literal('/trapHazType',v.trapHazType,['MECH','SMPL','TRP','HAUNT','MAG','CMPX','WLD','WTH','ENV','EST','GEN'].includes(v.trapHazType));
  list('/rating',v.rating,x=>rec(x)&&Object.keys(x).length===2&&[1,2,3,4].includes(x.tier)&&['nuisance','setback','moderate','dangerous','deadly'].includes(x.threat));
  if(v.initiative!==undefined)literal('/initiative',v.initiative,integer(v.initiative));
  list('/duration',v.duration,x=>rec(x)&&Object.keys(x).length===1&&x.type==='instant');
  for(const k of ['entries','effect','trigger','countermeasures','eActive','eDynamic','eConstant','hauntBonus','initiativeNote'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
 }else if(kind==='vehicle'){
  literal('/vehicleType',v.vehicleType,['OBJECT','SHIP','SPELLJAMMER','INFWAR','ELEMENTAL_AIRSHIP','CREATURE'].includes(v.vehicleType));
  list('/terrain',v.terrain,x=>['sea','air','space','land'].includes(x));
  const size=x=>['T','S','M','L','H','G'].includes(x);
  if(Array.isArray(v.size))list('/size',v.size,size);else if(v.size!==undefined)literal('/size',v.size,size(v.size));
  for(const k of ['capCrew','capPassenger','capCreature','capCargo','cost','weight','ac','hp','str','dex','con','int','wis','cha'])if(v[k]!==undefined)literal('/'+k,v[k],number(v[k])&&(!['capCrew','capPassenger','capCreature','ac','hp','str','dex','con','int','wis','cha'].includes(k)||Number.isSafeInteger(v[k]))&&(!['str','dex','con','int','wis','cha'].includes(k)||v[k]<=30));
  for(const k of ['speed','pace'])if(v[k]!==undefined)literal('/'+k,v[k],number(v[k])||flatNumbers(v[k],['walk','fly','swim','climb','burrow']));
  if(v.hull!==undefined){
   if(!rec(v.hull))add('/hull',v.hull,'fieldPending');
   else for(const [k,x] of Object.entries(v.hull))literal('/hull/'+k.replace(/~/g,'~0').replace(/\//g,'~1'),x,['ac','hp','dt'].includes(k)&&Number.isSafeInteger(x)&&number(x));
  }
  for(const k of ['immune','conditionImmune','dimensions','actionThresholds','capCrewNote','entries','control','movement','weapon','action','station','actionStation','reaction','trait','type'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
 }else if(kind==='vehicleUpgrade'){
  list('/upgradeType',v.upgradeType,x=>['IWM:W','SHP:W','SHP:O','IWM:A','SHP:H','SHP:M','SHP:F','IWM:G'].includes(x));
  if(v.entries!==undefined)add('/entries',v.entries,'fieldPending');
 }else{
  literal('/type',v.type,text(v.type));
  if(v.signatureSpells!==undefined){
   const s=v.signatureSpells;
   if(!rec(s)||typeof s.entry!=='string')add('/signatureSpells',s,'fieldPending');
   else{
    const parsed=scan(s.entry);
    if(parsed.error||!parsed.nodes.length)add('/signatureSpells/entry',s.entry,'fieldPending');
    else for(const n of parsed.nodes){
     if(n.tag==='spell'&&n.depth===0)reference('/signatureSpells/entry@'+n.start,n.raw,resolve('spell',n.parts),{start:n.start,end:n.end,entryFingerprint:digest(s.entry),scope:'inlineSignatureSpellIdentityOnly'});
     else if(n.depth===0)add('/signatureSpells/entry@'+n.start,n.raw,'fieldPending');
    }
   }
  }
  for(const key of ['abilityEntry','goal','cultists'])if(v[key]!==undefined)add('/'+key,v[key],'fieldPending');
 }
 // Publication relationships remain evidence only, separate from identity.
 if(['status','disease','trap','hazard','vehicle','vehicleUpgrade'].includes(kind)&&v.reprintedAs!==undefined)add('/reprintedAs',v.reprintedAs,'fieldPending');
 return fields;
}
function buildReferenceRuleContext(plan,manifest,index,referenceEndpoints,referencePacks){
 const rows=new Map(plan.rows.filter(r=>Object.hasOwn(paths,r.kind)).map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.filter(l=>rows.has(l.coordinate)).map(l=>[l.coordinate,l]));
 const endpoints=new Map(referenceEndpoints.filter(r=>Object.hasOwn(paths,r.kind)).map(r=>[r.id,r])),owners=new Map(),fields=new Map();
 const summary={rows:0,supportedRows:0,unsupportedRows:0,fields:0,literalVerified:0,identityVerified:0,defaultCandidate:0,fieldPending:0,byKind:{},byKindFields:{},semanticClosureEstablished:0,runtimeEligible:false};
 for(const pack of referencePacks)for(const ref of pack.records){
  if(!Object.hasOwn(paths,ref.kind)||ref.usage!=='mechanicalReferencePending')continue;
  const k=coord(ref.provenance),r=rows.get(k),l=ledger.get(k),o=l?.referenceOutput;
  if(l?.status!=='mechanicalReferencePending')continue; // verified fallback stays outside contract
  assert(r&&r.disposition==='included'&&o?.id===ref.id&&o.packId===pack.id&&o.fingerprint===digest(ref)&&r.valueFingerprint===digest(ref.content)&&!owners.has(ref.id),'functionalReferenceRuleOwnerMismatch');
  const ep=endpoints.get(ref.id),v=ref.content;
  // vehicleUpgrade is a physically preserved extra mechanical collection,
  // not a resolver root. Require its exact sealed row/provenance instead.
  const physicalUpgrade=r.kind==='vehicleUpgrade'&&r.rootArray===true&&r.lane==='otherCollection'&&ref.provenance.kind===r.kind&&ref.provenance.commit===plan.commits?.main&&ref.provenance.blob===r.blob&&ref.provenance.inputFingerprint===r.valueFingerprint&&ref.sourceId===r.sourceId&&ref.activation==='review-required'&&ref.mechanicallyExecutable===false;
  const supported=r.origin==='main'&&r.path===paths[r.kind]&&((ep&&coord(ep)===k)||physicalUpgrade)&&rec(v)&&!['_copy','_versions','_mod','_templates'].some(x=>Object.hasOwn(v,x));
  const adapter={id:ref.id,provenance:{origin:'5etools'},source:{rulesEra:'unknown'}};
  const values=supported?projectFields(ref.kind,v,(tag,parts)=>resolveUid(adapter,index,tag,parts,{allowDisplay:true})):[],ownerFields=[];
  for(const field of values){
   const f=seal({...field,ownerId:ref.id,ownerInputFingerprint:r.valueFingerprint});
   const key=JSON.stringify([ref.id,f.path]);assert(!fields.has(key),'functionalReferenceRuleDuplicateField');fields.set(key,f);ownerFields.push(f);
   summary.fields++;summary[f.status]++;
  }
  const owner=seal({referenceId:ref.id,coordinate:k,kind:ref.kind,inputFingerprint:r.valueFingerprint,status:supported?'fieldsObserved':'unsupportedOwner',fields:ownerFields});
  owners.set(ref.id,owner);summary.rows++;summary[supported?'supportedRows':'unsupportedRows']++;
  summary.byKind[ref.kind]=(summary.byKind[ref.kind]||0)+1;
  summary.byKindFields[ref.kind]=(summary.byKindFields[ref.kind]||0)+ownerFields.length;
 }
 for(const [k,l] of ledger)if(l.status==='mechanicalReferencePending')assert(owners.has(l.referenceOutput?.id),'functionalReferenceRuleCoverageMismatch');
 assert(summary.rows===summary.supportedRows+summary.unsupportedRows&&summary.fields===summary.literalVerified+summary.identityVerified+summary.defaultCandidate+summary.fieldPending,'functionalReferenceRuleCoverageMismatch');
 const prepared=seal({schemaVersion:'dnd-upstream-reference-rule-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,owners:[...owners.values()].sort((a,b)=>cmp(a.coordinate,b.coordinate)),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-reference-rule-request.v1'&&q.contextFingerprint===prepared.fingerprint&&typeof q.ownerId==='string'&&typeof q.path==='string'&&['2014','2024'].includes(q.rulesEra),'functionalReferenceRuleRequestInvalid');
  const f=fields.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(f&&review.fieldFingerprint===f.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='literalFieldLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalReferenceRuleReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(f){
   if(!['literalVerified','identityVerified'].includes(f.status))reason='fieldEvidencePending';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedFieldMatched';result=clone(f);}
  }
  return seal({schemaVersion:'dnd-upstream-reference-rule-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),eligibilityAuthorized:false,grantAuthorized:false,mechanicalEffectAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:clone(prepared),evaluate};
}
module.exports={buildReferenceRuleContext,projectFields};
