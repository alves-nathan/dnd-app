'use strict';
// Compare private physical reference coverage to the original work queue.
// A bounded lookup contract is neither runtime implementation nor approval.
const {digest}=require('./integrated-review');
const assert=(ok,c='functionalReferenceContractReconciliationMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const ruleKinds=new Set(['cult','boon','facility','action','status','disease','trap','hazard','vehicle','vehicleUpgrade','object','psionic','charoption','encounter','itemEntry','itemTypeAdditionalEntries','makebrewCreatureTrait','makebrewCreatureAction','monsterTemplate','legendaryGroupTemplate','individual','hoard','dragon','gems','artObjects','magicItems','dragonMundaneItems']);
const contractFor=k=>['deck','card'].includes(k)?'deckCard':k==='itemGroup'?'itemGroup':k==='reward'?'rewardSpell':ruleKinds.has(k)?'referenceRule':null;
function buildReferenceContractReconciliation(queue,sessions){
 const {fingerprint:qf,...qb}=queue;
 assert(queue.schemaVersion==='dnd-upstream-functional-contract-work-queue.v1'&&digest(qb)===qf&&queue.complete===false&&queue.runtimeEligible===false&&queue.executable===false&&queue.summary.semanticClosureEstablished===0);
 const expected=new Map(queue.rows.filter(r=>r.status==='mechanicalReferencePending').map(r=>[r.coordinate,r]));
 assert(expected.size===(queue.summary.byStatus.mechanicalReferencePending||0)&&expected.size===queue.rows.filter(r=>r.status==='mechanicalReferencePending').length);
 const byCoordinate=new Map(),bindings={workQueue:qf};
 function report(name,schema,prepared,records,declaredCount,classify){
  const {fingerprint,...body}=prepared;
  assert(prepared.schemaVersion===schema&&digest(body)===fingerprint&&prepared.bindings.inputPlan===queue.bindings.inputPlan&&prepared.bindings.manifest===queue.bindings.manifest&&prepared.runtimeEligible===false&&prepared.executable===false&&prepared.semanticClosure==='notEstablished'&&prepared.summary.semanticClosureEstablished===0&&Array.isArray(records)&&records.length===declaredCount);
  bindings[name]=fingerprint;
  for(const record of records){
   const r=expected.get(record.coordinate);
   assert(r&&contractFor(r.kind)===name&&r.inputFingerprint===record.inputFingerprint&&r.referenceOutput?.id===record.referenceId&&r.referenceOutput.usage==='mechanicalReferencePending'&&!byCoordinate.has(record.coordinate));
   const state=classify(r.kind,record);
   assert(['boundedEvidence','partialEvidence','pendingEvidence','unsupportedScope'].includes(state));
   byCoordinate.set(record.coordinate,{contract:name,evidenceFingerprint:digest(record),state});
  }
 }
 const deck=sessions.deckCardSession.prepared,group=sessions.itemGroupSession.prepared,reward=sessions.rewardSpellSession.prepared,rule=sessions.referenceRuleSession.prepared;
 report('deckCard','dnd-upstream-deck-card-context.v1',deck,[...deck.decks,...deck.cards],deck.summary.rows,(kind,r)=>{
  if(kind==='card')return r.status==='identityVerified'?'boundedEvidence':r.status==='unsupportedCard'?'unsupportedScope':'pendingEvidence';
  return r.status==='compositionVerified'?'boundedEvidence':r.status==='unsupportedDeck'?'unsupportedScope':r.slots.some(s=>s.status==='endpointVerified')?'partialEvidence':'pendingEvidence';
 });
 report('itemGroup','dnd-upstream-item-group-context.v1',group,group.groups,group.summary.groups,(_,r)=>r.status==='membershipVerified'?'boundedEvidence':r.status==='unsupportedGroup'?'unsupportedScope':r.members.some(m=>m.status==='endpointVerified'||m.variantWitness)?'partialEvidence':'pendingEvidence');
 report('rewardSpell','dnd-upstream-reward-spell-context.v1',reward,reward.owners,reward.summary.rewards,(_,r)=>{
  if(r.status==='unsupportedOwner')return 'unsupportedScope';
  if(r.status==='noStructuredSpells')return 'pendingEvidence';
  const ready=r.declarations.filter(d=>d.status==='explicitDirect').length;
  return ready&&ready===r.declarations.length?'boundedEvidence':ready||r.declarations.some(d=>d.spellId)?'partialEvidence':'pendingEvidence';
 });
 report('referenceRule','dnd-upstream-reference-rule-context.v1',rule,rule.owners,rule.summary.rows,(_,r)=>{
  if(r.status==='unsupportedOwner')return 'unsupportedScope';
  const ready=r.fields.filter(f=>['literalVerified','identityVerified'].includes(f.status)).length;
  return ready&&ready===r.fields.length?'boundedEvidence':ready?'partialEvidence':'pendingEvidence';
 });
 const summary={referenceRows:expected.size,contractRows:byCoordinate.size,withoutContract:0,byState:{},byKind:{},byOrigin:{},byAction:{},semanticClosureEstablished:0,runtimeEligible:false,countsAdditiveAcrossUnits:false},records=[];
 for(const [coordinate,r] of expected){
  const e=byCoordinate.get(coordinate),contract=contractFor(r.kind);
  // A family routed to an existing contract must be accounted for. Do
  // not silently turn a lost record into a missing implementation.
  assert(!contract||e);
  const state=e?.state??'noContract';
  if(!e)summary.withoutContract++;
  bump(summary.byState,state);
  const kind=summary.byKind[r.kind]??={},origin=summary.byOrigin[r.origin]??={};
  summary.byKind[r.kind]=kind;summary.byOrigin[r.origin]=origin;bump(kind,state);bump(origin,state);
  assert(r.work.length===1&&r.work[0].diagnostic==='mechanicalReferencePending');
  const action=r.work[0].action,a=summary.byAction[action]??={};summary.byAction[action]=a;bump(a,state);
  records.push({coordinate,kind:r.kind,origin:r.origin,action,inputFingerprint:r.inputFingerprint,ledgerFingerprint:r.ledgerFingerprint,referenceId:r.referenceOutput.id,...(e??{contract:null,state}),semanticClosure:'notEstablished',runtimeEligible:false});
 }
 assert(summary.referenceRows===summary.contractRows+summary.withoutContract&&Object.values(summary.byState).reduce((n,x)=>n+x,0)===summary.referenceRows);
 return seal({schemaVersion:'dnd-upstream-reference-contract-reconciliation.v1',bindings,summary,records:records.sort((a,b)=>cmp(a.coordinate,b.coordinate)),scope:'privateReferenceContractCoverageOnly',complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildReferenceContractReconciliation};
