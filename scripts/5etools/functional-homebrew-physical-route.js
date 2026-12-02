'use strict';
// A recovered root retains its historical unscanned lane. The physical
// review binding, not a rewritten upstream index, authorizes its projection.
const canonicalKinds=new Set(['spell','feat','optionalfeature','item','baseitem','magicvariant','class','subclass','classFeature','subclassFeature','race','subrace','background','condition','monster']);
function isRecoveredPhysicalRoot(r){
 const b=r.homebrewReview;
 return r.origin==='homebrew'&&r.disposition==='included'&&r.lane==='unscannedEntity'&&r.rootArray===true&&Number.isSafeInteger(r.index)&&r.index>=0&&r.attribution==='explicitRecord'&&b?.identityBasis==='unindexedPhysicalDeclaration'&&b.path===r.path&&b.blob===r.blob&&b.activation==='review-required'&&b.distribution==='blocked'&&['homebrew','third-party'].includes(b.classification);
}
const isRecoveredCanonicalRoot=r=>isRecoveredPhysicalRoot(r)&&canonicalKinds.has(r.kind);
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
function isIsolatedPhysicalRoot(r){
 const b=r.homebrewReview;
 return r.origin==='homebrew'&&r.disposition==='included'&&['unscannedEntity','otherCollection'].includes(r.lane)&&r.rootArray===true&&Number.isSafeInteger(r.index)&&r.index>=0&&r.attribution==='explicitRecord'&&b?.identityBasis==='isolatedPhysicalDeclaration'&&b.path===r.path&&b.blob===r.blob&&b.activation==='review-required'&&b.distribution==='blocked'&&['homebrew','third-party'].includes(b.classification);
}
function physicalFallbackCoordinates(plan,emitted){
 return new Set(plan.rows.filter(r=>(isRecoveredCanonicalRoot(r)||isIsolatedPhysicalRoot(r))&&!emitted.has(coordinate(r))).map(coordinate));
}
// Preserve only selected, explicitly bound canonical roots; this does not
// authorize the source, repair identities, or establish mechanical coverage.
function isReviewedCanonicalRoot(r){
 const b=r.homebrewReview;
 return r.origin==='homebrew'&&r.disposition==='included'&&r.lane==='resolverEntity'&&canonicalKinds.has(r.kind)&&r.rootArray===true&&Number.isSafeInteger(r.index)&&r.index>=0&&r.attribution==='explicitRecord'&&b?.path===r.path&&b.blob===r.blob&&b.activation==='review-required'&&b.distribution==='blocked'&&['homebrew','third-party'].includes(b.classification)&&['2014','2024'].includes(b.rulesEra);
}
function canonicalFallbackCoordinates(plan,emitted){
 return new Set(plan.rows.filter(r=>isReviewedCanonicalRoot(r)&&!emitted.has(coordinate(r))).map(coordinate));
}
function reviewFallbackCoordinates(plan,emitted,{physical=false,canonical=false}={}){
 if(!physical&&!canonical)return undefined;
 return new Set([...(physical?physicalFallbackCoordinates(plan,emitted):[]),...(canonical?canonicalFallbackCoordinates(plan,emitted):[])]);
}
module.exports={isRecoveredPhysicalRoot,isRecoveredCanonicalRoot,isIsolatedPhysicalRoot,physicalFallbackCoordinates,isReviewedCanonicalRoot,canonicalFallbackCoordinates,reviewFallbackCoordinates};
