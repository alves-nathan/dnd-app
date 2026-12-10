'use strict';
// Account for every specialist input row once. Report observations are
// scoped to their verifier's units; never sum unlike edges and fields
// as if they were canonical items or completed mechanical checks.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const contracts=[
 ['mainFileIndexEvidence','main-file-index-evidence',['mainFileIndexSupport'],'dependencySupport','indexEvidenceVerified','indexEvidencePending','rows'],
 ['mainMetadataEvidence','main-metadata-evidence',['mainFileMetadataSupport'],'dependencySupport','physicalScopesVerified','physicalScopesPending','declarations'],
 ['brewIndexEvidence','brew-index-evidence',['homebrewSourceIndexSupport','homebrewPropertyIndexSupport'],'dependencySupport','indexEvidenceVerified','indexEvidencePending','edges'],
 ['brewSharedDeclarationEvidence','brew-shared-declaration-evidence',['homebrewSharedDeclarationSupport'],'dependencySupport','indexEvidenceVerified','indexEvidencePending','declarations'],
 ['mainLookupEvidence','main-lookup-evidence',['mainSubclassLookupSupport','mainSpellAccessLookupSupport','spellSourceIndexSupport','tagRedirectSupport'],'dependencySupport','endpointEvidenceVerified','endpointEvidencePending','edges'],
 ['mainNavigationEvidence','main-navigation-evidence',['dmScreenIndexSupport','dmScreenMetadataSupport','publicationReferenceSupport'],null,'physicalNavigationVerified','physicalNavigationPending','edges'],
 ['brewMetadataEvidence','brew-metadata-evidence',['homebrewMetadataIndexSupport'],'consultation','fieldsVerified','fieldsPending','fields'],
 ['mechanicalSupportEvidence','mechanical-support-evidence',['challengeRatingSupport','creatureFeatureParameterSupport','lifeTrinketSupport','lootTableSupport'],'mechanicalSupport','shapeVerified','shapePending','rows']
];
const routeFor=(category,route)=>category==='dmScreenIndexSupport'?route==='dependencySupport':route==='consultation';
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function buildSpecialistCoverage(plan,manifest,inputs,reports){
 const {fingerprint:inputFingerprint,...inputBody}=inputs;
 assert(inputs.bindings.inputPlan===plan.fingerprint&&inputs.bindings.manifest===manifest.fingerprint&&digest(inputBody)===inputFingerprint&&inputs.approval===false&&inputs.runtimeEligible===false&&inputs.executable===false,'functionalSpecialistCoverageBindingMismatch');
 const expected=new Map(),seen=new Set(),records=[],byCategory={},byRoute={},verifiers={};
 for(const item of inputs.items)for(const row of item.records){
  assert(!expected.has(row.coordinate),'functionalSpecialistCoveragePartitionMismatch');
  expected.set(row.coordinate,{item,row});
 }
 assert(expected.size===inputs.summary.rows,'functionalSpecialistCoveragePartitionMismatch');
 for(const [name,schema,categories,route,verified,pending,unit] of contracts){
  const report=reports[name],{fingerprint,...body}=report||{};
  assert(report&&report.schemaVersion==='dnd-upstream-functional-'+schema+'.v1'&&digest(body)===fingerprint&&report.bindings.inputPlan===plan.fingerprint&&report.bindings.manifest===manifest.fingerprint&&report.bindings.specialistInputs===inputFingerprint&&report.approval===false&&report.complete===false&&report.runtimeEligible===false&&report.executable===false,'functionalSpecialistCoverageReportMismatch');
  const selected=[...expected.values()].filter(({item})=>categories.includes(item.category)&&(route?item.route===route:routeFor(item.category,item.route)));
  assert(report.records.length===selected.length&&report.summary.rows===selected.length,'functionalSpecialistCoveragePartitionMismatch');
  const counts=[report.summary[verified],report.summary[pending],report.summary[unit]];
  assert(counts.every(n=>Number.isSafeInteger(n)&&n>=0)&&counts[0]+counts[1]===counts[2],'functionalSpecialistCoverageAccountingMismatch');
  verifiers[name]={rows:selected.length,unit,verified:counts[0],pending:counts[1],total:counts[2]};
  for(const record of report.records){
   const e=expected.get(record.coordinate);
   assert(e&&!seen.has(record.coordinate)&&categories.includes(e.item.category)&&(route?e.item.route===route:routeFor(e.item.category,e.item.route))&&record.inputFingerprint===e.row.inputFingerprint&&record.workId===e.item.workId&&record.workFingerprint===e.item.fingerprint&&record.runtimeEligible===false&&record.executable===false,'functionalSpecialistCoverageRecordMismatch');
   seen.add(record.coordinate);
   records.push({coordinate:record.coordinate,inputFingerprint:record.inputFingerprint,workId:record.workId,category:e.item.category,route:e.item.route,owner:e.item.owner,status:'structuralReportPresent',verifier:name,reportFingerprint:fingerprint,recordFingerprint:digest(record),semanticClosure:'notEstablished',runtimeEligible:false});
  }
 }
 for(const [coordinate,{item,row}] of expected){
  const status=seen.has(coordinate)?'structuralReportPresent':'specialistVerifierPending';
  bump(byCategory,JSON.stringify([item.category,status]));bump(byRoute,JSON.stringify([item.route,status]));
  if(status==='specialistVerifierPending')records.push({coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,category:item.category,route:item.route,owner:item.owner,status,semanticClosure:'notEstablished',runtimeEligible:false});
 }
 assert(records.length===expected.size,'functionalSpecialistCoveragePartitionMismatch');
 records.sort((a,b)=>a.coordinate<b.coordinate?-1:a.coordinate>b.coordinate?1:0);
 return seal({schemaVersion:'dnd-upstream-functional-specialist-coverage.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:inputFingerprint},summary:{rows:expected.size,structuralReportRows:seen.size,verifierPendingRows:expected.size-seen.size,byCategory,byRoute,verifiers,semanticChecksEstablished:0,runtimeChecksEstablished:0},records,scope:'privateSpecialistCoverageOnly',approval:false,complete:false,runtimeEligible:false,executable:false});
}
function buildSpecialistReports(plan,manifest,snapshots,inputs,variantOutputs){
 return {
  mainFileIndexEvidence:require('./functional-main-file-index-evidence').buildMainFileIndexEvidence(plan,manifest,snapshots,inputs),
  mainMetadataEvidence:require('./functional-main-metadata-evidence').buildMainMetadataEvidence(plan,manifest,snapshots,inputs),
  brewIndexEvidence:require('./functional-brew-index-evidence').buildBrewIndexEvidence(plan,manifest,snapshots,inputs),
  brewSharedDeclarationEvidence:require('./functional-brew-shared-declaration-evidence').buildBrewSharedDeclarationEvidence(plan,manifest,snapshots,inputs),
  mainLookupEvidence:require('./functional-main-lookup-evidence').buildMainLookupEvidence(plan,manifest,snapshots,inputs,variantOutputs),
  mainNavigationEvidence:require('./functional-main-navigation-evidence').buildMainNavigationEvidence(plan,manifest,snapshots,inputs),
  brewMetadataEvidence:require('./functional-brew-metadata-evidence').buildBrewMetadataEvidence(plan,manifest,snapshots,inputs),
  mechanicalSupportEvidence:require('./functional-mechanical-support-evidence').buildMechanicalSupportEvidence(plan,manifest,snapshots,inputs,variantOutputs)
 };
}
module.exports={buildSpecialistCoverage,buildSpecialistReports};
