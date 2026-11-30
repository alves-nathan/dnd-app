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
function physicalFallbackCoordinates(plan,emitted){
 return new Set(plan.rows.filter(r=>isRecoveredCanonicalRoot(r)&&!emitted.has(coordinate(r))).map(coordinate));
}
module.exports={isRecoveredPhysicalRoot,isRecoveredCanonicalRoot,physicalFallbackCoordinates};
