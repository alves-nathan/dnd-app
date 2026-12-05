'use strict';
// Reuse physical selected-root and reference endpoint verification from raw
// readback. A consultation owner is never a canonical grant target.
const {identity}=require('./resolver');
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function ownerKey(r){
 const p=r.path;
 if(r.kind==='subclass'&&p.length===5)return identity('subclass',{classSource:p[1],className:p[2],source:p[3],shortName:p[4]});
 if(['feat','optionalfeature','background','race','reward','charoption'].includes(r.kind)&&p.length===3)return identity(r.kind,{source:p[1],name:p[2]});
 return null;
}
function buildAlternativeSpellReadback(plan,manifest,typed,roots,referenceEndpoints,edges){
 const reverse=typed.mainAlternativeSpellLinks,forward=typed.alternativeSpellForward;
 const selected=new Map(),ledger=new Map(manifest.ledger.map(r=>[r.coordinate,r])),refs=new Map(referenceEndpoints.map(r=>[coord(r),r]));
 const descriptors=new Map(plan.rows.map(r=>[coord(r),r]));
 for(const r of roots.records){
  if(r.origin!=='main')continue;
  const list=selected.get(r.key)??[];list.push(r);selected.set(r.key,list);
 }
 const records=[],summary={ownerPending:0,defaultCandidates:0,defaultCorroborated:0,defaultPending:0,byOwnerStatus:{},byOwnerKind:{},byLedgerStatus:{}};
 for(const r of reverse.records){
  if(r.ownerId)continue;
  summary.ownerPending++;bump(summary.byOwnerKind,r.kind);
  let status='unsupportedOwnerShape',evidence;
  if(['ownerMissing','referenceOwnerPending'].includes(r.status)){
   let k;try{k=ownerKey(r);}catch{k=null;}
   if(k){
    const list=selected.get(k)??[];
    if(!list.length)status='noSelectedPhysicalIdentity';
    else if(list.length!==1)status='ambiguousPhysicalIdentity';
    else{
     const root=list[0],c=coord(root),l=ledger.get(c),d=descriptors.get(c),ref=refs.get(c);
     assert(l&&d&&d.disposition==='included'&&d.blob===root.blob&&l.inputFingerprint===d.valueFingerprint&&l.sourceId===d.sourceId,'functionalAlternativeOwnerLedgerMismatch');
     bump(summary.byLedgerStatus,l.status);
     if(ref){
      assert(l.referenceOutput?.id===ref.id&&l.referenceOutput.usage===ref.usage,'functionalAlternativeOwnerReferenceMismatch');
      status=ref.usage==='mechanicalReferencePending'?'verifiedMechanicalReferenceEndpoint':'verifiedConsultationEndpoint';
     }else if(l.outputs.length)status='canonicalProjectionMismatch';
     else status='physicalRootWithoutEndpoint';
     evidence={coordinate:c,inputFingerprint:l.inputFingerprint,ledgerStatus:l.status,...(ref?{referenceId:ref.id,usage:ref.usage}:{}),outputIds:l.outputs.map(o=>o.id)};
    }
   }
  }else if(r.status==='derivedRaceOwnerPending')status='derivedRaceIdentityPending';
  else if(r.status==='unsupportedAccessCategoryPending')status='unsupportedAccessCategoryPending';
  bump(summary.byOwnerStatus,status);
  records.push({spellId:r.spellId,reverseFingerprint:digest(r),status,...(evidence?{evidence}:{}),semanticClosure:'notEstablished',runtimeEligible:false});
 }
 // Independently corroborate the static default candidate in the selected
 // root index, not merely in the set of emitted canonical items.
 const byPath=new Map();
 for(const e of edges)if(e.family==='structuredSpell'&&e.relation==='additionalSpell'){
  const k=JSON.stringify([e.fromId,e.path]),list=byPath.get(k)??[];list.push(e);byPath.set(k,list);
 }
 // Shared edge witnesses are immutable during this report. Hash once per
 // physical declaration, not per spell candidate in a selector universe.
 const edgeHashes=new WeakMap();
 const hashes=e=>{let h=edgeHashes.get(e);if(!h){h={raw:digest(e.raw),context:digest(e.context)};edgeHashes.set(e,h);}return h;};
 const defaults=[];
 const selectorCandidates=[];
 const classEdges=new Map((typed.edges??[]).filter(e=>e.relation==='spellClass').map(e=>[digest(e),e]));
 for(const r of forward.records){
 const witnesses=r.selectorWitnesses??[];if(!witnesses.length)continue;
 const forwardFingerprint=digest(r);
 for(const w of witnesses){
  const list=byPath.get(JSON.stringify([r.ownerId,w.path]))??[];
  const exact=list.filter(e=>e.status==='selectorPending'&&hashes(e).raw===w.rawFingerprint&&hashes(e).context===digest(w.context));
  const classVerified=!w.selector?.predicates?.class||Array.isArray(w.classEvidence)&&w.classEvidence.length>0&&w.classEvidence.every(c=>{const e=classEdges.get(c.edgeFingerprint);return e&&e.fromId===r.spellId&&e.resolvedItemId===c.classId&&e.status==='resolvedIdentity'&&e.remainingLinkContract?.status==='structureVerified'&&e.fromEra===e.targetEra&&digest(e.spellListCondition)===digest(c.condition)&&(c.condition?.kind==='unconditional'||c.condition?.unqualified===true)&&w.selector.predicates.class.includes(c.className);});
  selectorCandidates.push({forwardFingerprint,witnessFingerprint:digest(w),ownerId:r.ownerId,spellId:r.spellId,path:w.path,status:exact.length===1&&list.length===1&&classVerified?'boundedSelectorCorroborated':'boundedSelectorPending',candidateUniverse:'notEstablished',grantAuthorized:false,runtimeEligible:false});
 }}
 selectorCandidates.sort((a,b)=>cmp(a.forwardFingerprint,b.forwardFingerprint)||cmp(a.path,b.path));
 summary.boundedSelectorWitnesses=selectorCandidates.length;
 summary.boundedSelectorCorroborated=selectorCandidates.filter(r=>r.status==='boundedSelectorCorroborated').length;
 summary.boundedSelectorPending=summary.boundedSelectorWitnesses-summary.boundedSelectorCorroborated;
 for(const r of forward.records){
  if(r.status!=='defaultUidCandidate')continue;
  summary.defaultCandidates++;
  const witnesses=r.witnesses.filter(w=>w.status==='defaultIdentityCandidate').map(w=>{
   const list=byPath.get(JSON.stringify([r.ownerId,w.path]))??[];
   const exact=list.filter(e=>hashes(e).raw===w.rawFingerprint&&hashes(e).context===digest(w.context)&&e.status==='defaultIdentityCandidate'&&e.defaulted===true&&e.basis==='upstreamStaticDefaultNoRedirect'&&e.targetId===r.spellId);
   return {path:w.path,witnessFingerprint:digest(w),status:exact.length===1&&list.length===1?'staticDefaultCorroborated':'staticDefaultPending'};
  });
  const status=witnesses.length&&witnesses.every(w=>w.status==='staticDefaultCorroborated')?'staticDefaultCorroborated':'staticDefaultPending';
  summary[status==='staticDefaultCorroborated'?'defaultCorroborated':'defaultPending']++;
  defaults.push({spellId:r.spellId,ownerId:r.ownerId,forwardFingerprint:digest(r),status,witnesses,effectiveRedirect:'notEstablished',semanticClosure:'notEstablished',runtimeEligible:false});
 }
 records.sort((a,b)=>cmp(a.spellId,b.spellId)||cmp(a.reverseFingerprint,b.reverseFingerprint));
 defaults.sort((a,b)=>cmp(a.spellId,b.spellId)||cmp(a.forwardFingerprint,b.forwardFingerprint));
 assert(summary.ownerPending===reverse.summary.ownerPending&&summary.defaultCandidates===forward.summary.defaultUidCandidate&&summary.defaultCorroborated+summary.defaultPending===summary.defaultCandidates,'functionalAlternativeSpellReadbackAccountingMismatch');
 return {summary,records,defaults,selectorCandidates,scope:'selectedPhysicalOwnerAndStaticDefaultEvidence',semanticClosure:'notEstablished',grantAuthorized:false,runtimeEligible:false};
}
module.exports={buildAlternativeSpellReadback};
