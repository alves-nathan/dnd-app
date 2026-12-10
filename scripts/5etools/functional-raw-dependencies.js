'use strict';
// Selected root identity inventory; raw markup and spell selectors are review
// evidence, never canonical grants. No inferred fallback across namespaces.
const {digest}=require('./integrated-review');
const {identity}=require('./resolver');
const {isRecoveredPhysicalRoot}=require('./functional-homebrew-physical-route');
const {createReferenceIndex}=require('./reference-index');
const {inlineEdges,spellLists}=require('./tag-uid-preview');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
function selectedRootRecords(plan,snapshots){
 const records=[];let invalidIdentity=0,selectedRoots=0,lastFile=null,json;
 for(const r of plan.rows){
  if(r.disposition!=='included'||(r.lane!=='resolverEntity'&&!isRecoveredPhysicalRoot(r))||r.rootArray!==true)continue;
  selectedRoots++;
  const snapshot=snapshots[r.origin];
  assert(snapshot&&snapshot.commit===plan.commits[r.origin]&&snapshot.files.get(r.path)===r.blob,'functionalRawDependencySnapshotMismatch');
  const file=JSON.stringify([r.origin,r.path]);
  if(file!==lastFile){json=snapshot.readJson(r.path);lastFile=file;}
  const value=json?.[r.kind]?.[r.index];
  assert(value!==undefined&&digest(value)===r.valueFingerprint,'functionalRawDependencyInputMismatch');
  let key;
  try{key=identity(r.kind,value,{allowUnnamedSubrace:r.origin==='main'});}
  catch(e){if(e?.code!=='invalidIdentity'&&e?.code!=='invalidEntity')throw e;invalidIdentity++;continue;}
  records.push({origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,key});
 }
 return {records,selectedRoots,invalidIdentity};
}
// Only selected resolver roots with an input-bound non-auxiliary reference
// record qualify. Do not turn a reference record into a canonical item.
function collectReferenceEndpoints(plan,manifest,roots,referencePacks){
 const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
 const rootByCoordinate=new Map(roots.records.map(r=>[coord(r),r]));
 const descriptors=new Map(plan.rows.filter(r=>r.disposition==='included'&&(r.lane==='resolverEntity'||isRecoveredPhysicalRoot(r))).map(r=>[coord(r),r]));
 const ledger=new Map(manifest.ledger.filter(r=>r.referenceOutput).map(r=>[r.coordinate,r.referenceOutput]));
 const endpoints=[],seen=new Set();
 for(const p of referencePacks)for(const r of p.records){
  if(!['consultation','definitionSupport','mechanicalReferencePending'].includes(r.usage))continue;
  const k=coord(r.provenance),root=rootByCoordinate.get(k);
  if(!root)continue;
  const d=descriptors.get(k),o=ledger.get(k);
  assert(d&&o&&o.id===r.id&&o.packId===p.id&&o.usage===r.usage&&o.fingerprint===digest(r)&&r.sourceId===d.sourceId&&r.provenance.commit===plan.commits[d.origin]&&r.provenance.blob===d.blob&&r.provenance.inputFingerprint===d.valueFingerprint&&digest(r.content)===d.valueFingerprint&&r.activation==='review-required'&&r.mechanicallyExecutable===false&&!seen.has(k),'functionalRawReferenceEndpointMismatch');
  seen.add(k);endpoints.push({...root,id:r.id,usage:r.usage});
 }
 return endpoints;
}
// Versions are authorized by exact container/implementation, source and
// spec fingerprint. Use the same version output verifier as conversion.
function collectVersionEndpoints(plan,manifest,roots,items){
 const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
 const rootByCoordinate=new Map(roots.records.map(r=>[coord(r),r]));
 const descriptors=new Map(plan.rows.filter(r=>r.disposition==='included'&&r.versions?.length).map(r=>[coord(r),r]));
 const ledgers=new Map(manifest.ledger.filter(r=>r.versions?.length).map(r=>[r.coordinate,r]));
 const {verifyVersionOutput}=require('./functional-version-scope');
 const endpoints=new Map();let pendingParentIdentity=0;
 for(const item of items){
  const v=item.metadata?.versionOrigin;
  if(!v)continue;
  const p=item.provenance,kind=JSON.parse(p.entityKey)[0],k=coord({origin:'main',path:p.path,kind,index:p.index});
  const row=descriptors.get(k),l=ledgers.get(k),root=rootByCoordinate.get(k);
  const output=l?.outputs.find(o=>o.id===item.id);
  assert(p.origin==='5etools'&&row&&p.commit===plan.commits.main&&p.blob===row.blob&&verifyVersionOutput(row,item)&&output&&digest(output.versionOrigin)===digest(v)&&output.sourceId===JSON.stringify(['main',p.sourceCode])&&l.versions.some(n=>n.disposition==='included'&&n.containerIndex===v.containerIndex&&n.implementation===v.implementation&&n.specFingerprint===v.specFingerprint&&n.outputs.includes(item.id)),'functionalRawVersionEndpointMismatch');
  if(!root){pendingParentIdentity++;continue;}
  assert(root.key===v.parentKey,'functionalRawVersionParentMismatch');
  endpoints.set(item.id,{...root,key:v.versionKey});
 }
 return {endpoints,pendingParentIdentity};
}
// Explicit Main-only source codes may be referenced by Brew, as in the
// qualified conversion index. Never infer a default, or resolve a collision.
// The registry includes unselected roots; lack of a Brew emission is not
// evidence that a code is Main-only.
function createRawNamespaceIndex(plan,index){
 const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
 const codes={main:new Set(),homebrew:new Set()};
 for(const r of plan.rows){
  if(typeof r.sourceId==='string'){
   const [origin,source]=JSON.parse(r.sourceId);
   assert(origin===r.origin&&Object.hasOwn(codes,origin),'functionalRawNamespaceSourceMismatch');
   if(norm(source))codes[origin].add(norm(source));
  }
  for(const v of r.versions??[]){
   if(typeof v.sourceId!=='string')continue;
   const [origin,source]=JSON.parse(v.sourceId);
   assert(origin===r.origin&&Object.hasOwn(codes,origin),'functionalRawNamespaceSourceMismatch');
   if(norm(source))codes[origin].add(norm(source));
  }
 }
 return {byId:index.byId,lookup(origin,kinds,target){
  if(origin!=='homebrew')return index.lookup(origin,kinds,target);
  const code=norm(target?.source);
  if(code&&codes.main.has(code)&&codes.homebrew.has(code))return {status:'namespaceCollisionPending',namespaceBasis:'sourceCodeInBothOrigins'};
  const local=index.lookup(origin,kinds,target);
  if(local.status!=='missingUpstreamIdentity'||!code||!codes.main.has(code)||codes.homebrew.has(code))return local;
  return {...index.lookup('main',kinds,target),targetOrigin:'main',namespaceBasis:'explicitMainOnlySource'};
 }};
}
function buildDependencyReadback(plan,manifest,packs,snapshots,referencePacks=[],{observePhase=()=>{}}={}){
 observePhase('bindings');
 const {fingerprint:pf,...pb}=plan,{fingerprint:mf,...mb}=manifest;
 assert(plan.schemaVersion==='dnd-upstream-functional-input-plan.v1'&&plan.executable===false&&digest(pb)===pf&&manifest.schemaVersion==='dnd-upstream-functional-conversion.v1'&&manifest.runtimeEligible===false&&digest(mb)===mf&&manifest.bindings.inputPlan===pf&&digest(manifest.commits)===digest(plan.commits),'functionalRawDependencyBindingMismatch');
 // Validate canonical IDs and fingerprints before using them as endpoints.
 observePhase('typedReport');
 const typed=require('./functional-typed-dependencies').buildTypedDependencyReport(manifest,packs);
 observePhase('rootAndReferenceEndpoints');
 const items=packs.flatMap(p=>p.items),roots=selectedRootRecords(plan,snapshots),referenceEndpoints=collectReferenceEndpoints(plan,manifest,roots,referencePacks);
 observePhase('versionAndNamespaceIndex');
 const versions=collectVersionEndpoints(plan,manifest,roots,items),index=createRawNamespaceIndex(plan,createReferenceIndex([...roots.records,...versions.endpoints.values()],items,{referenceEndpoints,versionEndpoints:versions.endpoints}));
 observePhase('fileDependencies');
 const fileDependencies=require('./functional-file-dependency-readback').buildFileDependencyReadback(plan,manifest,items,roots,referenceEndpoints,snapshots);
 observePhase('rawEdges');
 const edges=[],byStatus=Object.create(null),byFamily=Object.create(null);
 for(const item of items){
  const add=(family,e)=>{
   // The existing resolver reports missing upstream identity. Here the index
   // covers selected roots and verified emitted versions only; missing
   // identity is not evidence of global absence.
   const status=e.status==='missingUpstreamIdentity'?'missingSelectedRootIdentity':e.status;
   const edge={...e,status,family};edges.push(edge);bump(byStatus,status);bump(byFamily,family);
  };
  for(const e of inlineEdges(item,index)){
   if(['reference','special','unknown','malformed'].includes(e.category))add('inline',e);
  }
  for(const e of spellLists(item,index))add('structuredSpell',e);
 }
 edges.sort((a,b)=>cmp(a.fromId,b.fromId)||cmp(a.family,b.family)||cmp(a.path,b.path)||(a.start??-1)-(b.start??-1)||cmp(a.relation??'',b.relation??''));
 observePhase('alternativeAndRedirectSpells');
 const alternativeSpellReadback=require('./functional-alternative-spell-readback').buildAlternativeSpellReadback(plan,manifest,typed,roots,referenceEndpoints,edges);
 const spellRedirectEvidence=require('./functional-spell-redirect-evidence').buildSpellRedirectEvidence(plan,manifest,snapshots.main,roots,items,typed,edges);
 observePhase('rewardAndReferenceRules');
 const rewardSpellSession=require('./functional-reward-spell-context').buildRewardSpellContext(plan,manifest,typed,alternativeSpellReadback,items,index,referenceEndpoints,referencePacks,spellRedirectEvidence);
 const referenceRuleSession=require('./functional-reference-rule-context').buildReferenceRuleContext(plan,manifest,index,referenceEndpoints,referencePacks);
 const edgeCounts={resolvedVersionIdentity:0,defaultVersionIdentityCandidate:0,resolvedReferenceIdentity:0,defaultReferenceIdentityCandidate:0,explicitMainNamespaceEdges:0,explicitMainNamespaceResolved:0,crossEra:0,resolvedIdentity:0};
 for(const e of edges){
  if(e.status==='resolvedIdentity'){edgeCounts.resolvedIdentity++;if(versions.endpoints.has(e.targetId))edgeCounts.resolvedVersionIdentity++;}
  if(e.status==='defaultIdentityCandidate'&&versions.endpoints.has(e.targetId))edgeCounts.defaultVersionIdentityCandidate++;
  if(e.status==='resolvedReferenceIdentity')edgeCounts.resolvedReferenceIdentity++;
  if(e.status==='defaultReferenceIdentityCandidate')edgeCounts.defaultReferenceIdentityCandidate++;
  if(e.namespaceBasis==='explicitMainOnlySource'){
   edgeCounts.explicitMainNamespaceEdges++;
   if(e.status==='resolvedIdentity'||e.status==='resolvedReferenceIdentity')edgeCounts.explicitMainNamespaceResolved++;
  }
  if(e.crossEra)edgeCounts.crossEra++;
 }
 const summary={referenceRuleContext:referenceRuleSession.prepared.summary,rewardSpellContext:rewardSpellSession.prepared.summary,spellRedirectEvidence:spellRedirectEvidence.summary,alternativeSpellReadback:alternativeSpellReadback.summary,fileDependencies:fileDependencies.summary,items:items.length,selectedRoots:roots.selectedRoots,indexedRoots:roots.records.length,invalidIdentity:roots.invalidIdentity,referenceEndpoints:referenceEndpoints.length,versionEndpoints:versions.endpoints.size,versionParentIdentityPending:versions.pendingParentIdentity,resolvedVersionIdentity:edgeCounts.resolvedVersionIdentity,defaultVersionIdentityCandidate:edgeCounts.defaultVersionIdentityCandidate,resolvedReferenceIdentity:edgeCounts.resolvedReferenceIdentity,defaultReferenceIdentityCandidate:edgeCounts.defaultReferenceIdentityCandidate,edges:edges.length,byStatus,byFamily,explicitMainNamespaceEdges:edgeCounts.explicitMainNamespaceEdges,explicitMainNamespaceResolved:edgeCounts.explicitMainNamespaceResolved,crossEra:edgeCounts.crossEra,resolvedIdentity:edgeCounts.resolvedIdentity};
 observePhase('qualifiedReferences');
 const qualifiedReferenceSession=require('./functional-qualified-reference-context').buildQualifiedReferenceContext(plan,manifest,items,referenceEndpoints,index,edges,fileDependencies);
 observePhase('sealReport');
 const body={schemaVersion:'dnd-upstream-functional-raw-dependencies.v1',commits:plan.commits,inputPlan:pf,manifest:mf,typedDependencies:typed.fingerprint,scope:'selectedRootVersionCanonicalAndReferenceEndpointReview',summary,edges,fileDependencies,alternativeSpellReadback,spellRedirectEvidence,semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 const result={typed,rewardSpellSession,referenceRuleSession,qualifiedReferenceSession,raw:{...body,fingerprint:digest(body)}};
 observePhase('completed');
 return result;
}
// Standalone callers still perform the entire validation. Combined readback
// builds typed evidence once and never accepts a caller-supplied report.
function buildRawDependencyReport(plan,manifest,packs,snapshots,referencePacks=[]){
 return buildDependencyReadback(plan,manifest,packs,snapshots,referencePacks).raw;
}
module.exports={buildRawDependencyReport,buildDependencyReadback,selectedRootRecords,createRawNamespaceIndex};
