'use strict';
// Private lookup of independently verified file collection witnesses.
// Definition identity is not a definition's rule semantics; includes is not merge.
const {digest}=require('./integrated-review');
const assert=(ok,code='functionalCollectionContextBindingMismatch')=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const era=v=>['2014','2024'].includes(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const actions=[
 {code:'homebrewDependencyDefinitionReviewPending',action:'qualifiedDefinition',field:'dependencies',metadata:'homebrewDependencyDefinitionReview',status:'definitionEndpointsVerifiedReviewPending',list:'edges',count:'verifiedDefinitions',edgeStatus:'referenceEndpointsReviewPending',witnessStatus:'definitionEvidence'},
 {code:'homebrewIncludeCollectionReviewPending',action:'includeCollection',field:'includes',metadata:'homebrewIncludeCollectionReview',status:'includeCollectionVerifiedReviewPending',list:'collections',count:'verifiedOccurrences',edgeStatus:'includeSemanticsPending',witnessStatus:'directOutput'}
];
function buildCollectionContext(plan,manifest,items,fileDependencies,rows=new Map(plan.rows.map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]))){
 const byId=new Map(items.map(i=>[i.id,i])),groups=new Map(fileDependencies.groups.map(g=>[JSON.stringify([g.path,g.era]),g]));
 assert(rows.size===plan.rows.length&&ledger.size===manifest.ledger.length&&byId.size===items.length&&groups.size===fileDependencies.groups.length);
 const contexts=new Map(),records=[],lookups=new Map(),summary={physicalRows:0,obligations:0,outputRecords:0,collections:0,witnesses:0,byAction:{qualifiedDefinition:0,includeCollection:0},byStatus:{collectionLookupReady:0,contextPending:0},semanticClosureEstablished:0,runtimeEligible:false};
 function collection(a,e,g){
  if(!g||!Number.isSafeInteger(e.ordinal)||e.ordinal<0)return null;
  const edge=g.edges[e.ordinal];
  if(!edge||edge.field!==a.field||edge.kind!==e.kind||edge.origin!==e.origin||edge.source!==e.source||edge.targetPath!==e.targetPath||edge.status!==a.edgeStatus||!Number.isSafeInteger(e[a.count])||e[a.count]<=0||edge.expectedOccurrences!==e[a.count]||edge.matchedOccurrences!==e[a.count]||edge.witnesses.length!==e[a.count])return null;
  const key=JSON.stringify([a.action,g.path,g.era,e.ordinal]);
  if(contexts.has(key))return contexts.get(key);
  const witnesses=[],seen=new Set();
  for(const w of edge.witnesses){
   const row=rows.get(w.coordinate),l=ledger.get(w.coordinate);
   if(!row||!l||seen.has(w.coordinate)||row.disposition!=='included'||row.origin!==edge.origin||row.kind!==edge.kind||row.sourceId!==JSON.stringify([edge.origin,edge.source])||row.valueFingerprint!==w.inputFingerprint||l.inputFingerprint!==w.inputFingerprint||w.status!==a.witnessStatus)return null;
   if(row.origin==='homebrew'&&(row.path!==edge.targetPath||row.homebrewReview?.rulesEra!==g.era))return null;
   let result;
   if(a.action==='qualifiedDefinition'){
    const ref=l.referenceOutput;
    if(!ref||ref.id!==w.referenceId||ref.usage!=='definitionSupport'||l.outputs.length||!text(ref.fingerprint))return null;
    result={id:ref.id,outputFingerprint:ref.fingerprint,type:'definitionSupport',targetEra:row.origin==='homebrew'?g.era:'unknown'};
   }else{
    const item=byId.get(w.itemId),o=l.outputs.find(v=>v.id===w.itemId),p=item?.provenance;
    if(!item||!o||!text(o.fingerprint)||item.source?.rulesEra!==g.era||p?.blob!==row.blob||p?.path!==row.path||p?.index!==row.index||p?.commit!==plan.commits[row.origin]||item.metadata?.variantTemplateKey||item.metadata?.versionOrigin||item.metadata?.homebrewCopyReview||item.metadata?.homebrewOriginParent||p.lineage?.length)return null;
    result={id:item.id,outputFingerprint:o.fingerprint,type:'canonical',targetEra:g.era};
   }
   seen.add(w.coordinate);witnesses.push({coordinate:w.coordinate,inputFingerprint:w.inputFingerprint,...result});
  }
  const c=seal({action:a.action,field:a.field,origin:edge.origin,kind:edge.kind,source:edge.source,ownerPath:g.path,ownerEra:g.era,edgeFingerprint:digest(edge),witnesses:witnesses.sort((a,b)=>cmp(a.coordinate,b.coordinate)),semanticClosure:'notEstablished',runtimeEligible:false});
  contexts.set(key,c);summary.collections++;summary.witnesses+=witnesses.length;return c;
 }
 for(const l of manifest.ledger){
  if(l.status!=='partialReview')continue;
  const work=actions.filter(a=>l.diagnostics.includes(a.code));if(!work.length)continue;
  const row=rows.get(l.coordinate);
  assert(row?.origin==='homebrew'&&row.disposition==='included'&&l.inputFingerprint===row.valueFingerprint&&l.outputs.length);
  summary.physicalRows++;
  for(const a of work){
   summary.obligations++;summary.byAction[a.action]++;
   for(const o of l.outputs){
    const item=byId.get(o.id);
    assert(item&&item.provenance?.origin==='homebrew'&&item.provenance.path===row.path&&item.provenance.index===row.index&&item.provenance.blob===row.blob&&item.provenance.commit===plan.commits.homebrew);
    const rulesEra=item.source?.rulesEra,evidence=item.metadata?.[a.metadata],g=groups.get(JSON.stringify([row.path,rulesEra]));
    let collections=[];
    if(era(rulesEra)&&g?.consumerIds.includes(o.id)&&evidence?.status===a.status&&evidence.runtimeEligible===false&&evidence.semanticClosure==='notEstablished'&&Array.isArray(evidence[a.list])&&evidence[a.list].length){
     collections=evidence[a.list].map(e=>collection(a,e,g));
    }
    const ready=collections.length>0&&collections.every(Boolean)&&new Set(collections.map(c=>c.fingerprint)).size===collections.length;
    const record=seal({action:a.action,coordinate:l.coordinate,inputFingerprint:l.inputFingerprint,ownerId:o.id,ownerOutputFingerprint:o.fingerprint,rulesEra,collectionFingerprints:ready?collections.map(c=>c.fingerprint):[],status:ready?'collectionLookupReady':'contextPending',reason:ready?'completeCollectionWitnesses':'collectionEvidenceIncomplete',semanticClosure:'notEstablished',runtimeEligible:false});
    assert(!lookups.has(record.fingerprint));
    lookups.set(record.fingerprint,{record,collections:ready?collections:[]});records.push(record);summary.outputRecords++;summary.byStatus[record.status]++;
   }
  }
 }
 assert(summary.obligations===Object.values(summary.byAction).reduce((n,v)=>n+v,0)&&summary.outputRecords===records.length);
 const prepared=seal({schemaVersion:'dnd-upstream-collection-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,fileDependencies:fileDependencies.fingerprint},summary,records,collections:[...contexts.values()].sort((a,b)=>cmp(a.fingerprint,b.fingerprint)),complete:false,runtimeEligible:false,executable:false});
 function evaluate(q){
  assert(q?.schemaVersion==='dnd-upstream-collection-request.v1'&&q.contextFingerprint===prepared.fingerprint&&text(q.recordFingerprint)&&era(q.rulesEra),'functionalCollectionRequestInvalid');
  const match=lookups.get(q.recordFingerprint),record=match?.record,review=q.review;
  if(review!==undefined)assert(record&&review.recordFingerprint===record.fingerprint&&review.ownerOutputFingerprint===record.ownerOutputFingerprint&&review.rulesEra===q.rulesEra&&review.scope==='collectionIdentityLookupOnly'&&Array.isArray(review.collectionFingerprints)&&digest(review.collectionFingerprints)===digest(record.collectionFingerprints)&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalCollectionReviewMismatch');
  let status='contextPending',reason='collectionUnavailable',result;
  if(record){
   if(record.status!=='collectionLookupReady')reason=record.reason;
   else if(record.rulesEra!==q.rulesEra)reason='ownerEditionMismatch';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedCollectionIdentity';result={collections:JSON.parse(JSON.stringify(match.collections))};}
  }
  return seal({schemaVersion:'dnd-upstream-collection-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),mergeAuthorized:false,dependencyClosureAuthorized:false,grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared,evaluate};
}
module.exports={buildCollectionContext};
