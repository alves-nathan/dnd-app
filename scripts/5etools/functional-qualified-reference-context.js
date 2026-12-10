'use strict';
// Constructed only within input-bound raw dependency readback. A reference
// identity witness is not a grant, effective rule, or runtime dependency.
const {digest}=require('./integrated-review');
const {extractReferences}=require('./reference-index');
const assert=(ok,c='functionalQualifiedReferenceBindingMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const text=v=>typeof v==='string'&&v.trim().length>0;
const era=v=>['2014','2024'].includes(v);
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
const diagnostics=new Set(['homebrewItemReferencePending','homebrewSpellReferencePending','homebrewClassReferencePending','homebrewOriginReferencePending','homebrewCreatureReferencePending','homebrewCreatureLegendaryGroupPending','homebrewFeatureReferencePending','homebrewDependencyEndpointsReviewPending','homebrewDependencyMaterializationPending']);
function pointer(value,path){
 return typeof path==='string'&&path.startsWith('/')?path.slice(1).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~')).reduce((v,k)=>v&&Object.hasOwn(v,k)?v[k]:undefined,value):undefined;
}
function classifyReference(owner,e,target,group){
 if(!['resolvedIdentity','resolvedReferenceIdentity'].includes(e.status))return {status:'identityPending',reason:e.status};
 if(!target)return {status:'endpointPending',reason:'missingBoundEndpoint'};
 if(e.defaulted||e.qualifier||e.context?.choiceCandidate)return {status:'declarationPending',reason:'defaultQualifierOrChoice'};
 if(target.type==='reference')return {status:'editionPending',reason:'referenceEraNotEstablished'};
 if(!era(owner.rulesEra)||!era(target.rulesEra)||owner.rulesEra!==target.rulesEra||e.crossEra)return {status:'editionPending',reason:'differentOrUnknownEra'};
 if(owner.derived||target.derived)return {status:'declarationPending',reason:'derivedEndpointOrOwner'};
 if(e.basis!=='explicitUid'&&e.basis!=='explicitSource')return {status:'declarationPending',reason:'nonLiteralBasis'};
 if(target.origin==='main'){
  if(e.namespaceBasis!=='explicitMainOnlySource')return {status:'namespacePending',reason:'mainNamespaceNotProven'};
  return {status:'identityLookupReady',reason:'explicitMainOnlySource'};
 }
 if(target.origin!=='homebrew')return {status:'namespacePending',reason:'unknownOrigin'};
 if(target.path===owner.path)return {status:'identityLookupReady',reason:'sameFileSameEra'};
 // A complete scope witness can contain both direct outputs and unresolved
 // siblings. Only the selected physical endpoint is being identified here;
 // this must never establish closure of the declaration or its file.
 const pending={status:'namespacePending',reason:'crossFileDependencyNotProven'};
 if(group?.path!==owner.path||group.era!==owner.rulesEra||!group.consumerIds?.includes(owner.id))return pending;
 const witnesses=[];
 for(const d of group.edges){
  if(d.field!=='dependencies'||d.origin!=='homebrew'||d.targetPath!==target.path||d.kind!==target.kind||
     !['directEndpointsReviewPending','referenceEndpointsReviewPending','outputOrEditionPending'].includes(d.status)||
     !Number.isSafeInteger(d.expectedOccurrences)||d.expectedOccurrences<=0||d.expectedOccurrences!==d.matchedOccurrences||
     !Array.isArray(d.witnesses)||d.witnesses.length!==d.expectedOccurrences)continue;
  // A unique physical coordinate is required, even if a second witness
  // has conflicting status or fingerprint.
  const matches=d.witnesses.filter(w=>w.coordinate===target.coordinate);
  if(matches.length!==1)continue;
  const w=matches[0];
  if(w.itemId===target.id&&w.status==='directOutput'&&w.inputFingerprint===target.inputFingerprint)witnesses.push(d);
 }
 if(witnesses.length!==1)return pending;
 const d=witnesses[0];
 return {status:'identityLookupReady',reason:d.status==='directEndpointsReviewPending'?'declaredCrossFileDependency':'declaredCrossFileEndpointInPendingGroup',fileWitnessFingerprint:digest(d)};
}
function buildQualifiedReferenceContext(plan,manifest,items,referenceEndpoints,index,edges,fileDependencies){
 const target=manifest.ledger.filter(l=>l.status==='partialReview'&&l.diagnostics.some(d=>diagnostics.has(d)));
 const targetIds=new Set(target.flatMap(l=>l.outputs.map(o=>o.id)));
 const outputById=new Map(),referenceById=new Map(),byId=new Map(items.map(i=>[i.id,i])),rows=new Map(plan.rows.map(r=>[coord(r),r]));
 assert(byId.size===items.length);
 for(const l of manifest.ledger){
  for(const o of l.outputs)outputById.set(o.id,{l,o});
  if(l.referenceOutput)referenceById.set(l.referenceOutput.id,{l,o:l.referenceOutput});
 }
 const refs=new Map(referenceEndpoints.map(r=>[r.id,r])),fileGroups=new Map(fileDependencies.groups.map(g=>[JSON.stringify([g.path,g.era]),g]));
 // Each group is a freshly built, input-bound readback record. During this
 // synchronous construction it is never modified. Hash its complete body
 // once, even when many canonical owners share that file and edition.
 const fileEvidenceCache=new Map();
 function fileEvidenceFor(group){
  if(!group)return null;
  if(!fileEvidenceCache.has(group))fileEvidenceCache.set(group,{fingerprint:digest(group),statuses:[...new Set(group.edges.map(e=>e.status))].sort(cmp)});
  const evidence=fileEvidenceCache.get(group);
  // Preserve detached output objects/arrays for every owner.
  return {fingerprint:evidence.fingerprint,statuses:[...evidence.statuses]};
 }
 const grouped=new Map();
 for(const e of edges)if(targetIds.has(e.fromId)){const list=grouped.get(e.fromId)||[];list.push(e);grouped.set(e.fromId,list);}
 const endpoints=new Map();
 function endpoint(id){
  if(endpoints.has(id))return endpoints.get(id);
  const i=byId.get(id),bound=i?outputById.get(id):referenceById.get(id),r=bound&&rows.get(bound.l.coordinate),ref=refs.get(id);
  if(!r||r.disposition!=='included'||bound.l.inputFingerprint!==r.valueFingerprint)return null;
  let result;
  if(i){
   const p=i.provenance,origin=p.origin==='5etools'?'main':p.origin==='homebrew'?'homebrew':null;
   assert(origin===r.origin&&p.path===r.path&&p.index===r.index&&p.blob===r.blob&&p.commit===plan.commits[origin]);
   result={id,type:'canonical',origin,path:r.path,kind:r.kind,coordinate:bound.l.coordinate,inputFingerprint:r.valueFingerprint,outputFingerprint:bound.o.fingerprint,rulesEra:i.source.rulesEra,derived:!!(i.metadata?.variantTemplateKey||i.metadata?.versionOrigin||i.metadata?.homebrewCopyReview||i.metadata?.homebrewOriginParent||p.lineage?.length)};
  }else if(ref){
   assert(coord(ref)===bound.l.coordinate&&ref.blob===r.blob&&ref.usage===bound.o.usage);
   result={id,type:'reference',origin:r.origin,path:r.path,kind:r.kind,coordinate:bound.l.coordinate,inputFingerprint:r.valueFingerprint,outputFingerprint:bound.o.fingerprint,rulesEra:'unknown',usage:ref.usage,derived:false};
  }else return null;
  endpoints.set(id,result);return result;
 }
 const owners=[],lookups=new Map(),summary={physicalRows:target.length,obligations:0,outputRecords:0,edges:0,byDiagnostic:{},byFamily:{},byStatus:{},byReason:{},ownersWithoutEdges:0,fileDependencyOwners:0,semanticClosureEstablished:0,runtimeEligible:false};
 // These prerequisite leaves are extracted from the normalized tree's raw
 // array with an explicit name|source UID, never from a boolean/choice node.
 // Identity lookup is independent of prerequisite satisfaction.
 const simpleStructured=new Set(['magicBaseItem','itemAttachedSpell','ammunition','spellConditionInflict','spellConditionImmunity','creatureConditionImmunity','speciesConditionImmunity','startingEquipment','prerequisite:feat','prerequisite:optionalfeature','prerequisite:spell','prerequisite:item','prerequisite:race','prerequisite:background']);
 for(const l of target){
  const r=rows.get(l.coordinate);assert(r?.origin==='homebrew'&&r.disposition==='included'&&r.valueFingerprint===l.inputFingerprint&&l.outputs.length);
  const work=l.diagnostics.filter(d=>diagnostics.has(d));work.forEach(d=>{bump(summary.byDiagnostic,d);summary.obligations++;});
  for(const o of l.outputs){
   const i=byId.get(o.id),owner=endpoint(o.id);
   assert(i&&owner?.origin==='homebrew'&&owner.coordinate===l.coordinate&&owner.outputFingerprint===o.fingerprint);
   const group=fileGroups.get(JSON.stringify([r.path,i.source.rulesEra]));
   if(group)summary.fileDependencyOwners++;
   const candidates=[...(grouped.get(i.id)||[]),...extractReferences(i,index).map(e=>({...e,family:'structuredReference'}))];
   const observed=[],seen=new Set();
   for(const e of candidates){
    const ef=digest(e);if(seen.has(ef))continue;seen.add(ef);
    const to=e.targetId?endpoint(e.targetId):null;
    const path=e.family==='structuredReference'&&e.path.startsWith('/mechanics/')?'/payload'+e.path:e.path;
    const v=pointer(i,path);
    // A structured class descriptor is literal only for the exact two-field
    // shape. For classLevel the path denotes the node, not its class member.
    // A feat-map key is itself the UID; its value must be literal true.
    const descriptor=e.raw&&typeof e.raw==='object'&&!Array.isArray(e.raw)&&Object.keys(e.raw).length===2&&Object.hasOwn(e.raw,'name')&&Object.hasOwn(e.raw,'source')&&text(e.raw.name)&&text(e.raw.source);
    const structuredLiteral=e.family==='structuredReference'&&(
     (simpleStructured.has(e.relation)&&typeof e.raw==='string'&&e.raw===v&&e.raw.includes('|'))||
     (descriptor&&((e.relation==='spellClassAccess'&&v===e.raw)||(e.relation==='prerequisiteClassLevel'&&v?.op==='classLevel'&&v.class===e.raw)))||
     (e.relation==='originFeatGrant'&&typeof e.raw==='string'&&e.raw.includes('|')&&v===true&&path.slice(path.lastIndexOf('/')+1).replace(/~1/g,'/').replace(/~0/g,'~')===e.raw)
    );
    const literal=e.family==='inline'?typeof v==='string'&&Number.isSafeInteger(e.start)&&Number.isSafeInteger(e.end)&&v.slice(e.start,e.end)===e.raw:e.family==='structuredSpell'?typeof e.raw==='string'&&e.raw===v:structuredLiteral;
    const classification=classifyReference(owner,e,to,group);
    if(classification.status==='identityLookupReady'&&!literal){classification.status='declarationPending';classification.reason='literalOutputWitnessUnavailable';delete classification.fileWitnessFingerprint;}
    const record=seal({ownerId:i.id,ownerOutputFingerprint:o.fingerprint,edgeFingerprint:ef,family:e.family,path,...(e.family==='inline'&&Number.isSafeInteger(e.start)&&Number.isSafeInteger(e.end)?{start:e.start,end:e.end}:{}),...(e.raw!==undefined?{rawFingerprint:digest(e.raw)}:{}),sourceStatus:e.status,...(to?{endpoint:clone(to)}:{}),...classification,semanticClosure:'notEstablished',runtimeEligible:false});
    observed.push(record);lookups.set(record.fingerprint,{record,owner});summary.edges++;bump(summary.byFamily,e.family);bump(summary.byStatus,record.status);bump(summary.byReason,record.reason);
   }
   if(!observed.length)summary.ownersWithoutEdges++;
   const fileEvidence=fileEvidenceFor(group);
   owners.push({ownerId:i.id,coordinate:l.coordinate,inputFingerprint:r.valueFingerprint,outputFingerprint:o.fingerprint,rulesEra:i.source.rulesEra,work,fileEvidence,edges:observed});summary.outputRecords++;
  }
 }
 assert(summary.outputRecords===targetIds.size&&Object.values(summary.byStatus).reduce((n,v)=>n+v,0)===summary.edges&&lookups.size===summary.edges);
 const prepared=seal({schemaVersion:'dnd-upstream-qualified-reference-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,fileDependencies:fileDependencies.fingerprint},summary,owners:owners.sort((a,b)=>cmp(a.ownerId,b.ownerId)),semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-qualified-reference-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.edgeFingerprint)&&era(q.rulesEra),'functionalQualifiedReferenceRequestInvalid');
  const match=lookups.get(q.edgeFingerprint),record=match?.record,review=q.review;
  if(review!==undefined)assert(record&&review.edgeFingerprint===record.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='literalReferenceIdentityOnly'&&review.ownerOutputFingerprint===record.ownerOutputFingerprint&&review.endpointOutputFingerprint===(record.endpoint?.outputFingerprint??null)&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalQualifiedReferenceReviewMismatch');
  let status='contextPending',reason='referenceUnavailable',result;
  if(record){
   if(record.status!=='identityLookupReady')reason=record.status;
   else if(match.owner.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedIdentityMatched';result={endpoint:clone(record.endpoint),namespaceBasis:record.reason};}
  }
  return seal({schemaVersion:'dnd-upstream-qualified-reference-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),dependencyClosureAuthorized:false,grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared,evaluate};
}
module.exports={buildQualifiedReferenceContext,classifyReference,pointer};
