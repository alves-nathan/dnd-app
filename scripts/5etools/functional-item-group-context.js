'use strict';
// Private lookup only; no selection, recursion, aliases, grant or writes.
const {digest}=require('./integrated-review');
const assert=(ok,c)=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
const text=v=>typeof v==='string'&&v.trim().length>0&&!/[|{}#\r\n]/.test(v);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const pinned='2512db75eb48ef06f6190b086a82430887906dca';
const kinds=new Set(['item','baseitem','itemGroup']);
const allowed=(r)=>r.origin==='main'&&r.rootArray===true&&(r.path==='data/items.json'&&['item','itemGroup'].includes(r.kind)||r.path==='data/items-base.json'&&r.kind==='baseitem');
function createItemGroupSession(plan,manifest,packs,referencePacks,main,variantIndex){
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(digest(pb)===pf&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits)&&manifest.runtimeEligible===false&&manifest.complete===false&&main?.commit===plan.commits.main,'functionalItemGroupBindingMismatch');
 const rows=new Map(plan.rows.filter(r=>kinds.has(r.kind)).map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.filter(l=>rows.has(l.coordinate)).map(l=>[l.coordinate,l]));
 assert(ledger.size===rows.size,'functionalItemGroupLedgerMismatch');
 const raw=new Map(),names=new Map(),json=new Map(),outputs=new Map(),refs=new Map(),groups=new Map(),fallbacks=new Set();
 const route=require('./functional-homebrew-physical-route');
 const push=(map,k,v)=>{const list=map.get(k)||[];list.push(v);map.set(k,list);};
 for(const [k,r] of rows){
  const l=ledger.get(k);
  assert(l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalItemGroupLedgerMismatch');
  if(!allowed(r))continue;
  assert(main.files.get(r.path)===r.blob,'functionalItemGroupSnapshotMismatch');
  if(!json.has(r.path))json.set(r.path,main.readJson(r.path));
  const v=json.get(r.path)?.[r.kind]?.[r.index];
  assert(v!==undefined&&digest(v)===r.valueFingerprint,'functionalItemGroupSnapshotMismatch');
  if(!text(v?.name)||!text(v?.source)||r.sourceId!==JSON.stringify(['main',v.source]))continue;
  raw.set(k,v);push(names,JSON.stringify([norm(v.name),norm(v.source)]),k);
 }
 for(const pack of packs)for(const i of pack.items){
  const p=i.provenance;if(p?.origin!=='5etools'||i.metadata?.variantTemplateKey||i.metadata?.versionOrigin)continue;
  let kind;try{kind=JSON.parse(p.entityKey)[0];}catch{continue;}
  if(!['item','baseitem'].includes(kind))continue;
  const k=coord({origin:'main',path:p.path,kind,index:p.index}),r=rows.get(k),v=raw.get(k);
  if(!r||!v)continue;
  const o=ledger.get(k).outputs.find(o=>o.id===i.id);
  assert(r.disposition==='included'&&o&&o.packId===pack.id&&o.fingerprint===digest(i)&&p.commit===main.commit&&p.blob===r.blob&&p.entityKey===JSON.stringify([kind,norm(v.name),norm(v.source)]),'functionalItemGroupItemMismatch');
  push(outputs,k,{type:'canonical',id:i.id,kind:i.kind,fingerprint:o.fingerprint});
 }
 for(const pack of referencePacks)for(const ref of pack.records){
  if(!kinds.has(ref.kind)||ref.usage!=='mechanicalReferencePending')continue;
  const k=coord(ref.provenance),r=rows.get(k),l=ledger.get(k),o=l?.referenceOutput;
  const p=ref.provenance;
  assert(r&&r.kind===ref.kind&&r.disposition==='included'&&l&&!l.outputs.length&&o?.id===ref.id&&o.packId===pack.id&&o.usage===ref.usage&&o.fingerprint===digest(ref)&&p.commit===plan.commits[r.origin]&&p.blob===r.blob&&p.inputFingerprint===r.valueFingerprint&&digest(ref.content)===r.valueFingerprint&&ref.sourceId===r.sourceId&&ref.activation==='review-required'&&ref.mechanicallyExecutable===false&&!refs.has(k)&&!fallbacks.has(k),'functionalItemGroupReferenceMismatch');
  // A preserved Homebrew fallback has mechanical reference usage but is
  // deliberately still homebrewPending in the ledger. Validate its exact
  // authorized route; never index it as a selectable member endpoint.
  const canonical=p.canonicalConversionFallback===true,physical=p.physicalConversionFallback===true,isolated=p.isolatedIdentityReview===true;
  if(l.status==='homebrewPending'){
   const canonicalValid=canonical&&!physical&&!isolated&&manifest.canonicalFallback==='inputBound'&&route.isReviewedCanonicalRoot(r);
   const physicalValid=physical&&!canonical&&manifest.physicalFallback==='inputBound'&&(isolated?route.isIsolatedPhysicalRoot(r):route.isRecoveredCanonicalRoot(r));
   assert((canonicalValid||physicalValid)&&digest(p.homebrewReview)===digest(r.homebrewReview),'functionalItemGroupFallbackMismatch');
   fallbacks.add(k);continue;
  }
  assert(l.status==='mechanicalReferencePending'&&!canonical&&!physical&&!isolated,'functionalItemGroupReferenceMismatch');
  refs.set(k,{type:'reference',id:ref.id,kind:ref.kind,fingerprint:o.fingerprint});
 }
 for(const [k,l] of ledger)if(l.referenceOutput?.usage==='mechanicalReferencePending')assert(refs.has(k)||fallbacks.has(k),'functionalItemGroupCoverageMismatch');
 const variantNames=new Map();
 if(variantIndex){
  const {fingerprint,...body}=variantIndex;
  assert(variantIndex.bindings?.inputPlan===pf&&variantIndex.bindings?.manifest===mf&&variantIndex.reviewOnly===true&&digest(body)===fingerprint,'functionalItemGroupVariantIndexMismatch');
  const variants=new Map(plan.rows.filter(r=>r.origin==='main'&&r.kind==='magicvariant').map(r=>[coord(r),r]));
  const variantLedgers=new Map(manifest.ledger.filter(l=>variants.has(l.coordinate)).map(l=>[l.coordinate,l])),ids=new Set();
  for(const v of variantIndex.records){
   const t=variants.get(v.template),b=rows.get(v.base),l=variantLedgers.get(v.template),o=l?.outputs.find(x=>x.id===v.id);
   assert(t&&b&&t.disposition==='included'&&b.disposition==='included'&&b.kind==='baseitem'&&t.path==='data/magicvariants.json'&&b.path==='data/items-base.json'&&t.valueFingerprint===v.templateFingerprint&&b.valueFingerprint===v.baseFingerprint&&l.inputFingerprint===v.templateFingerprint&&l.status===v.ledgerStatus&&o&&o.packId===v.packId&&o.fingerprint===v.outputFingerprint&&!ids.has(v.id),'functionalItemGroupVariantIndexMismatch');
   ids.add(v.id);if(text(v.name)&&text(v.source))push(variantNames,JSON.stringify([norm(v.name),norm(v.source)]),v);
  }
 }
 const summary={variantCandidates:0,ambiguousVariantCandidates:0,preservedFallbacks: fallbacks.size,groups:0,readyGroups:0,pendingGroups:0,unsupportedGroups:0,declarations:0,boundDeclarations:0,pendingDeclarations:0,defaultDeclarations:0,canonicalEndpoints:0,referenceEndpoints:0,byStatus:{},semanticClosureEstablished:0,runtimeEligible:false};
 for(const [k,r] of rows){
  if(r.kind!=='itemGroup'||ledger.get(k).status!=='mechanicalReferencePending')continue;
  const ref=refs.get(k);assert(ref,'functionalItemGroupCoverageMismatch');
  const v=raw.get(k),valid=!!v&&Array.isArray(v.items)&&v.items.length>0&&!['_copy','_mod','_versions','_templates'].some(f=>Object.hasOwn(v,f));
  const members=[];
  if(valid)for(const [ordinal,uid] of v.items.entries()){
   const parts=typeof uid==='string'?uid.split('|').map(s=>s.trim()):[];
   let m={ordinal,status:'unsupportedDeclaration'};
   if([1,2].includes(parts.length)&&parts.every(text)){
    const defaulted=parts.length===1;
    m={ordinal,uid,status:'defaultSourcePending'};
    if(defaulted)summary.defaultDeclarations++;
    if(!defaulted||main.commit===pinned){
     const matches=names.get(JSON.stringify([norm(parts[0]),norm(parts[1]??'DMG')]))||[];
     m={...m,sourceBasis:defaulted?'pinnedDefaultSource':'explicitSource',status:matches.length>1?'ambiguousIdentity':'endpointPending'};
     if(matches.length===1){
      const target=matches[0],targetRow=rows.get(target),endpoints=[...(outputs.get(target)||[]),...(refs.has(target)?[refs.get(target)]:[])];
      if(targetRow.disposition==='included'&&endpoints.length===1){
       m={...m,status:'endpointVerified',targetCoordinate:target,targetInputFingerprint:targetRow.valueFingerprint,endpoint:endpoints[0]};
       summary[endpoints[0].type==='canonical'?'canonicalEndpoints':'referenceEndpoints']++;
      }else if(endpoints.length>1)m.status='ambiguousEndpoint';
     }else if(matches.length===0){
      // Only an exact expanded name/source from the input-bound index,
      // never a template alias or a claim of global identity uniqueness.
      const candidates=variantNames.get(JSON.stringify([norm(parts[0]),norm(parts[1]??'DMG')]))||[];
      if(candidates.length===1){
       const v=candidates[0];
       m={...m,status:'variantCandidatePending',variantWitness:seal({scope:'localGroupMemberCandidateOnly',indexFingerprint:variantIndex.fingerprint,output:v,aliasEstablished:false,semanticClosure:'notEstablished'})};summary.variantCandidates++;
      }else if(candidates.length>1){m.status='ambiguousVariantCandidate';summary.ambiguousVariantCandidates++;}
     }
    }
   }
   members.push(m);summary.declarations++;summary.byStatus[m.status]=(summary.byStatus[m.status]||0)+1;summary[m.status==='endpointVerified'?'boundDeclarations':'pendingDeclarations']++;
  }
  const status=!valid?'unsupportedGroup':members.every(m=>m.status==='endpointVerified')?'membershipVerified':'membershipPending';
  groups.set(k,seal({coordinate:k,inputFingerprint:r.valueFingerprint,referenceId:ref.id,status,members}));
  summary.groups++;summary[status==='membershipVerified'?'readyGroups':'pendingGroups']++;if(!valid)summary.unsupportedGroups++;
 }
 assert(summary.groups===summary.readyGroups+summary.pendingGroups&&summary.declarations===summary.boundDeclarations+summary.pendingDeclarations,'functionalItemGroupCoverageMismatch');
 const prepared=seal({schemaVersion:'dnd-upstream-item-group-context.v1',bindings:{inputPlan:pf,manifest:mf},...(main.commit===pinned?{defaultPolicy:{source:'DMG',commit:pinned,basis:'Renderer.tag.TagItem.defaultSource'}}:{}),summary,groups:[...groups.values()].sort((a,b)=>cmp(a.coordinate,b.coordinate)),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-item-group-request.v1'&&request.contextFingerprint===prepared.fingerprint&&typeof request.coordinate==='string'&&Number.isSafeInteger(request.ordinal)&&request.ordinal>=0&&['2014','2024'].includes(request.rulesEra),'functionalItemGroupRequestInvalid');
  const g=groups.get(request.coordinate),m=g?.members[request.ordinal],review=request.editionReview;
  if(review!==undefined)assert(g&&review.groupFingerprint===g.fingerprint&&review.rulesEra===request.rulesEra&&review.scope==='declaredMemberLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalItemGroupEditionReviewMismatch');
  const variantReview=request.variantReview,w=m?.variantWitness;
  if(variantReview!==undefined)assert(w&&variantReview.witnessFingerprint===w.fingerprint&&variantReview.groupFingerprint===g.fingerprint&&variantReview.rulesEra===request.rulesEra&&variantReview.scope==='localGroupMemberCandidateOnly'&&typeof variantReview.compatible==='boolean'&&[variantReview.reviewer,variantReview.reason,variantReview.ruleReference].every(v=>typeof v==='string'&&v.trim()),'functionalItemGroupVariantReviewMismatch');
  let status='contextPending',reason='groupUnavailable',result;
  if(g){
   if(g.status==='unsupportedGroup')reason='groupUnsupported';
   else if(!m){status='contextNotSatisfied';reason='memberNotFound';}
   else if(m.status==='variantCandidatePending'&&variantReview){
    if(!review)reason='editionReviewPending';
    else if(!review.compatible||!variantReview.compatible){status='contextNotSatisfied';reason='variantReviewDeclined';}
    else{status='contextSatisfied';reason='reviewedLocalVariantCandidate';result=clone(m);}
   }
   else if(m.status!=='endpointVerified')reason='memberEndpointPending';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedMemberMatched';result=clone(m);}
  }
  return seal({schemaVersion:'dnd-upstream-item-group-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(request),status,reason,...(result?{result}:{}),selectionAuthorized:false,inventoryWriteAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:clone(prepared),evaluate};
}
module.exports={createItemGroupSession};
