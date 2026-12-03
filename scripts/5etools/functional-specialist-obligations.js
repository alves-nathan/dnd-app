'use strict';
// Private obligations ledger: structural evidence does not establish
// edition semantics, editorial approval, production behavior or activation.
const {digest}=require('./integrated-review');
const {buildSpecialistCoverage}=require('./functional-specialist-coverage');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const bump=(o,k,n=1)=>o[k]=(o[k]||0)+n;
const requirements={
 consultation:[
  ['19A','defineReadOnlyProjection'],['19B','persistPrivateConsultation'],['19B','verifySearchAndReadback']
 ],
 dependencySupport:[
  ['19A','qualifyDeclarationNamespaceAndEdition'],['19A','resolveMandatoryEndpointSemantics'],['19D','verifyRelationshipConsumer']
 ],
 mechanicalSupport:[
  ['19A','defineRuleEditionAndTypedContract'],['19C','bindProductionConsumer'],['19C/19D','verifyIndependentBehaviorOracle']
 ]
};
const categoryOwners={
 mainFileIndexSupport:'19A',mainFileMetadataSupport:'19A',homebrewSourceIndexSupport:'19A',
 homebrewPropertyIndexSupport:'19A',homebrewSharedDeclarationSupport:'19A',
 tagRedirectSupport:'19D',mainSubclassLookupSupport:'19D',mainSpellAccessLookupSupport:'19D',spellSourceIndexSupport:'19D',
 dmScreenIndexSupport:'19D',dmScreenMetadataSupport:'19B',publicationReferenceSupport:'19B',
 homebrewMetadataIndexSupport:'19B',challengeRatingSupport:'19C',creatureFeatureParameterSupport:'19C',
 lootTableSupport:'19C/19D',lifeTrinketSupport:'19C'
};
function buildSpecialistObligations(plan,manifest,inputs,reports,coverage){
 const rebuilt=buildSpecialistCoverage(plan,manifest,inputs,reports);
 assert(digest(rebuilt)===digest(coverage),'functionalSpecialistObligationsCoverageMismatch');
 const index=new Map(rebuilt.records.map(r=>[r.coordinate,r])),records=[],byOwner={},byRoute={},byCategory={},byObligation={},byStructuralStatus={};
 const reportRows=new Map(Object.entries(reports).map(([name,report])=>[name,new Map(report.records.map(r=>[r.coordinate,r]))]));
 let obligations=0,structuralPending=0,linkedLootEdges=0,linkedLootPending=0,linkedLootPrefixWitnesses=0;
 for(const item of inputs.items)for(const row of item.records){
  const c=index.get(row.coordinate);
  assert(c&&c.workId===item.workId&&c.inputFingerprint===row.inputFingerprint&&c.category===item.category&&c.route===item.route&&requirements[item.route],'functionalSpecialistObligationsBindingMismatch');
  const tasks=requirements[item.route].map(([owner,code])=>({owner,code,status:'pending'}));
  if(c.status==='specialistVerifierPending'){
   tasks.unshift({owner:'19A',code:'establishStructuralEvidence',status:'pending'});structuralPending++;
  }else{
   const report=reports[c.verifier],e=reportRows.get(c.verifier)?.get(row.coordinate);
   assert(e&&digest(e)===c.recordFingerprint&&report.fingerprint===c.reportFingerprint,'functionalSpecialistObligationsBindingMismatch');
   // Individual evidence may still be incomplete even when a report exists.
   if(e.status==='shapeUnsupported'||e.status==='physicalMetadataPending'||e.status==='metadataMismatch'){
    tasks.unshift({owner:'19A',code:'resolveStructuralEvidence',status:'pending'});structuralPending++;
   }
   if(e.shape==='linkedLootDeclaration'){
    const edges=e.linkedLootEdges||[];
    const pending=edges.filter(v=>v.status!=='endpointWitnessesVerified');
    linkedLootEdges+=edges.length;linkedLootPending+=pending.length;
    const prefix=pending.filter(v=>v.endpointEvidenceStatus==='prefixReviewOutputWitness').length;
    linkedLootPrefixWitnesses+=prefix;
    if(pending.length)tasks.push({owner:'19A',code:'reconcileLinkedLootVariantOutputs',status:'pending',pendingEdges:pending.length,prefixWitnessEdges:prefix,aliasApproval:'notEstablished'});
   }
  }
  for(const t of tasks){obligations++;bump(byOwner,t.owner);bump(byObligation,t.code);}
  bump(byRoute,item.route);bump(byCategory,item.category);bump(byStructuralStatus,c.status);
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,route:item.route,primaryOwner:categoryOwners[item.category]||item.owner,structuralStatus:c.status,...(c.verifier?{verifier:c.verifier,reportFingerprint:c.reportFingerprint,recordFingerprint:c.recordFingerprint}:{}),obligations:tasks,approval:false,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 }
 records.sort((a,b)=>a.coordinate<b.coordinate?-1:a.coordinate>b.coordinate?1:0);
 assert(records.length===rebuilt.summary.rows&&new Set(records.map(r=>r.coordinate)).size===records.length&&Object.values(byOwner).reduce((n,v)=>n+v,0)===obligations,'functionalSpecialistObligationsAccountingMismatch');
 const verifierDiagnostics=Object.entries(rebuilt.summary.verifiers).map(([verifier,v])=>({verifier,unit:v.unit,total:v.total,pending:v.pending}));
 const body={schemaVersion:'dnd-upstream-functional-specialist-obligations.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:inputs.fingerprint,specialistCoverage:rebuilt.fingerprint},summary:{rows:records.length,obligations,structuralPendingRows:structuralPending,byOwner,byRoute,byCategory,byObligation,byStructuralStatus,verifierDiagnostics,linkedLootEdges,linkedLootPending,linkedLootPrefixWitnesses,semanticChecksEstablished:0,runtimeChecksEstablished:0},records,scope:'privateSpecialistObligationsOnly',transition:{gate19A:'blocked',gate19B:'notAuthorized'},approval:false,complete:false,runtimeEligible:false,executable:false};
 return {...body,fingerprint:digest(body)};
}
module.exports={buildSpecialistObligations};
