'use strict';
// Compact private decision guide. Evidence remains in the complete sealed
// worksheet; representative occurrences are navigation aids, not resolution.
const {digest}=require('./integrated-review');
const assert=(ok,code='functionalIdentityGuideBindingMismatch')=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const sealed=r=>{const {fingerprint,...body}=r;return digest(body)===fingerprint;};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const clone=v=>JSON.parse(JSON.stringify(v));
const routes=['selectedRootIdentityReview','namespaceCollisionReview','literalDeclarationReview','brewReferenceEvidenceReview','otherReferenceEvidenceReview','unobservedInCoveredChannelsReview'];
const channels=new Set(['structuredSourceField','metadataSourceList','metadataSourceMapKey','metadataSourceMapValue','explicitInlineSource','explicitStructuredUidSource']);
function buildIdentityDecisionGuide(identity,prepared){
 const w=prepared.worksheet,t=prepared.decisionsTemplate;
 assert(sealed(identity)&&sealed(w)&&identity.schemaVersion==='dnd-upstream-source-identity-evidence.v1'&&w.schemaVersion==='dnd-upstream-identity-reference-review.v1'&&w.bindings.identityEvidence===identity.fingerprint&&w.bindings.inputPlan===identity.bindings.inputPlan&&digest(w.commits)===digest(identity.commits)&&identity.approval===false&&w.absenceEstablished===false&&w.runtimeEligible===false&&t.schemaVersion==='dnd-upstream-identity-reference-decisions.v1'&&t.worksheetFingerprint===w.fingerprint);
 const evidence=new Map(identity.records.map(r=>[r.selectionId,r])),templates=new Map(t.decisions.map(d=>[d.selectionId,d]));
 assert(evidence.size===identity.records.length&&templates.size===t.decisions.length&&w.records.length===evidence.size&&templates.size===evidence.size&&w.summary.sources===evidence.size);
 const seen=new Set(),cases=[],summary={sources:0,occurrences:0,witnesses:0,selectedRoots:0,byRoute:{},sourcesWithOccurrences:0,decisionsRequired:0};
 for(const r of w.records){
  const e=evidence.get(r.selectionId),d=templates.get(r.selectionId);
  assert(!seen.has(r.selectionId)&&e&&d&&sealed(e)&&sealed(r)&&r.identityFingerprint===e.fingerprint&&r.selectedRows===e.selectedRows.length&&r.identityEstablished===false&&r.approval===false&&e.approval===false&&routes.includes(r.route)&&d.recordFingerprint===r.fingerprint&&d.disposition===null&&d.reviewer===''&&d.reason===''&&digest(r.allowedDispositions)===digest(['keepPending','retainUnresolvedEvidence']));
  seen.add(r.selectionId);
  const groups=new Map();
  for(const o of r.occurrences){
   assert(['main','homebrew'].includes(o.origin)&&['included','excluded','sourcePending','sharedSupportPending'].includes(o.disposition)&&channels.has(o.channel)&&['exactLiteral','normalizedCandidate'].includes(o.match));
   const key=JSON.stringify([o.origin,o.disposition,o.channel,o.match]);
   let g=groups.get(key);
   if(!g){g={origin:o.origin,disposition:o.disposition,channel:o.channel,match:o.match,count:0,witness:clone(o),witnessFingerprint:digest(o)};groups.set(key,g);}
   g.count++;
  }
  const occurrences=[...groups.entries()].sort(([a],[b])=>cmp(a,b)).map(([,g])=>g);
  assert(occurrences.reduce((n,g)=>n+g.count,0)===r.occurrences.length);
  const body={selectionId:r.selectionId,route:r.route,identityFingerprint:e.fingerprint,recordFingerprint:r.fingerprint,reasons:clone(e.reasons??[]),indexEntries:clone(e.indexEntries??[]),declarations:clone(e.declarations??[]),mainNamespaceCandidates:clone(e.mainNamespaceCandidates??[]),brewNamespaceCandidates:clone(e.brewNamespaceCandidates??[]),selectedRows:r.selectedRows,occurrenceCount:r.occurrences.length,occurrenceGroups:occurrences,representativeOnly:true,decision:clone(d),identityEstablished:false,approval:false,runtimeEligible:false};
  cases.push(seal(body));summary.sources++;summary.occurrences+=r.occurrences.length;summary.witnesses+=occurrences.length;summary.selectedRoots+=r.selectedRows;summary.byRoute[r.route]=(summary.byRoute[r.route]||0)+1;summary.sourcesWithOccurrences+=Number(r.occurrences.length>0);summary.decisionsRequired++;
 }
 assert(summary.occurrences===w.summary.occurrences&&summary.sourcesWithOccurrences===w.summary.withOccurrences&&summary.selectedRoots===identity.summary.selectedRows&&digest(summary.byRoute)===digest(w.summary.sourceReviewRoutes));
 cases.sort((a,b)=>routes.indexOf(a.route)-routes.indexOf(b.route)||b.selectedRows-a.selectedRows||b.occurrenceCount-a.occurrenceCount||cmp(a.selectionId,b.selectionId));
 return seal({schemaVersion:'dnd-upstream-identity-decision-guide.v1',bindings:{identity:identity.fingerprint,worksheet:w.fingerprint,inputPlan:w.bindings.inputPlan,manifest:w.bindings.manifest},summary,cases,decisionsTemplate:clone(t),coverage:'representativeNavigationOnly',absenceEstablished:false,identityEstablished:false,approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildIdentityDecisionGuide};
