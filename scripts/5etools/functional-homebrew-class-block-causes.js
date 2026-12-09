'use strict';
// Closed, aggregate-safe diagnostic vocabulary. Never include a raw UID,
// source, identifier, exception message or coordinate in a diagnostic code.
const endpointStatuses=Object.freeze({"sourceRequired":"SourceRequired","unsupportedExpression":"UnsupportedExpression","missingUpstreamIdentity":"MissingIdentity","targetNotEmitted":"TargetNotEmitted","ambiguousIdentity":"AmbiguousIdentity","namespaceCollisionPending":"NamespaceCollision","provenanceMismatch":"ProvenanceMismatch","undeclaredDependencyPending":"UndeclaredDependency","dependencyEditionPending":"EditionMismatch","resolvedIdentity":"ResolvedEndpointMismatch"});
const rootCodes=Object.freeze({"homebrewClassOwnerMismatch":"OwnerMismatch","homebrewClassFeatureOwnerMismatch":"FeatureOwnerMismatch","homebrewClassFeatureListPending":"FeatureList","invalidFeatureUid":"InvalidFeatureUid","homebrewClassStagingPending":"Staging","homebrewClassOwnerPending":"OwnerOther","homebrewClassProgressionPending":"ProgressionOther"});
const endpointKinds=Object.freeze({class:'ClassOwner',subclass:'SubclassOwner',classFeature:'ClassFeature',subclassFeature:'SubclassFeature'});
function endpointCause(kind,status){
 return 'homebrewClassEndpointCause'+(Object.hasOwn(endpointKinds,kind)?endpointKinds[kind]:'Other')+
  (Object.hasOwn(endpointStatuses,status)?endpointStatuses[status]:'Other');
}
function rootCause(code,detail){
 if(code==='homebrewClassEndpointPending')return detail??'homebrewClassEndpointCauseOtherOther';
 return 'homebrewClassClosureRoot'+(Object.hasOwn(rootCodes,code)?rootCodes[code]:'Other');
}
const knownClassDiagnostics=new Set([
 ...Object.values(endpointKinds).flatMap(kind=>[...Object.values(endpointStatuses),'Other'].map(status=>'homebrewClassEndpointCause'+kind+status)),
 'homebrewClassEndpointCauseOtherOther',...Object.values(rootCodes).map(v=>'homebrewClassClosureRoot'+v),'homebrewClassClosureRootOther'
]);
// Track all root causes along blocked dependency paths, not only the first
// removed edge. Bounded vocabulary and monotonic sets guarantee termination
// even in legitimate class/feature ownership cycles.
function closureCauses(removed,dependencies){
 const reverse=new Map(),causes=new Map(),queue=[];
 for(const [id,deps] of dependencies){
  if(!removed.has(id))continue;
  for(const dep of deps)if(removed.has(dep)){
   const list=reverse.get(dep)||[];list.push(id);reverse.set(dep,list);
  }
 }
 for(const [id,r] of removed)if(r.code!=='homebrewClassGraphNotClosed'){
  const cause=rootCause(r.code,r.detail);
  causes.set(id,new Set([cause]));queue.push([id,cause]);
 }
 for(let j=0;j<queue.length;j++){
  const [id,cause]=queue[j];
  for(const consumer of reverse.get(id)||[]){
   const found=causes.get(consumer)||new Set();
   if(found.has(cause))continue;
   found.add(cause);causes.set(consumer,found);queue.push([consumer,cause]);
  }
 }
 return causes;
}
module.exports={endpointCause,closureCauses,knownClassDiagnostics};
