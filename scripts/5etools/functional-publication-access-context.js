'use strict';
// Read-only editorial declarations and spell access witnesses.
// Neither a publication citation nor a list membership is a runtime grant.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const assert=(ok,c='functionalPublicationAccessBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const era=v=>['2014','2024'].includes(v);
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
const publications={};
for(const k of ['Item','Spell','Feature','Class','Origin','Creature'])publications['homebrew'+k+'PublicationRelationshipPending']='homebrew'+k+'PublicationReview';
const editorialFields=['reprintedAs','additionalSources','otherSources'];
const accessFields=['races','backgrounds','optionalfeatures','feats','subclasses','classList','additionalSpells'];
function publicationProjection(field,v){
 // Preserve source/page as a literal citation only, not a resolved source ID.
 if(!['additionalSources','otherSources'].includes(field)||!rec(v)||!text(v.source)||Object.keys(v).some(k=>!['source','page'].includes(k))||Object.hasOwn(v,'page')&&!(Number.isSafeInteger(v.page)&&v.page>=0))return null;
 return {type:'literalPublicationCitation',sourceCode:v.source,...(Object.hasOwn(v,'page')?{page:v.page}:{}),publicationIdentity:'notEstablished'};
}
function buildPublicationAccessContext(plan,manifest,items,snapshots,typed,rows=new Map(plan.rows.map(r=>[coord(r),r])),outputs=new Map(manifest.ledger.flatMap(l=>l.outputs.map(o=>[o.id,{o,l,r:rows.get(l.coordinate)}])))){
 const byId=new Map(items.map(i=>[i.id,i])),edges=new Map(),reverse=new Map();
 for(const e of typed.edges)if(e.relation==='spellClass'){const list=edges.get(e.fromId)||[];list.push(e);edges.set(e.fromId,list);}
 for(const e of typed.alternativeSpellForward.records){const list=reverse.get(e.spellId)||[];list.push(e);reverse.set(e.spellId,list);}
 const records=[],lookups=new Map(),summary={physicalRows:0,obligations:0,outputRecords:0,fields:0,byAction:{publicationRelationship:0,spellAccessAndChoice:0},byKind:{},byStatus:{},ownersWithoutFields:0,semanticClosureEstablished:0,runtimeEligible:false};
 let lastKey,lastDoc;
 function physical(r){
  return readPendingValue(r,snapshots[r.origin],plan.commits[r.origin],()=>{const key=JSON.stringify([r.origin,r.path]);if(key!==lastKey){lastKey=key;lastDoc=snapshots[r.origin].readJson(r.path);}return lastDoc;});
 }
 function bound(id){
  const i=byId.get(id),b=outputs.get(id),p=i?.provenance,r=b?.r;
  if(!i||!b||!r||r.disposition!=='included'||p.origin!==(r.origin==='main'?'5etools':'homebrew')||p.path!==r.path||p.index!==r.index||p.blob!==r.blob||p.commit!==plan.commits[r.origin]||b.l.inputFingerprint!==r.valueFingerprint)return null;
  return {i,b,r,endpoint:{id,coordinate:b.l.coordinate,inputFingerprint:r.valueFingerprint,outputFingerprint:b.o.fingerprint,rulesEra:i.source?.rulesEra}};
 }
 function direct(i){return !i.metadata?.versionOrigin&&!i.metadata?.variantTemplateKey&&!i.metadata?.homebrewCopyReview&&!i.metadata?.homebrewOriginParent&&!i.provenance?.lineage?.length;}
 for(const l of manifest.ledger){
  if(l.status!=='partialReview')continue;
  const work=l.diagnostics.filter(c=>Object.hasOwn(publications,c)||['homebrewSpellAccessReviewPending','alternativeSpellAccessPending'].includes(c));
  if(!work.length)continue;
  const row=rows.get(l.coordinate);assert(row&&row.disposition==='included'&&row.valueFingerprint===l.inputFingerprint&&l.outputs.length);
  const raw=physical(row);assert(rec(raw));
  summary.physicalRows++;
  for(const code of work){
   const action=Object.hasOwn(publications,code)?'publicationRelationship':'spellAccessAndChoice';
   summary.obligations++;summary.byAction[action]++;
   for(const o of l.outputs){
    const owner=bound(o.id);assert(owner&&owner.b.l.coordinate===l.coordinate);
    const i=owner.i,m=i.payload?.mechanics,fields=[];
    const add=(kind,path,value,projection,witness)=>{
     const field=seal({kind,path,rawFingerprint:digest(value),ownerId:i.id,ownerOutputFingerprint:o.fingerprint,action,status:projection?'lookupReady':'contextPending',...(projection?{projection}:{}),...(witness?{witness}:{}),runtimeEligible:false});
     assert(!lookups.has(field.fingerprint));lookups.set(field.fingerprint,{field,rulesEra:i.source?.rulesEra});fields.push(field);summary.fields++;bump(summary.byKind,kind);bump(summary.byStatus,field.status);
    };
    if(action==='publicationRelationship'){
     const evidence=i.metadata?.[publications[code]],observed=evidence?.observed;
     assert(row.origin==='homebrew'&&evidence?.status==='publicationRelationshipPending'&&evidence.runtimeEligible===false&&rec(observed));
     for(const field of editorialFields){
      if(!Object.hasOwn(observed,field))continue;
      assert(Array.isArray(observed[field])&&observed[field].length>0);
      const variant=evidence.basis==='literalVariantInheritance';
      if(variant)assert(row.kind==='magicvariant'&&i.metadata?.variantTemplateKey&&evidence.inputFingerprint===row.valueFingerprint&&evidence.expandedFingerprint===i.metadata.homebrewVariantReview?.expandedFingerprint&&Array.isArray(raw.inherits?.[field])&&digest(raw.inherits[field])===digest(observed[field]));
      const literal=direct(i)&&Array.isArray(raw[field])&&digest(raw[field])===digest(observed[field]);
      for(const [n,v] of observed[field].entries())add(field,variant?['inherits',field,n]:[field,n],v,literal?publicationProjection(field,v):null);
     }
    }else if(code==='homebrewSpellAccessReviewPending'){
     assert(row.origin==='homebrew'&&i.kind==='spell');
     const access=i.metadata?.homebrewSpellAccess;
     assert(access?.runtimeEligible===false&&Array.isArray(access.direct)&&Array.isArray(access.alternativeFields)&&Array.isArray(access.otherAccessFields));
     const exact=direct(i)&&rec(m?.upstreamSpellRecord)&&digest(m.upstreamSpellRecord)===row.valueFingerprint;
     if(access.policy){
      const classes=raw.classes;
      const observation=classes===undefined?'classesAbsent':rec(classes)&&classes.fromClassList===undefined?'directListAbsent':rec(classes)&&Array.isArray(classes.fromClassList)&&classes.fromClassList.length===0?'directListEmpty':null;
      add('classListObservation',['classes'],{policy:access.policy,listObservation:access.listObservation??null},exact&&access.policy==='directClassListNotObserved'&&observation&&observation===access.listObservation?{type:'noDirectListDeclared',observation}:null);
     }
     for(const d of access.direct){
      const v=d.raw,physicalValue=raw.classes?.fromClassList?.[d.ordinal],target=d.targetId?bound(d.targetId):null;
      const links=(edges.get(i.id)||[]).filter(e=>e.targetId===d.targetId&&e.status==='resolvedIdentity');
      const ready=exact&&physicalValue!==undefined&&digest(physicalValue)===digest(v)&&rec(v)&&Object.keys(v).length===2&&text(v.name)&&text(v.source)&&d.status==='resolvedIdentity'&&target&&target.i.kind==='class'&&direct(target.i)&&target.i.payload?.mechanics?.upstreamClassRecord?.name===v.name&&target.i.provenance.sourceCode===v.source&&era(i.source?.rulesEra)&&target.i.source.rulesEra===i.source.rulesEra&&links.length===1&&Array.isArray(i.payload.classIds)&&i.payload.classIds.includes(d.targetId);
      add('directClass',['classes','fromClassList',d.ordinal],v,ready?{type:'declaredClassMembership',endpoint:target.endpoint}:null,ready?{edgeFingerprint:digest(links[0])}:undefined);
     }
     for(const field of access.alternativeFields)add('alternativeClassField',['classes',field],m?.upstreamSpellRecord?.classes?.[field]??null,null);
     for(const field of access.otherAccessFields)add('otherSpellAccess',[field],m?.upstreamSpellRecord?.[field]??null,null);
    }else{
     assert(row.origin==='main'&&i.kind==='spell');
     for(const e of reverse.get(i.id)||[]){
      const target=e.ownerId?bound(e.ownerId):null,descriptor=e.reversePath.reduce((v,k)=>rec(v)&&Object.hasOwn(v,k)?v[k]:undefined,m?.upstreamSpell?.access);
      const valid=e.status==='explicitUidWitness'&&e.eraStatus==='sameEra'&&target&&era(i.source?.rulesEra)&&target.i.source.rulesEra===i.source.rulesEra&&direct(i)&&direct(target.i)&&descriptor!==undefined;
      const witnesses=e.witnesses.filter(w=>w.status==='resolvedIdentity'&&!w.context?.choiceCandidate&&!w.qualifier&&w.blockBinding?.descriptorCompatible===true);
      // Evidence of a forward literal declaration only. Mode, entitlement,
      // level, choices, defaults, redirects and selectors remain separate.
      add('reverseSpellAccess',e.reversePath,{reverseFingerprint:e.reverseFingerprint,forwardFingerprint:digest(e)},valid&&witnesses.length?{type:'forwardLiteralEvidence',endpoint:target.endpoint,witnessFingerprints:witnesses.map(digest)}:null);
     }
    }
    if(!fields.length)summary.ownersWithoutFields++;
    records.push({action,diagnostic:code,coordinate:l.coordinate,inputFingerprint:row.valueFingerprint,ownerId:i.id,ownerOutputFingerprint:o.fingerprint,rulesEra:i.source?.rulesEra,fields});summary.outputRecords++;
   }
  }
 }
 assert(summary.fields===lookups.size&&summary.obligations===Object.values(summary.byAction).reduce((n,v)=>n+v,0));
 const prepared=seal({schemaVersion:'dnd-upstream-publication-access-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,typedDependencies:typed.fingerprint},summary,records,complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-publication-access-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.fieldFingerprint)&&era(q.rulesEra),'functionalPublicationAccessRequestInvalid');
  const match=lookups.get(q.fieldFingerprint),field=match?.field,review=q.review;
  if(review!==undefined)assert(field&&review.fieldFingerprint===field.fingerprint&&review.ownerOutputFingerprint===field.ownerOutputFingerprint&&review.projectionFingerprint===digest(field.projection??null)&&review.rulesEra===q.rulesEra&&review.scope==='declarationLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalPublicationAccessReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(field){
   if(field.status!=='lookupReady')reason='declarationPending';
   else if(match.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedDeclarationLookup';result=clone(field.projection);}
  }
  return seal({schemaVersion:'dnd-upstream-publication-access-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),aliasAuthorized:false,precedenceAuthorized:false,grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared,evaluate};
}
module.exports={buildPublicationAccessContext,publicationProjection};
