'use strict';
// Directional, bounded decisions for additional spell relationships.
// A redirect witness is not a decision, and a decision is not a grant.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const era=v=>['2014','2024'].includes(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const seal=v=>({...v,fingerprint:digest(v)});
const id=r=>JSON.stringify([r.spellId,r.reversePath]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const literal=w=>w&&!w.context?.choiceCandidate&&!w.qualifier&&w.blockBinding?.descriptorCompatible===true;
const explicit=w=>literal(w)&&w.status==='resolvedIdentity';
function createAlternativeSpellPolicySession(typed,raw){
 const {fingerprint:tf,...tb}=typed,{fingerprint:rf,...rb}=raw;
 assert(typed.schemaVersion==='dnd-upstream-typed-dependency-report.v1'&&digest(tb)===tf&&typed.runtimeEligible===false&&typed.executable===false&&raw.schemaVersion==='dnd-upstream-functional-raw-dependencies.v1'&&digest(rb)===rf&&raw.typedDependencies===tf&&raw.runtimeEligible===false&&raw.executable===false,'functionalAlternativePolicyBindingMismatch');
 const forward=typed.alternativeSpellForward.records,reverse=typed.mainAlternativeSpellLinks.records,redirect=raw.spellRedirectEvidence;
 const byFingerprint=new Map(forward.map(r=>[digest(r),r])),revByFingerprint=new Map(reverse.map(r=>[digest(r),r])),references=new Map((redirect?.references??[]).map(r=>[digest(r),r])),redirects=new Map((redirect?.records??[]).map(r=>[digest(r),r]));
 // Independently corroborated defaults are eligible only on the exact
 // forward record and witness. A raw default candidate is insufficient.
 const defaultEvidence=new Map();
 for(const d of raw.alternativeSpellReadback?.defaults??[]){
  const r=byFingerprint.get(d.forwardFingerprint);
  assert(r&&r.ownerId===d.ownerId&&r.spellId===d.spellId&&r.status==='defaultUidCandidate','functionalAlternativePolicyDefaultBindingMismatch');
  if(d.status!=='staticDefaultCorroborated'||d.effectiveRedirect!=='notEstablished'||d.runtimeEligible!==false)continue;
  for(const v of d.witnesses){
   const matches=r.witnesses.filter(w=>w.path===v.path&&digest(w)===v.witnessFingerprint&&w.status==='defaultIdentityCandidate');
   assert(matches.length===1,'functionalAlternativePolicyDefaultWitnessMismatch');
   if(v.status!=='staticDefaultCorroborated')continue;
   const key=JSON.stringify([d.forwardFingerprint,v.witnessFingerprint]);
   assert(!defaultEvidence.has(key),'functionalAlternativePolicyDuplicateDefault');
   defaultEvidence.set(key,digest(v));
  }
 }
 const defaultWitness=(r,w)=>literal(w)&&w.status==='defaultIdentityCandidate'?defaultEvidence.get(JSON.stringify([digest(r),digest(w)])):undefined;
 const byOwnerSpell=new Map(),records=[],ids=new Set();
 for(const r of forward){const k=JSON.stringify([r.ownerId,r.spellId]),list=byOwnerSpell.get(k)??[];list.push(r);byOwnerSpell.set(k,list);}
 function add(r,w,kind,evidence,eras){
  const recordId=id(r),policyId=JSON.stringify([kind,recordId,w.path,evidence??null]);
  assert(!ids.has(policyId),'functionalAlternativePolicyDuplicate');ids.add(policyId);
  records.push(seal({id:policyId,kind,recordId,recordFingerprint:digest(r),witnessPath:w.path,witnessFingerprint:digest(w),witness:w,decisionGroup:JSON.stringify([r.ownerId,w.path]),contextEra:r.ownerEra,eras,evidenceFingerprint:evidence??null,allowedDispositions:['keepPending','declineCompatibility','allowBoundedContext'],grantAuthorized:false,runtimeEligible:false}));
 }
 for(const r of forward){
  if(!era(r.ownerEra)||!era(r.spellEra)||!r.ownerId||!['sameEra','mixedEra'].includes(r.eraStatus))continue;
  for(const w of r.witnesses){
   if(r.eraStatus==='mixedEra'&&explicit(w))add(r,w,'directMixedEra',null,[r.ownerEra,r.spellEra]);
   const evidence=defaultWitness(r,w);
   if(evidence)add(r,w,'staticDefault',evidence,[r.ownerEra,r.spellEra]);
  }
 }
 for(const v of redirect?.reverseWitnesses??[]){
  const r=byFingerprint.get(v.forwardFingerprint);
  assert(r&&r.spellId===v.spellId&&r.ownerId===v.ownerId&&v.status==='declaredMigrationCorroborated','functionalAlternativePolicyMigrationBindingMismatch');
  if(!era(r.ownerEra)||!era(r.spellEra)||!r.ownerId)continue;
  for(const fp of v.witnessFingerprints){
   const e=references.get(fp),d=e&&redirects.get(e.redirectFingerprint);
   assert(e&&d&&e.ownerId===r.ownerId&&e.targetId===r.spellId&&e.status==='redirectWitnessBound'&&d.status==='qualifiedRedirectVerified'&&d.source.itemId===e.sourceId&&d.target.itemId===e.targetId,'functionalAlternativePolicyMigrationBindingMismatch');
   if(!['resolvedIdentity','defaultIdentityCandidate'].includes(e.sourceReferenceStatus)||e.qualifier||e.context?.choiceCandidate||!era(d.source.rulesEra)||d.target.rulesEra!==r.spellEra)continue;
   const sourceRows=byOwnerSpell.get(JSON.stringify([r.ownerId,e.sourceId]))??[];
   const targetReverse=revByFingerprint.get(r.reverseFingerprint);
   const candidates=sourceRows.flatMap(s=>{
    const sr=revByFingerprint.get(s.reverseFingerprint);
    // A changed reverse descriptor may carry different named restrictions.
    if(!sr||!targetReverse||sr.witnessFingerprint!==targetReverse.witnessFingerprint||s.ownerKind!==r.ownerKind||s.classId!==r.classId||s.ownerEra!==r.ownerEra||s.spellEra!==d.source.rulesEra)return [];
    return s.witnesses.filter(w=>w.status===e.sourceReferenceStatus&&(explicit(w)||defaultWitness(s,w))&&w.path===e.path&&w.rawFingerprint===e.rawFingerprint&&digest(w.context)===digest(e.context));
   });
   if(candidates.length===1)add(r,candidates[0],e.sourceReferenceStatus==='defaultIdentityCandidate'?'declaredDefaultRedirect':'declaredRedirect',fp,[r.ownerEra,d.source.rulesEra,r.spellEra]);
  }
 }
 records.sort((a,b)=>cmp(a.id,b.id));
 const summary={eligible:records.length,directMixedEra:records.filter(r=>r.kind==='directMixedEra').length,declaredRedirect:records.filter(r=>r.kind==='declaredRedirect').length,staticDefault:records.filter(r=>r.kind==='staticDefault').length,declaredDefaultRedirect:records.filter(r=>r.kind==='declaredDefaultRedirect').length};
 const worksheet=seal({schemaVersion:'dnd-upstream-alternative-spell-policy.v1',typedFingerprint:tf,rawFingerprint:rf,summary,records,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 const expected=new Map(records.map(r=>[r.id,JSON.parse(JSON.stringify(r))]));
 const decisionsTemplate={schemaVersion:'dnd-upstream-alternative-spell-policy-decisions.v1',worksheetFingerprint:worksheet.fingerprint,decisions:records.map(r=>({id:r.id,recordFingerprint:r.fingerprint,disposition:null,contextEra:null,reviewer:'',reason:'',ruleReference:''}))};
 function apply(doc){
  assert(doc?.schemaVersion===decisionsTemplate.schemaVersion&&doc.worksheetFingerprint===worksheet.fingerprint&&Array.isArray(doc.decisions),'functionalAlternativePolicyDecisionBindingMismatch');
  const seen=new Set(),selected=new Map(),allowedGroups=new Set();
  for(const d of doc.decisions){
   const r=expected.get(d?.id);
   assert(r&&!seen.has(d.id)&&d.recordFingerprint===r.fingerprint,'functionalAlternativePolicyDecisionBindingMismatch');seen.add(d.id);
   assert(d.disposition===null?d.contextEra===null:r.allowedDispositions.includes(d.disposition)&&text(d.reviewer)&&text(d.reason)&&text(d.ruleReference)&&(d.disposition==='allowBoundedContext'?d.contextEra===r.contextEra:d.contextEra===null),'functionalAlternativePolicyDispositionInvalid');
   if(d.disposition==='allowBoundedContext'){assert(!allowedGroups.has(r.decisionGroup),'functionalAlternativePolicyConflictingSelection');allowedGroups.add(r.decisionGroup);}
   selected.set(d.id,d.disposition===null?null:{disposition:d.disposition,contextEra:d.contextEra,reviewer:d.reviewer,reason:d.reason,ruleReference:d.ruleReference});
  }
  const counts={eligible:expected.size,allowed:0,declined:0,pending:0};
  const results=[...expected.values()].map(r=>{
   const decision=selected.get(r.id)??null;
   counts[decision?.disposition==='allowBoundedContext'?'allowed':decision?.disposition==='declineCompatibility'?'declined':'pending']++;
   return {id:r.id,recordFingerprint:r.fingerprint,decision,grantAuthorized:false,runtimeEligible:false};
  });
  return seal({schemaVersion:'dnd-upstream-alternative-spell-policy-disposition.v1',worksheetFingerprint:worksheet.fingerprint,summary:counts,records:results,grantAuthorized:false,runtimeEligible:false,executable:false,semanticClosure:'notEstablished'});
 }
 return {prepared:{worksheet,decisionsTemplate},apply};
}
module.exports={createAlternativeSpellPolicySession};
