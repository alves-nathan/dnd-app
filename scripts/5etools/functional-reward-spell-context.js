'use strict';
// Internal raw-readback consumer. Endpoints are independently verified by
// the enclosing buildDependencyReadback before this function is called.
// No grant, choice, resource, slot, casting or runtime authorization.
const {digest}=require('./integrated-review');
const {spellLists,resolveUid}=require('./tag-uid-preview');
const assert=(ok,c)=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
// Only literal, bounded numeric use declarations. A count without an "e"
// is not automatically a shared pool: the caller must review its scope.
function usageDescriptor(context){
 if(context.additionType!=='innate'||context.levelKey!=='_'||context.choiceCandidate)return {status:'usagePending'};
 const mode=context.rechargeType;
 if(['will','ritual'].includes(mode))return {status:'literalMode',mode,resourceSemantics:'notEstablished'};
 if(!['daily','rest','limited'].includes(mode)||typeof context.rechargeKey!=='string')return {status:'usagePending'};
 const key=context.rechargeKey,m=/^([1-9]\d{0,2})(e?)$/.exec(key);
 if(!m)return {status:'usagePending',mode,key};
 return {status:'literalCount',mode,key,count:Number(m[1]),eachMarker:m[2]==='e',poolSemantics:'notEstablished',resetSemantics:'notEstablished'};
}
function buildRewardSpellContext(plan,manifest,typed,alternative,items,index,referenceEndpoints,referencePacks,redirectEvidence){
 const roots=new Map(plan.rows.filter(r=>r.kind==='reward').map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.filter(l=>roots.has(l.coordinate)).map(l=>[l.coordinate,l]));
 const endpoints=new Map(referenceEndpoints.filter(r=>r.kind==='reward').map(r=>[r.id,r])),byItem=new Map(items.filter(i=>i.kind==='spell').map(i=>[i.id,i])),owners=new Map(),declarations=new Map();
 const redirectBySource=new Map(),redirectDuplicates=new Set(),spellHashes=new Map();
 for(const record of redirectEvidence?.records??[]){
  if(record.status!=='qualifiedRedirectVerified')continue;
  const id=record.source?.itemId,target=byItem.get(record.target?.itemId);
  if(!id||!target||target.kind!=='spell'||target.provenance?.origin!=='5etools'||digest(target)!==record.target.itemFingerprint)continue;
  if(redirectBySource.has(id)){redirectDuplicates.add(id);continue;}
  redirectBySource.set(id,{redirectFingerprint:digest(record),sourceId:id,targetId:target.id,targetFingerprint:record.target.itemFingerprint,sourceFingerprint:record.source.itemFingerprint,effectiveRedirect:'notEstablished'});
 }
 const summary={numericQualifierCandidates:0,numericQualifierPending:0,numericUsageDeclarations:0,literalModeDeclarations:0,usagePendingDeclarations:0,redirectCandidates:0,reverseMigrationCorroborated:0,rewards:0,mainRewards:0,unsupportedRewards:0,rewardsWithSpells:0,declarations:0,explicitDirect:0,defaultCandidates:0,selectorCandidates:0,pendingDeclarations:0,reverseRecords:0,reverseDirectCorroborated:0,reverseCandidateOnly:0,reversePending:0,semanticClosureEstablished:0,runtimeEligible:false};
 for(const pack of referencePacks)for(const ref of pack.records){
  if(ref.kind!=='reward'||ref.usage!=='mechanicalReferencePending')continue;
  const k=coord(ref.provenance),r=roots.get(k),l=ledger.get(k),o=l?.referenceOutput;
  // Fallback references are preserved by the enclosing readback, not owners.
  if(l?.status!=='mechanicalReferencePending')continue;
  assert(r&&r.disposition==='included'&&o?.id===ref.id&&o.packId===pack.id&&o.fingerprint===digest(ref)&&r.valueFingerprint===digest(ref.content)&&!owners.has(ref.id),'functionalRewardSpellOwnerMismatch');
  const ep=endpoints.get(ref.id),supported=r.origin==='main'&&r.path==='data/rewards.json'&&ep&&coord(ep)===k;
  const v=ref.content,raw=v?.additionalSpells;
  const owner={referenceId:ref.id,coordinate:k,inputFingerprint:r.valueFingerprint,status:!supported?'unsupportedOwner':raw===undefined?'noStructuredSpells':'declarationsObserved',declarations:[]};
  summary.rewards++;if(r.origin==='main')summary.mainRewards++;if(!supported)summary.unsupportedRewards++;
  if(supported&&raw!==undefined){
   summary.rewardsWithSpells++;
   // Existing parser is reused without pretending that the reward is a
   // canonical item; this adapter is never returned or inserted into a pack.
   const adapter={id:ref.id,provenance:{origin:'5etools'},source:{rulesEra:'unknown'},payload:{mechanics:{upstreamFeature:{additionalSpells:raw}}}};
   for(const edge of spellLists(adapter,index)){
    const context=edge.context||{};
    // A numeric suffix is separate evidence, not an inferred cast level.
    // Keep original declaration status pending even if the stripped UID has
    // a unique endpoint; require its own local review for read-only lookup.
    const numeric=edge.status==='specialQualifierPending'&&typeof edge.raw==='string'&&!context.choiceCandidate?/^([^#]+)#([1-9])$/.exec(edge.raw):null;
    const resolved=numeric?resolveUid(adapter,index,'spell',numeric[1].split('|'),{spellQualifier:true}):edge;
    const target=byItem.get(resolved.targetId);
    const literal=typeof edge.raw==='string'&&target?.kind==='spell'&&target.provenance?.origin==='5etools';
    const status=numeric?'pendingDeclarations':literal&&edge.status==='resolvedIdentity'&&!context.choiceCandidate?'explicitDirect':literal&&edge.status==='defaultIdentityCandidate'?'defaultCandidates':literal&&context.choiceCandidate&&edge.status==='resolvedIdentity'?'selectorCandidates':'pendingDeclarations';
    const numericQualifier=numeric?{literal:numeric[2],value:Number(numeric[2]),identityStatus:resolved.status,interpretation:'notEstablished',...(literal&&['resolvedIdentity','defaultIdentityCandidate'].includes(resolved.status)?{sourceBasis:resolved.status==='resolvedIdentity'?'explicitUid':'staticDefaultCandidate'}:{})}:null;
    if(numericQualifier)summary[numericQualifier.sourceBasis?'numericQualifierCandidates':'numericQualifierPending']++;
    const path=edge.path.replace('/payload/mechanics/upstreamFeature','');
    const usage=usageDescriptor(context);
    summary[usage.status==='literalCount'?'numericUsageDeclarations':usage.status==='literalMode'?'literalModeDeclarations':'usagePendingDeclarations']++;
    let targetFingerprint;
    if(literal&&['resolvedIdentity','defaultIdentityCandidate'].includes(resolved.status)){
     if(!spellHashes.has(target.id))spellHashes.set(target.id,digest(target));
     targetFingerprint=spellHashes.get(target.id);
    }
    const candidate=targetFingerprint&&!context.choiceCandidate&&!redirectDuplicates.has(target.id)?redirectBySource.get(target.id):null;
    const redirect=candidate?.sourceFingerprint===targetFingerprint?candidate:null;
    if(redirect)summary.redirectCandidates++;
    const d=seal({usage,...(numericQualifier?{numericQualifier}:{}),...(redirect?{redirect}:{}),ownerId:ref.id,ownerInputFingerprint:r.valueFingerprint,path,rawFingerprint:digest(edge.raw),context:clone(context),identityStatus:edge.status,status,...(literal&&['resolvedIdentity','defaultIdentityCandidate'].includes(resolved.status)?{spellId:target.id,spellFingerprint:targetFingerprint,spellEra:target.source?.rulesEra??'unknown'}:{}),...(Array.isArray(raw)&&Number.isInteger(context.block)&&raw[context.block]!==undefined?{blockFingerprint:digest(raw[context.block])}:{}),grantAuthorized:false,runtimeEligible:false});
    const id=JSON.stringify([ref.id,path]);assert(!declarations.has(id),'functionalRewardSpellDuplicateDeclaration');declarations.set(id,d);owner.declarations.push(d);
    summary.declarations++;summary[status]++;
   }
  }
  owner.declarations.sort((a,b)=>cmp(a.path,b.path));owners.set(ref.id,seal(owner));
 }
 for(const [k,r] of roots)if(ledger.get(k)?.status==='mechanicalReferencePending')assert(owners.has(ledger.get(k).referenceOutput?.id),'functionalRewardSpellCoverageMismatch');
 const reverseEvidence=new Map(alternative.records.map(r=>[r.reverseFingerprint,r])),reverse=[];
 for(const r of typed.mainAlternativeSpellLinks.records.filter(r=>r.kind==='reward')){
  const rf=digest(r),ev=reverseEvidence.get(rf),owner=owners.get(ev?.evidence?.referenceId);
  const matches=owner?.declarations.filter(d=>d.spellId===r.spellId)||[];
  const direct=matches.filter(d=>d.status==='explicitDirect');
  const migrations=owner?.declarations.filter(d=>d.redirect?.targetId===r.spellId)||[];
  const status=direct.length?'reverseDirectCorroborated':matches.length?'reverseCandidateOnly':migrations.length?'reverseMigrationCorroborated':'reversePending';
  reverse.push({spellId:r.spellId,reverseFingerprint:rf,ownerId:owner?.referenceId??null,status,declarationFingerprints:matches.map(d=>d.fingerprint).sort(cmp),migrationFingerprints:migrations.map(d=>d.fingerprint).sort(cmp),grantAuthorized:false,runtimeEligible:false});
  summary.reverseRecords++;summary[status]++;
 }
 assert(summary.declarations===summary.explicitDirect+summary.defaultCandidates+summary.selectorCandidates+summary.pendingDeclarations&&summary.reverseRecords===summary.reverseDirectCorroborated+summary.reverseCandidateOnly+summary.reverseMigrationCorroborated+summary.reversePending&&summary.declarations===summary.numericUsageDeclarations+summary.literalModeDeclarations+summary.usagePendingDeclarations,'functionalRewardSpellCoverageMismatch');
 const prepared=seal({schemaVersion:'dnd-upstream-reward-spell-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,typed:typed.fingerprint},summary,owners:[...owners.values()].sort((a,b)=>cmp(a.coordinate,b.coordinate)),reverse:reverse.sort((a,b)=>cmp(a.reverseFingerprint,b.reverseFingerprint)),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-reward-spell-request.v1'&&q.contextFingerprint===prepared.fingerprint&&typeof q.ownerId==='string'&&typeof q.path==='string'&&['2014','2024'].includes(q.rulesEra),'functionalRewardSpellRequestInvalid');
  const d=declarations.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(d&&review.declarationFingerprint===d.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='explicitDeclarationLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalRewardSpellReviewMismatch');
  let status='contextPending',reason='declarationUnavailable',result;
  if(d){
   if(d.status!=='explicitDirect')reason='identityOrSelectionPending';
   else if(!review)reason='reviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='reviewDeclined';}
   else{status='contextSatisfied';reason='reviewedDeclarationMatched';result=clone(d);}
  }
  return seal({schemaVersion:'dnd-upstream-reward-spell-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,castAuthorized:false,resourceWriteAuthorized:false,runtimeEligible:false,executable:false});
 }
 // Read-only arithmetic on caller-supplied hypothetical use state. The
 // declaration and edition/usage review are independent of actual ownership.
 function evaluateUsage(q){
  assert(q?.schemaVersion==='dnd-upstream-reward-usage-request.v1'&&q.contextFingerprint===prepared.fingerprint&&typeof q.ownerId==='string'&&typeof q.path==='string'&&['2014','2024'].includes(q.rulesEra)&&Number.isSafeInteger(q.used)&&q.used>=0&&Number.isSafeInteger(q.requested)&&q.requested>=1,'functionalRewardUsageRequestInvalid');
  const d=declarations.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(d&&d.usage.status==='literalCount'&&review.declarationFingerprint===d.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='hypotheticalNumericUsageOnly'&&review.mode===d.usage.mode&&review.key===d.usage.key&&review.count===d.usage.count&&review.poolBasis===(d.usage.eachMarker?'perDeclaredSpell':'declaredGroup')&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalRewardUsageReviewMismatch');
  let status='contextPending',reason='declarationUnavailable',result;
  if(d){
   if(d.usage.status!=='literalCount'||d.status!=='explicitDirect')reason='usageOrIdentityPending';
   else if(!review)reason='usageReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='usageReviewDeclined';}
   else{
    const remaining=Math.max(0,d.usage.count-q.used);
    status=q.requested<=remaining?'contextSatisfied':'contextNotSatisfied';
    reason=status==='contextSatisfied'?'hypotheticalCapacityAvailable':'hypotheticalCapacityExceeded';
    result={limit:d.usage.count,used:q.used,remaining,requested:q.requested,poolBasis:review.poolBasis,resetSemantics:'notEstablished'};
   }
  }
  return seal({schemaVersion:'dnd-upstream-reward-usage-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,castAuthorized:false,resourceWriteAuthorized:false,runtimeEligible:false,executable:false});
 }
 function evaluateQualifier(q){
  assert(q?.schemaVersion==='dnd-upstream-reward-qualifier-request.v1'&&q.contextFingerprint===prepared.fingerprint&&typeof q.ownerId==='string'&&typeof q.path==='string'&&['2014','2024'].includes(q.rulesEra),'functionalRewardQualifierRequestInvalid');
  const d=declarations.get(JSON.stringify([q.ownerId,q.path])),n=d?.numericQualifier,review=q.review;
  if(review!==undefined)assert(n?.sourceBasis&&review.declarationFingerprint===d.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='literalNumericQualifierLookupOnly'&&review.literal===n.literal&&review.spellId===d.spellId&&review.sourceBasis===n.sourceBasis&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalRewardQualifierReviewMismatch');
  let status='contextPending',reason='qualifierEndpointPending',result;
  if(n?.sourceBasis){
   if(!review)reason='qualifierReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='qualifierReviewDeclined';}
   else{status='contextSatisfied';reason='reviewedLiteralQualifierMatched';result={literal:n.literal,value:n.value,spellId:d.spellId,spellFingerprint:d.spellFingerprint,sourceBasis:n.sourceBasis,interpretation:'notEstablished',effectiveRedirect:'notEstablished'};}
  }
  return seal({schemaVersion:'dnd-upstream-reward-qualifier-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),grantAuthorized:false,castAuthorized:false,resourceWriteAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:clone(prepared),evaluate,evaluateUsage,evaluateQualifier};
}
module.exports={buildRewardSpellContext};
