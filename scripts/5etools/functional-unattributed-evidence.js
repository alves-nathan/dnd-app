'use strict';
// Private attribution evidence only. No source assignment or selection.
const {digest}=require('./integrated-review');
const {buildAttributionWorksheet}=require('./functional-attribution-worksheet');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const {readPendingValue}=require('./functional-pending-materialization');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function residualFamily(r){
 if(r.origin==='homebrew'&&r.path.startsWith('_generated/')){
  const families={'_generated/index-sources.json':'brewSourceIndex','_generated/index-props.json':'brewPropertyIndex','_generated/index-meta.json':'brewMetadataIndex','_generated/index-timestamps.json':'brewTimestampIndex','_generated/index-adventure-book-ids.json':'brewPublicationIndex'};
  return Object.hasOwn(families,r.path)?families[r.path]:'brewOtherGenerated';
 }
 if(r.kind==='_meta')return 'fileMetadata';
 if(r.lane==='publicationSection'||r.lane==='publicationIndex')return 'publication';
 if(r.lane==='resolverEntity'||r.lane==='unscannedEntity')return 'entity';
 if(r.lane==='supportMetadata'||r.lane==='supportValue')return 'otherSupport';
 return 'otherCollection';
}
// Public aggregate diagnostics use fixed labels only: never expose arbitrary
// filenames, source codes, metadata keys or raw values in CI output.
const mainPaths=new Map([
 ['data/generated/gendata-nav-adventure-book-index.json','navigationIndex'],
 ['data/generated/gendata-variantrules.json','variantRulesIndex'],
 ['data/generated/gendata-tag-redirects.json','tagRedirectIndex'],
 ['data/generated/gendata-spell-source-lookup.json','spellAccessIndex'],
 ['data/spells/sources.json','spellSourceIndex'],
 ['data/makebrew-creature.json','creatureBuilder'],
 ['data/makecards.json','cardBuilder'],
 ['data/encounterbuilder.json','encounterBuilder'],
 ['data/life.json','life'],
 ['data/loot.json','loot'],
 ['data/magicvariants.json','magicVariants'],
 ['data/items-base.json','baseItems'],
 ['data/items.json','items'],
 ['data/races.json','races'],
 ['data/renderdemo.json','renderDemo']
]);
const metadataKeys=['sources','dependencies','internalCopies','otherSources','includes','edition','dateAdded','dateLastModified','status','dateLastModifiedHash','required','optional','_dateLastModified','n','a','e','s','p'];
function pathFamily(r){
 if(r.origin==='homebrew')return r.path.startsWith('_generated/')?'generated':'content';
 if(mainPaths.has(r.path))return mainPaths.get(r.path);
 for(const dir of ['bestiary','class','spells','generated','book','adventure'])if(r.path.startsWith('data/'+dir+'/'))return dir;
 return r.path.startsWith('data/foundry-')?'foundry':r.path.startsWith('data/fluff-')?'fluff':'otherMain';
}
function valueShape(v){
 if(v===null)return 'null';
 if(Array.isArray(v))return 'array';
 if(typeof v==='object')return Object.keys(v).length?'object':'emptyObject';
 return typeof v;
}
function residualSignature(r,value){
 const shape=valueShape(value),metadata=r.kind==='_meta'||residualFamily(r)==='brewMetadataIndex';
 const keys=metadata&&shape==='object'?Object.keys(value):[];
 const known=metadataKeys.filter(k=>keys.includes(k)).map(k=>k+':'+valueShape(value[k]));
 if(keys.some(k=>!metadataKeys.includes(k)))known.push('other');
 return JSON.stringify([r.origin,residualFamily(r),pathFamily(r),shape,known]);
}
// Further distinguish root support keys, without publishing arbitrary
// homebrew author-defined keys, file names or content.
const knownRootSupportKeys=new Set(['$schema','_schema','_comment','_comments','comment','comments','name','source','sources','edition','version','description','type','id','dateAdded','dateLastModified','_meta','_copy','_mod','_versions','data','entries','isHomebrew','isSRD','srd','basicRules','page','otherSources','dependencies','internalCopies','includes','status','url','author','authors','license','tags']);
function brewResidualRootSignature(r,value){
 const kind=knownRootSupportKeys.has(r.kind)?r.kind:'other';
 const dir=r.path.split('/')[0];
 const knownDir=['spell','creature','monster','class','subclass','race','background','feat','item','adventure','book','optionalfeature','table','variantrule','collection','condition','object','vehicle','psionic','reward','deity','language','trap','hazard','action','charoption'].includes(dir)?dir:'other';
 return JSON.stringify([knownDir,kind,r.lane==='supportMetadata'?'metadata':r.lane==='supportValue'?'value':'other',valueShape(value)]);
}
function buildAttributionEvidenceAndResidual(plan,manifest,snapshots,worksheet){
 const rebuilt=buildAttributionWorksheet(plan,manifest);
 if(worksheet)assert(digest(worksheet)===digest(rebuilt),'functionalUnattributedWorksheetMismatch');
 const pending=new Map(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 for(const group of rebuilt.candidates)for(const row of group.rows){
  assert(!pending.has(row.coordinate),'functionalUnattributedCoverageMismatch');
  pending.set(row.coordinate,{row,group});
 }
 let brewResidualRootCount=0;
 const records=[],byOrigin={},byStatus={},byContext={},byClassification={},residualByFamily={},residualByStructure={},brewResidualRoot={};
 const residualRows=[];
 let lastFile,json;
 for(const r of plan.rows){
  const coordinate=coord(r),match=pending.get(coordinate);
  if(!match)continue;
  const {row,group}=match,l=ledger.get(coordinate);
  assert(r.sourceId===JSON.stringify([r.origin,null])&&['sourcePending','sharedSupportPending'].includes(r.disposition)&&l?.status===r.disposition&&l.sourceId===r.sourceId&&!l.outputs.length&&!l.referenceOutput&&row.inputFingerprint===r.valueFingerprint&&row.rootArray===r.rootArray&&group.blob===r.blob,'functionalUnattributedLedgerMismatch');
  const snapshot=snapshots[r.origin],fileKey=JSON.stringify([r.origin,r.path]);
  const value=readPendingValue(r,snapshot,plan.commits[r.origin],()=>{
   if(fileKey!==lastFile){json=snapshot.readJson(r.path);lastFile=fileKey;}
   return json;
  });
  const category=classifyNeutralSupport(r,value,snapshot),classification=category?'classifiedNeutralSupport':'unclassifiedAttributionEvidence';
  records.push({coordinate,origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,status:r.disposition,attribution:r.attribution,groupId:group.groupId,context:group.context,classification,...(category?{category}:{}),value,ownership:'notEstablished',selected:false,approval:false,runtimeEligible:false,executable:false});
  if(!category){
   bump(residualByFamily,residualFamily(r));bump(residualByStructure,residualSignature(r,value));
   if(r.origin==='homebrew'&&residualFamily(r)==='otherSupport'){brewResidualRootCount++;bump(brewResidualRoot,brewResidualRootSignature(r,value));}
   residualRows.push({coordinate,origin:r.origin,path:r.path,blob:r.blob,kind:r.kind,index:r.index,rootArray:r.rootArray,lane:r.lane,sourceId:r.sourceId,status:r.disposition,attribution:r.attribution,inputFingerprint:r.valueFingerprint,groupId:group.groupId,context:group.context,neighboringSources:group.neighboringSources,value,classification:'unclassifiedAttributionEvidence',allowedActions:['keepPending','inspectStructure','seekAttributionEvidence'],decision:null,ownership:'notEstablished',approval:false,runtimeEligible:false,executable:false});
  }
  bump(byOrigin,r.origin);bump(byStatus,r.disposition);bump(byContext,group.context);bump(byClassification,classification);
  pending.delete(coordinate);
 }
 assert(!pending.size&&records.length===rebuilt.summary.rows&&(byStatus.sourcePending||0)===rebuilt.summary.unattributedPending&&(byStatus.sharedSupportPending||0)===rebuilt.summary.sharedSupport,'functionalUnattributedCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 assert(Object.values(residualByStructure).reduce((n,v)=>n+v,0)===(byClassification.unclassifiedAttributionEvidence||0),'functionalUnattributedResidualCoverageMismatch');
 assert(Object.values(brewResidualRoot).reduce((n,v)=>n+v,0)===brewResidualRootCount,'functionalUnattributedBrewResidualCoverageMismatch');
 const summary={rows:records.length,byOrigin,byStatus,byContext,byClassification,residualByFamily,residualByStructure,brewResidualRoot,namedPending:rebuilt.summary.namedPending,ownership:'notEstablished',selected:false,approval:false,runtimeEligible:false,executable:false};
 const body={schemaVersion:'dnd-upstream-unattributed-private-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,worksheet:rebuilt.fingerprint},summary,records,scope:'privateAttributionEvidenceOnly',ownership:'notEstablished',complete:false,runtimeEligible:false,executable:false};
 const evidence={...body,fingerprint:digest(body)};
 residualRows.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 const residualCount=byClassification.unclassifiedAttributionEvidence||0;
 assert(residualRows.length===residualCount&&new Set(residualRows.map(r=>r.coordinate)).size===residualCount,'functionalResidualReviewCoverageMismatch');
 const residualSummary={observedPending:records.length,classified:records.length-residualCount,residual:residualCount,byFamily:residualByFamily,byStructure:residualByStructure,brewRoot:brewResidualRoot,decisionsRecorded:0};
 const residualBody={schemaVersion:'dnd-upstream-functional-residual-review.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,worksheet:rebuilt.fingerprint,unattributedEvidence:evidence.fingerprint},summary:residualSummary,records:residualRows,scope:'privateResidualReviewOnly',ownership:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false};
 return {evidence,residualReview:{...residualBody,fingerprint:digest(residualBody)}};
}
function buildUnattributedEvidence(plan,manifest,snapshots,worksheet){
 return buildAttributionEvidenceAndResidual(plan,manifest,snapshots,worksheet).evidence;
}
module.exports={buildUnattributedEvidence,buildAttributionEvidenceAndResidual};
