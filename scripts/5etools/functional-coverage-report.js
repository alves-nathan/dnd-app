'use strict';
// Full denominator, never count only emitted variants. Source identifiers
// remain in the private manifest; public summaries use fixed family names.
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const families=new Map(Object.entries({
 spell:'spells',monster:'creatures',baseitem:'items',item:'items',magicvariant:'items',
 feat:'features',optionalfeature:'features',class:'classes',subclass:'classes',classFeature:'classes',subclassFeature:'classes',
 race:'origins',subrace:'origins',background:'origins',condition:'conditions',
 itemProperty:'definitions',itemType:'definitions',itemMastery:'definitions',language:'definitions',skill:'definitions',sense:'definitions',legendaryGroup:'definitions'
}));
const statuses=new Set(['excluded','sourcePending','sharedSupportPending','convertedReview','partialReview','conversionPending','homebrewPending','auxiliaryPending','validationBlocked','consultationReview','definitionSupportReview','mechanicalReferencePending']);
const empty=()=>({observed:0,selected:0,approved:0,mechanicalOutputs:0,referenceOutputs:0,byStatus:{}});
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function family(row){
 if(row.lane==='supportMetadata'||row.lane==='supportValue')return 'metadata';
 if(row.lane==='publicationSection'||row.lane==='publicationIndex')return 'publications';
 if(row.lane==='resolverEntity'||row.lane==='unscannedEntity')return families.get(row.kind)||'otherEntities';
 return 'otherCollections';
}
function buildCoverage(plan,ledger,counts){
 const byFamily={main:{},homebrew:{}},sources=new Map(),inputs=new Map(plan.rows.map(r=>[JSON.stringify([r.origin,r.path,r.kind,r.index]),r]));
 assert(inputs.size===plan.rows.length&&ledger.length===inputs.size,'functionalCoverageDenominatorMismatch');
 const seen=new Set();let observed=0,selected=0,mechanicalOutputs=0,referenceOutputs=0;
 for(const l of ledger){
  const r=inputs.get(l.coordinate);
  assert(r&&!seen.has(l.coordinate)&&r.sourceId===l.sourceId&&r.valueFingerprint===l.inputFingerprint&&statuses.has(l.status),'functionalCoverageLedgerMismatch');
  seen.add(l.coordinate);
  const group=family(r),source=sources.get(r.sourceId)||{sourceId:r.sourceId,origin:r.origin,totals:empty(),byFamily:{}};
  sources.set(r.sourceId,source);
  const included=r.disposition==='included',approved=included&&r.origin==='homebrew'&&!!r.homebrewReview;
  assert(included===!['excluded','sourcePending','sharedSupportPending'].includes(l.status),'functionalCoverageSelectionMismatch');
  for(const t of [byFamily[r.origin][group]??=empty(),source.totals,source.byFamily[group]??=empty()]){
   t.observed++;if(included)t.selected++;if(approved)t.approved++;
   t.mechanicalOutputs+=l.outputs.length;t.referenceOutputs+=l.referenceOutput?1:0;bump(t.byStatus,l.status);
  }
  observed++;if(included)selected++;mechanicalOutputs+=l.outputs.length;referenceOutputs+=l.referenceOutput?1:0;
 }
 assert(observed===plan.rows.length&&selected===counts.selected&&mechanicalOutputs===counts.emittedItems&&referenceOutputs===counts.referenceRecords,'functionalCoverageDenominatorMismatch');
 return {observed,selected,mechanicalOutputs,referenceOutputs,byFamily,bySource:[...sources.values()].sort((a,b)=>a.sourceId<b.sourceId?-1:a.sourceId>b.sourceId?1:0),complete:false,runtimeEligible:false};
}
module.exports={buildCoverage,family};
