'use strict';
// Exact private deck composition/readback. No shuffle, random draw, card
// removal, replacement state, implicit policy approval, copy prose expansion or effects.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const text=v=>typeof v==='string'&&v.length>0&&v.trim()===v&&!/[|{}\r\n]/.test(v);
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const key=(...v)=>JSON.stringify(v);
const identity=(name,set,source)=>key(name.toLowerCase(),set.toLowerCase(),source.toLowerCase());
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const pinnedMain='2512db75eb48ef06f6190b086a82430887906dca';
// Extracted vocabulary from pinned js/utils.js DataUtil.deck.unpackUidCard,
// js/parser.js Parser.getTagSource and js/render.js Renderer.tag.TagCard.
// Do not execute upstream JS or carry the default into other snapshots.
const defaultPolicy=seal({mainCommit:pinnedMain,tag:'card',defaultSource:'DMG',basis:['DataUtil.deck.unpackUidCard','Parser.getTagSource','Renderer.tag.TagCard.defaultSource'],scope:'pinnedMainCardSourceOnly'});
function declaration(value,allowDefault){
 const v=typeof value==='string'?{uid:value}:value;
 if(!rec(v)||Object.keys(v).some(k=>!['uid','count','replacement'].includes(k))||typeof v.uid!=='string'||v.count!==undefined&&(!Number.isSafeInteger(v.count)||v.count<1||v.count>1000)||v.replacement!==undefined&&typeof v.replacement!=='boolean')return {status:'unsupportedDeclaration'};
 const parts=v.uid.split('|');
 if(parts.length===2&&parts.every(text)){
  if(!allowDefault)return {status:'defaultSourcePending',uid:v.uid};
  return {status:'explicitDeclaration',uid:v.uid,parts:[...parts,defaultPolicy.defaultSource],sourceBasis:'pinnedDefaultSource',multiplicity:v.count??1,replacement:v.replacement??null};
 }
 if(parts.length!==3||!parts.every(text))return {status:'unsupportedDeclaration'};
 return {status:'explicitDeclaration',uid:v.uid,parts,multiplicity:v.count??1,replacement:v.replacement??null};
}
function createDeckCardSession(plan,manifest,referencePacks){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&digest(pb)===pf&&plan.executable===false&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits)&&manifest.complete===false&&manifest.runtimeEligible===false&&manifest.executable===false,'functionalDeckCardBindingMismatch');
 const inputs=new Map(plan.rows.filter(r=>['deck','card'].includes(r.kind)).map(r=>[key(r.origin,r.path,r.kind,r.index),r]));
 const ledger=new Map(manifest.ledger.filter(l=>inputs.has(l.coordinate)).map(l=>[l.coordinate,l]));
 const expected=new Map(),seen=new Set(),cardIndex=new Map(),cards=new Map(),decks=new Map(),byStatus={};
 for(const [coordinate,r] of inputs){
  const l=ledger.get(coordinate);
  assert(l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalDeckCardRowMismatch');
  if(l.status==='mechanicalReferencePending'){
   assert(r.disposition==='included'&&l.referenceOutput?.usage==='mechanicalReferencePending'&&!l.outputs.length,'functionalDeckCardRowMismatch');
   expected.set(coordinate,l.referenceOutput);
  }
 }
 const bound=[];
 for(const pack of referencePacks)for(const ref of pack.records){
  if(!['deck','card'].includes(ref.kind))continue;
  const p=ref.provenance,k=key(p.origin,p.path,p.kind,p.index),row=inputs.get(k),o=expected.get(k);
  if(!o)continue; // other legitimate auxiliary/consultation usages stay outside this contract
  assert(row&&!seen.has(k)&&p.kind===ref.kind&&p.commit===plan.commits[row.origin]&&p.blob===row.blob&&p.inputFingerprint===row.valueFingerprint&&ref.sourceId===row.sourceId&&ref.usage==='mechanicalReferencePending'&&ref.activation==='review-required'&&ref.mechanicallyExecutable===false&&o.id===ref.id&&o.packId===pack.id&&o.fingerprint===digest(ref)&&digest(ref.content)===row.valueFingerprint,'functionalDeckCardRowMismatch');
  seen.add(k);bound.push({coordinate:k,row,ref});
 }
 assert(seen.size===expected.size,'functionalDeckCardCoverageMismatch');
 const isPinnedMain=b=>b.row.origin==='main'&&b.row.path==='data/decks.json'&&b.row.rootArray===true&&Number.isSafeInteger(b.row.index)&&b.row.index>=0;
 for(const b of bound.filter(b=>b.row.kind==='card')){
  const v=b.ref.content,valid=isPinnedMain(b)&&rec(v)&&text(v.name)&&text(v.set)&&text(v.source)&&b.row.sourceId===key('main',v.source);
  const descriptor={coordinate:b.coordinate,referenceId:b.ref.id,inputFingerprint:b.row.valueFingerprint,status:valid?'identityCandidate':'unsupportedCard'};
  cards.set(b.coordinate,{descriptor,value:clone(v)});
  if(valid){const k=identity(v.name,v.set,v.source),list=cardIndex.get(k)||[];list.push(b.coordinate);cardIndex.set(k,list);}
 }
 for(const list of cardIndex.values())for(const k of list)cards.get(k).descriptor.status=list.length===1?'identityVerified':'ambiguousIdentity';
 const allowDefault=plan.commits.main===pinnedMain;
 const deckInputs=new Map(),deckIdentity=new Map();
 const summary={rows:bound.length,decks:0,cards:cards.size,readyDecks:0,pendingDecks:0,declarations:0,boundDeclarations:0,pendingDeclarations:0,declaredCopies:0,defaultDeclarations:0,defaultEndpointsVerified:0,derivedCompositionsVerified:0,byDeclarationStatus:byStatus,byCardStatus:{},byDeckStatus:{},semanticClosureEstablished:0,runtimeEligible:false};
 for(const {descriptor} of cards.values())bump(summary.byCardStatus,descriptor.status);
 for(const b of bound.filter(b=>b.row.kind==='deck')){
  const v=b.ref.content,valid=isPinnedMain(b)&&rec(v)&&text(v.name)&&text(v.source)&&b.row.sourceId===key('main',v.source)&&Array.isArray(v.cards)&&v.cards.length>0;
  if(valid){
   const k=key(v.name.toLowerCase(),v.source.toLowerCase()),list=deckIdentity.get(k)||[];
   list.push(b.coordinate);deckIdentity.set(k,list);
  }
  deckInputs.set(b.coordinate,b.ref.content);
  const slots=[];
  if(valid)for(const [ordinal,value] of v.cards.entries()){
   const d=declaration(value,allowDefault);let slot={ordinal,...d};
   if(d.status==='explicitDeclaration'){
    const list=cardIndex.get(identity(...d.parts))||[];
    const {parts,...rest}=d;
    slot={ordinal,...rest,status:list.length===1?'endpointVerified':list.length?'ambiguousEndpoint':'endpointPending'};
    if(list.length===1){const card=cards.get(list[0]).descriptor;slot={...slot,cardCoordinate:card.coordinate,cardReferenceId:card.referenceId,cardInputFingerprint:card.inputFingerprint};}
    summary.declaredCopies+=d.multiplicity;
    if(d.sourceBasis==='pinnedDefaultSource'){summary.defaultDeclarations++;if(slot.status==='endpointVerified')summary.defaultEndpointsVerified++;}
   }
   slots.push(slot);summary.declarations++;bump(byStatus,slot.status);summary[slot.status==='endpointVerified'?'boundDeclarations':'pendingDeclarations']++;
  }
  const status=!valid?'unsupportedDeck':['_copy','_versions','_mod','_templates'].some(k=>Object.hasOwn(v,k))?'derivedDeckPending':slots.every(s=>s.status==='endpointVerified')?'compositionVerified':'compositionPending';
  const deck=seal({coordinate:b.coordinate,referenceId:b.ref.id,inputFingerprint:b.row.valueFingerprint,status,slots,...(slots.some(s=>s.sourceBasis==='pinnedDefaultSource')?{defaultPolicyFingerprint:defaultPolicy.fingerprint}:{})});
  decks.set(b.coordinate,deck);
 }
 // The child must explicitly supply its own complete membership. This narrow
 // lane establishes only composition, never inherited entries, art or text.
 // Require a direct same-source parent, presentation-only replaceArr of an
 // existing table, safe preserve vocabulary, and a subset of parent copies.
 for(const [coordinate,d] of decks){
  if(!allowDefault||d.status!=='derivedDeckPending'||!d.slots.length||!d.slots.every(s=>s.status==='endpointVerified'))continue;
  const v=deckInputs.get(coordinate),c=v._copy;
  if(!rec(c)||Object.keys(c).some(k=>!['name','source','_mod','_preserve'].includes(k))||!text(c.name)||c.source!==v.source||['_versions','_mod','_templates'].some(k=>Object.hasOwn(v,k))||!rec(c._mod)||Object.keys(c._mod).length!==1||!rec(c._mod.entries))continue;
  const mod=c._mod.entries;
  if(Object.keys(mod).some(k=>!['mode','replace','items'].includes(k))||mod.mode!=='replaceArr'||!rec(mod.replace)||Object.keys(mod.replace).length!==1||!Number.isSafeInteger(mod.replace.index)||mod.replace.index<0||!rec(mod.items)||mod.items.type!=='table'||!rec(c._preserve)||Object.entries(c._preserve).some(([k,x])=>!['page','srd','srd52','basicRules2024'].includes(k)||x!==true))continue;
  const parents=deckIdentity.get(key(c.name.toLowerCase(),c.source.toLowerCase()))||[];
  if(parents.length!==1||parents[0]===coordinate)continue;
  const parent=decks.get(parents[0]),rawParent=deckInputs.get(parents[0]);
  if(parent.status!=='compositionVerified'||parent.derivedComposition||!Array.isArray(rawParent.entries)||rawParent.entries[mod.replace.index]?.type!=='table')continue;
  const remaining=new Map();
  for(const s of parent.slots)remaining.set(s.cardCoordinate,(remaining.get(s.cardCoordinate)||0)+s.multiplicity);
  let valid=true;
  for(const s of d.slots){const n=(remaining.get(s.cardCoordinate)||0)-s.multiplicity;if(n<0){valid=false;break;}remaining.set(s.cardCoordinate,n);}
  if(!valid)continue;
  const {fingerprint,...body}=d;
  decks.set(coordinate,seal({...body,status:'compositionVerified',derivedComposition:{parentCoordinate:parent.coordinate,parentFingerprint:parent.fingerprint,parentInputFingerprint:parent.inputFingerprint,copyFingerprint:digest(c),scope:'explicitChildMembershipOnly',inheritedContent:'notEstablished',modificationScope:'entriesTableOnly',subsetVerified:true}}));
  summary.derivedCompositionsVerified++;
 }
 for(const d of decks.values()){summary.decks++;summary[d.status==='compositionVerified'?'readyDecks':'pendingDecks']++;bump(summary.byDeckStatus,d.status);}
 assert(summary.decks+summary.cards===summary.rows&&summary.boundDeclarations+summary.pendingDeclarations===summary.declarations,'functionalDeckCardCoverageMismatch');
 const prepared=seal({schemaVersion:'dnd-upstream-deck-card-context.v1',bindings:{inputPlan:pf,manifest:mf},...(allowDefault?{defaultPolicy}:{}),summary,decks:[...decks.values()].sort((a,b)=>cmp(a.coordinate,b.coordinate)),cards:[...cards.values()].map(c=>c.descriptor).sort((a,b)=>cmp(a.coordinate,b.coordinate)),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-deck-card-request.v1'&&request.contextFingerprint===prepared.fingerprint&&typeof request.coordinate==='string'&&['2014','2024'].includes(request.rulesEra)&&Number.isSafeInteger(request.ordinal)&&request.ordinal>=0&&Number.isSafeInteger(request.copyIndex)&&request.copyIndex>=0,'functionalDeckCardRequestInvalid');
  const deck=decks.get(request.coordinate),slot=deck?.slots[request.ordinal],review=request.editionReview;
  if(review!==undefined)assert(deck&&review.deckFingerprint===deck.fingerprint&&review.rulesEra===request.rulesEra&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalDeckCardEditionReviewMismatch');
  const composition=request.compositionReview,requiresComposition=!!(deck?.defaultPolicyFingerprint||deck?.derivedComposition);
  if(composition!==undefined)assert(deck&&requiresComposition&&composition.deckFingerprint===deck.fingerprint&&composition.rulesEra===request.rulesEra&&composition.scope==='explicitCompositionOnly'&&typeof composition.compatible==='boolean'&&[composition.reviewer,composition.reason,composition.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalDeckCardCompositionReviewMismatch');
  let status='contextPending',reason='deckUnavailable',result;
  if(deck){
   if(deck.status!=='compositionVerified')reason='compositionPending';
   else if(!slot||request.copyIndex>=slot.multiplicity){status='contextNotSatisfied';reason='slotNotFound';}
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else if(requiresComposition&&!composition)reason='compositionReviewPending';
   else if(requiresComposition&&!composition.compatible){status='contextNotSatisfied';reason='compositionDeclined';}
   else{status='contextSatisfied';reason='reviewedCardMatched';result={ordinal:slot.ordinal,copyIndex:request.copyIndex,multiplicity:slot.multiplicity,replacement:slot.replacement,...(slot.sourceBasis?{sourceBasis:slot.sourceBasis}:{}),...(deck.derivedComposition?{derivedCompositionScope:deck.derivedComposition.scope}:{}),cardCoordinate:slot.cardCoordinate,cardReferenceId:slot.cardReferenceId,cardInputFingerprint:slot.cardInputFingerprint,value:clone(cards.get(slot.cardCoordinate).value)};}
  }
  return seal({schemaVersion:'dnd-upstream-deck-card-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(request),status,reason,...(result?{result}:{}),writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:clone(prepared),evaluate};
}
module.exports={createDeckCardSession};
