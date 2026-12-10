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
const shapes=Object.freeze([
 'TargetKind','TargetLevel','ClassOwnerDifferent','SubclassOwnerAbsent','SubclassOwnerKind','SubclassOwnerClassDifferent',
 'OriginalOwnerMain','FeatureMain','OriginalOwnerOtherSource','OriginalOwnerOtherFile','OriginalOwnerOtherEra',
 'OriginalDeclarationOrBindingPending','OriginalProgressionPending',
 'UidNotString','UidSegmentCount','UidNameMissing','UidClassMissing','UidSubclassMissing','UidLevelMissing','UidLevelNonInteger','UidLevelBelowMinimum','UidLevelAboveMaximum','UidOther',
 'AmbiguousPhysicalIdentity','AmbiguousProjectedIdentity','AmbiguousOther'
]);
const shapeCode=shape=>'homebrewClassBlockShape'+(shapes.includes(shape)?shape:'UidOther');
function featureUidShape(kind,uid){
 if(typeof uid!=='string')return shapeCode('UidNotString');
 const p=uid.split('|').map(s=>s.trim()),sub=kind==='subclassFeature',level=p[sub?5:3];
 if(p.length<(sub?6:4)||p.length>(sub?8:6))return shapeCode('UidSegmentCount');
 if(!p[0])return shapeCode('UidNameMissing');
 if(!p[1])return shapeCode('UidClassMissing');
 if(sub&&!p[3])return shapeCode('UidSubclassMissing');
 if(!level)return shapeCode('UidLevelMissing');
 const n=Number(level);
 if(!Number.isInteger(n))return shapeCode('UidLevelNonInteger');
 if(n<1)return shapeCode('UidLevelBelowMinimum');
 if(n>20)return shapeCode('UidLevelAboveMaximum');
 return shapeCode('UidOther');
}
function featureOwnerShape(recipient,feature,owner,level){
 if(feature?.kind!=='feature')return shapeCode('TargetKind');
 if(feature.payload.levelGained!==level)return shapeCode('TargetLevel');
 if(feature.payload.classId!==(recipient.kind==='class'?recipient.id:recipient.payload.classId))return shapeCode('ClassOwnerDifferent');
 if(!owner)return shapeCode('SubclassOwnerAbsent');
 if(owner.kind!=='subclass')return shapeCode('SubclassOwnerKind');
 if(owner.payload.classId!==recipient.payload.classId)return shapeCode('SubclassOwnerClassDifferent');
 if(owner.provenance?.origin==='5etools')return shapeCode('OriginalOwnerMain');
 if(feature.provenance?.origin==='5etools')return shapeCode('FeatureMain');
 if([owner,feature].some(i=>i.source?.rulesEra!==recipient.source?.rulesEra))return shapeCode('OriginalOwnerOtherEra');
 if([owner,feature].some(i=>i.source?.id!==recipient.source?.id||i.provenance?.sourceCode!==recipient.provenance?.sourceCode))return shapeCode('OriginalOwnerOtherSource');
 if([owner,feature].some(i=>i.provenance?.path!==recipient.provenance?.path||i.provenance?.blob!==recipient.provenance?.blob))return shapeCode('OriginalOwnerOtherFile');
 return shapeCode('OriginalDeclarationOrBindingPending');
}
function rootCause(code,detail){
 if(code==='homebrewClassEndpointPending')return detail??'homebrewClassEndpointCauseOtherOther';
 return 'homebrewClassClosureRoot'+(Object.hasOwn(rootCodes,code)?rootCodes[code]:'Other');
}
const knownClassDiagnostics=new Set([
 ...Object.values(endpointKinds).flatMap(kind=>[...Object.values(endpointStatuses),'Other'].map(status=>'homebrewClassEndpointCause'+kind+status)),
 'homebrewClassEndpointCauseOtherOther',...Object.values(rootCodes).map(v=>'homebrewClassClosureRoot'+v),'homebrewClassClosureRootOther',
 ...shapes.map(shapeCode)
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
  const cause=rootCause(r.code,r.detail),labels=new Set([cause]);
  if(typeof r.shape==='string'&&r.shape.startsWith('homebrewClassBlockShape')&&knownClassDiagnostics.has(r.shape))labels.add(r.shape);
  causes.set(id,labels);for(const label of labels)queue.push([id,label]);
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
module.exports={endpointCause,closureCauses,knownClassDiagnostics,shapeCode,featureUidShape,featureOwnerShape};
