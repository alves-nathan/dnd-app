'use strict';
// Deterministic, bounded CI conversion cohort. This never writes a real
// approval or infers a rules edition from dates or source names.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const reasons=new Set(['ambiguousOrMissingDeclaration','mainNamespaceCollision','indexDeclarationMismatch','fileMetadataInvalid']);
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function prepareRehearsalBatch(draft,worksheet,controlIds,{maxSourcesPerEra=24,maxRootRowsPerEra=600}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const sources=new Map(draft.sources.map(s=>[s.id,s])),controls=new Set(controlIds),seen=new Set(),paths=new Set(),byEra={'2014':{eligible:0,selected:0,rootRows:0},'2024':{eligible:0,selected:0,rootRows:0}},identityReasons={},editionCandidates={'2014':0,'2024':0,unknown:0};
 const candidates=[];
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');
  seen.add(c.selectionId);
  if(c.status==='identityPending'){
   for(const reason of new Set(c.reasons))bump(identityReasons,reasons.has(reason)?reason:'other');
   continue;
  }
  assert(c.status==='reviewRequired','functionalRehearsalBatchStatusInvalid');
  const era=['2014','2024'].includes(c.editionCandidate)?c.editionCandidate:'unknown';editionCandidates[era]++;
  if(controls.has(c.selectionId)){paths.add(c.path);continue;}
  // Only uniquely indexed single-source files with explicit edition and no
  // declared external metadata dependencies enter this first expansion.
  if(era==='unknown'||!c.fileMetadataFingerprint||!Array.isArray(c.dependencies)||c.dependencies.length)continue;
  const rootRows=s.observations.resolverRows+s.observations.otherRootRows;
  assert(Number.isSafeInteger(rootRows)&&rootRows>=0,'functionalRehearsalBatchRowsInvalid');
  if(!rootRows||!s.observations.resolverRows)continue;
  byEra[era].eligible++;
  candidates.push({selectionId:c.selectionId,sourceId:c.sourceId,path:c.path,rulesEra:era,rootRows});
 }
 const selected=[];
 for(const c of candidates.sort((a,b)=>cmp(a.selectionId,b.selectionId))){
  const t=byEra[c.rulesEra];
  if(paths.has(c.path)||t.selected>=maxSourcesPerEra||t.rootRows+c.rootRows>maxRootRowsPerEra)continue;
  paths.add(c.path);t.selected++;t.rootRows+=c.rootRows;selected.push(c);
 }
 return {selected,summary:{byEra,identityReasons,editionCandidates,additionalSources:selected.length,maxSourcesPerEra,maxRootRowsPerEra},scope:'disposableConversionBatchOnly',runtimeEligible:false,executable:false};
}
// Expand the disposable regression cohort without replacing the earlier
// standalone controls. A declared Main dependency is only a candidate:
// conversion still verifies the exact selected kind/source and endpoints.
function prepareMainDependencyBatch(draft,worksheet,priorIds,{maxSourcesPerEra=8,maxRootRowsPerEra=200}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
 const sources=new Map(draft.sources.map(s=>[s.id,s])),main=new Map(),brew=new Set(),seen=new Set(),prior=new Set(priorIds),paths=new Set();
 for(const s of draft.sources){
  const code=norm(s.source);if(!code)continue;
  if(s.origin==='homebrew')brew.add(code);
  else if(s.origin==='main'){const list=main.get(code)||[];list.push(s);main.set(code,list);}
 }
 const byEra={'2014':{eligible:0,selected:0,rootRows:0},'2024':{eligible:0,selected:0,rootRows:0}},candidates=[];
 const isMainDependency=d=>{
  const code=norm(d?.code),matches=main.get(code)||[];
  return d?.field==='dependencies'&&typeof d.kind==='string'&&code&&!brew.has(code)&&matches.length===1&&Object.hasOwn(matches[0].coverage??{},d.kind)&&matches[0].coverage[d.kind].observed>0;
 };
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');seen.add(c.selectionId);
  if(prior.has(c.selectionId)){if(c.path)paths.add(c.path);continue;}
  if(c.status!=='reviewRequired'||!Object.hasOwn(byEra,c.editionCandidate)||!c.fileMetadataFingerprint||!Array.isArray(c.dependencies)||!c.dependencies.length||!c.dependencies.every(isMainDependency))continue;
  const rootRows=s.observations.resolverRows+s.observations.otherRootRows;
  assert(Number.isSafeInteger(rootRows)&&rootRows>=0,'functionalRehearsalBatchRowsInvalid');
  if(!s.observations.resolverRows)continue;
  byEra[c.editionCandidate].eligible++;
  candidates.push({selectionId:c.selectionId,sourceId:c.sourceId,path:c.path,rulesEra:c.editionCandidate,rootRows});
 }
 const selected=[];
 for(const c of candidates.sort((a,b)=>cmp(a.selectionId,b.selectionId))){
  const t=byEra[c.rulesEra];
  if(paths.has(c.path)||t.selected>=maxSourcesPerEra||t.rootRows+c.rootRows>maxRootRowsPerEra)continue;
  paths.add(c.path);t.selected++;t.rootRows+=c.rootRows;selected.push(c);
 }
 return {selected,summary:{byEra,additionalSources:selected.length,maxSourcesPerEra,maxRootRowsPerEra},scope:'disposableMainDependencyBatchOnly',runtimeEligible:false,executable:false};
}
// Multi-source files must be reviewed as a group: no implicit attribution
// of shared metadata, no selecting a single declaration from an ambiguous file.
function prepareMultiSourceBatch(draft,worksheet,priorIds,{maxFilesPerEra=4,maxRootRowsPerEra=250}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxFilesPerEra)&&maxFilesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const sources=new Map(draft.sources.map(s=>[s.id,s])),prior=new Set(priorIds),seen=new Set(),groups=new Map(),reserved=new Set();
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');seen.add(c.selectionId);
  if(prior.has(c.selectionId)&&c.path)reserved.add(c.path);
  if(c.status!=='reviewRequired'||!c.path||c.identityBasis||c.fileMetadataFingerprint)continue;
  const list=groups.get(c.path)||[];list.push(c);groups.set(c.path,list);
 }
 const byEra={'2014':{eligibleFiles:0,selectedFiles:0,selectedSources:0,rootRows:0},'2024':{eligibleFiles:0,selectedFiles:0,selectedSources:0,rootRows:0}},selected=[];
 for(const [path,group] of [...groups].sort(([a],[b])=>cmp(a,b))){
  const era=group[0].editionCandidate,count=group[0].fileDeclarationCount;
  // Exact equality to the verified declaration count prevents partial
  // selection when a declaration is missing, collided or not selected.
  if(reserved.has(path)||!Object.hasOwn(byEra,era)||group.length<2||count!==group.length||
     group.some(c=>c.fileDeclarationCount!==count||c.fileIndexCount!==count||c.blob!==group[0].blob||c.editionCandidate!==era||!Array.isArray(c.dependencies)||c.dependencies.length))continue;
  let rootRows=0,resolverRows=0;
  for(const c of group){
   const o=sources.get(c.selectionId).observations;
   assert(Number.isSafeInteger(o.resolverRows)&&o.resolverRows>=0&&Number.isSafeInteger(o.otherRootRows)&&o.otherRootRows>=0,'functionalRehearsalBatchRowsInvalid');
   rootRows+=o.resolverRows+o.otherRootRows;resolverRows+=o.resolverRows;
  }
  if(!resolverRows)continue;
  const t=byEra[era];t.eligibleFiles++;
  if(t.selectedFiles>=maxFilesPerEra||t.rootRows+rootRows>maxRootRowsPerEra)continue;
  t.selectedFiles++;t.selectedSources+=group.length;t.rootRows+=rootRows;
  for(const c of group.sort((a,b)=>cmp(a.selectionId,b.selectionId)))selected.push({selectionId:c.selectionId,sourceId:c.sourceId,path,rulesEra:era});
 }
 return {selected,summary:{byEra,additionalSources:selected.length,maxFilesPerEra,maxRootRowsPerEra},scope:'disposableMultiSourceBatchOnly',runtimeEligible:false,executable:false};
}
// Select dependency-closed file groups as a single bounded unit. This is
// CI review evidence, not a grant, metadata merge, or runtime closure.
function prepareDependencyClosureBatch(draft,worksheet,priorIds,{maxFilesPerEra=6,maxRootRowsPerEra=500,priority='path'}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxFilesPerEra)&&maxFilesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 assert(['path','classWorkload'].includes(priority),'functionalRehearsalBatchBudgetInvalid');
 const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
 const sources=new Map(draft.sources.map(s=>[s.id,s])),registry=new Map(),groups=new Map(),candidates=new Map(),seen=new Set(),prior=new Set(priorIds);
 for(const s of draft.sources){
  const code=norm(s.source);if(!code)continue;
  const list=registry.get(code)||[];list.push(s);registry.set(code,list);
 }
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');seen.add(c.selectionId);
  if(c.status!=='reviewRequired'||!c.path||!['2014','2024'].includes(c.editionCandidate))continue;
  candidates.set(c.selectionId,c);
  const group=groups.get(c.path)||[];group.push(c);groups.set(c.path,group);
 }
 const valid=new Map();
 for(const [path,list] of groups){
  const first=list[0],era=first.editionCandidate,count=first.fileDeclarationCount,physical=first.identityBasis==='unindexedPhysicalDeclaration';
  if(count!==list.length||list.some(c=>c.blob!==first.blob||c.editionCandidate!==era||c.fileDeclarationCount!==count||
      c.fileIndexCount!==(physical?0:count)||c.identityBasis!==first.identityBasis||!Array.isArray(c.dependencies)||digest(c.dependencies)!==digest(first.dependencies)))continue;
  if(physical&&count!==1)continue;
  let rootRows=0,classRows=0;
  for(const c of list){
   const o=sources.get(c.selectionId).observations;
   assert(Number.isSafeInteger(o.resolverRows)&&o.resolverRows>=0&&Number.isSafeInteger(o.otherRootRows)&&o.otherRootRows>=0,'functionalRehearsalBatchRowsInvalid');
   if(!prior.has(c.selectionId)){
    rootRows+=o.resolverRows+o.otherRootRows;
    if(priority==='classWorkload')for(const kind of ['class','subclass','classFeature','subclassFeature']){
     const n=sources.get(c.selectionId).coverage?.[kind]?.observed??0;
     assert(Number.isSafeInteger(n)&&n>=0,'functionalRehearsalBatchRowsInvalid');classRows+=n;
    }
   }
  }
  assert(classRows<=rootRows,'functionalRehearsalBatchRowsInvalid');
  valid.set(path,{path,era,list,rootRows,classRows,dependencies:first.dependencies});
 }
 // The exact declared source and kind must exist. Historical coverage is
 // intentionally conservative for unindexed provider kinds; such edges
 // need later physical-kind evidence, not an inferred match.
 function targets(g){
  const result=new Set();
  for(const d of g.dependencies){
   if(!['dependencies','includes'].includes(d.field)||typeof d.kind!=='string')return null;
   const matches=registry.get(norm(d.code))||[];
   if(matches.length!==1||matches[0].source!==d.code||!(matches[0].coverage?.[d.kind]?.observed>0))return null;
   const s=matches[0];
   if(s.origin==='main')continue;
   const c=candidates.get(s.id),provider=c&&valid.get(c.path);
   if(!provider||provider.era!==g.era)return null;
   if(provider.path!==g.path)result.add(provider.path);
  }
  return [...result].sort(cmp);
 }
 const selected=new Map(),byEra={'2014':{eligibleConsumers:0,selectedConsumers:0,additionalFiles:0,additionalSources:0,rootRows:0},'2024':{eligibleConsumers:0,selectedConsumers:0,additionalFiles:0,additionalSources:0,rootRows:0}},blocked={unresolvedOrCycle:0,budget:0};
 function closure(root){
  const visiting=new Set(),done=new Set(),ordered=[];
  function visit(path){
   if(done.has(path))return true;
   if(visiting.has(path)||visiting.size>=32)return false;
   const g=valid.get(path),deps=targets(g);
   if(!deps)return false;
   visiting.add(path);
   for(const p of deps)if(!visit(p))return false;
   visiting.delete(path);done.add(path);ordered.push(g);return true;
  }
  return visit(root.path)?ordered:null;
 }
 for(const g of [...valid.values()].sort((a,b)=>(priority==='classWorkload'?b.classRows-a.classRows||b.rootRows-a.rootRows:0)||cmp(a.path,b.path))){
  if(!g.dependencies.length||g.list.every(c=>prior.has(c.selectionId)||selected.has(c.selectionId)))continue;
  const closed=closure(g);
  if(!closed){blocked.unresolvedOrCycle++;continue;}
  const t=byEra[g.era];t.eligibleConsumers++;
  const fresh=closed.filter(f=>f.list.some(c=>!prior.has(c.selectionId)&&!selected.has(c.selectionId)));
  const newRows=fresh.reduce((n,f)=>n+f.list.filter(c=>!prior.has(c.selectionId)&&!selected.has(c.selectionId)).reduce((m,c)=>{const o=sources.get(c.selectionId).observations;return m+o.resolverRows+o.otherRootRows;},0),0);
  if(t.additionalFiles+fresh.length>maxFilesPerEra||t.rootRows+newRows>maxRootRowsPerEra){blocked.budget++;continue;}
  t.selectedConsumers++;t.additionalFiles+=fresh.length;t.rootRows+=newRows;
  for(const f of fresh)for(const c of f.list.sort((a,b)=>cmp(a.selectionId,b.selectionId))){
   if(prior.has(c.selectionId)||selected.has(c.selectionId))continue;
   selected.set(c.selectionId,{selectionId:c.selectionId,sourceId:c.sourceId,path:f.path,rulesEra:f.era});t.additionalSources++;
  }
 }
 return {selected:[...selected.values()],summary:{byEra,blocked,additionalSources:selected.size,maxFilesPerEra,maxRootRowsPerEra},scope:'disposableDependencyClosureBatchOnly',runtimeEligible:false,executable:false};
}
// Preserve prior cohorts, but add missing declarations only when the whole
// partially indexed file is eligible. No inferred approval of dependencies.
function preparePartialIndexBatch(draft,worksheet,priorIds,{maxFilesPerEra=4,maxRootRowsPerEra=250}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxFilesPerEra)&&maxFilesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const sources=new Map(draft.sources.map(s=>[s.id,s])),prior=new Set(priorIds),seen=new Set(),groups=new Map();
 const byEra={'2014':{eligibleFiles:0,selectedFiles:0,selectedSources:0,recoveredSources:0,rootRows:0},'2024':{eligibleFiles:0,selectedFiles:0,selectedSources:0,recoveredSources:0,rootRows:0}};
 const blocked={incompleteOrInconsistent:0,dependencies:0,edition:0,budget:0};
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');seen.add(c.selectionId);
  if(c.status!=='reviewRequired'||!c.path)continue;
  const group=groups.get(c.path)||[];group.push(c);groups.set(c.path,group);
 }
 const selected=[];let recoveredCandidates=0;
 for(const [path,group] of [...groups].sort(([a],[b])=>cmp(a,b))){
  const recovered=group.filter(c=>c.identityBasis==='partiallyIndexedPhysicalDeclaration');
  if(!recovered.length)continue;
  recoveredCandidates+=recovered.length;
  const first=group[0],count=first.fileDeclarationCount,indexed=first.fileIndexCount,era=first.editionCandidate;
  if(!Number.isSafeInteger(indexed)||indexed<1||indexed>=count||count!==group.length||recovered.length!==count-indexed||
     new Set(group.map(c=>c.declarationIndex)).size!==count||
     group.some(c=>!Number.isSafeInteger(c.declarationIndex)||c.declarationIndex<0||c.declarationIndex>=count||c.fileDeclarationCount!==count||c.fileIndexCount!==indexed||c.blob!==first.blob||c.editionCandidate!==era||c.fileMetadataFingerprint||c.identityBasis&&c.identityBasis!=='partiallyIndexedPhysicalDeclaration')){
   blocked.incompleteOrInconsistent++;continue;
  }
  if(!Object.hasOwn(byEra,era)){blocked.edition++;continue;}
  if(group.some(c=>!Array.isArray(c.dependencies)||c.dependencies.length)){blocked.dependencies++;continue;}
  const fresh=group.filter(c=>!prior.has(c.selectionId));
  if(!fresh.length)continue;
  let rows=0,resolverRows=0;
  for(const c of fresh){
   const o=sources.get(c.selectionId).observations;
   assert(Number.isSafeInteger(o.resolverRows)&&o.resolverRows>=0&&Number.isSafeInteger(o.otherRootRows)&&o.otherRootRows>=0,'functionalRehearsalBatchRowsInvalid');
   rows+=o.resolverRows+o.otherRootRows;resolverRows+=o.resolverRows;
  }
  if(!resolverRows){blocked.incompleteOrInconsistent++;continue;}
  const stats=byEra[era];stats.eligibleFiles++;
  if(stats.selectedFiles>=maxFilesPerEra||stats.rootRows+rows>maxRootRowsPerEra){blocked.budget++;continue;}
  stats.selectedFiles++;stats.selectedSources+=fresh.length;stats.rootRows+=rows;
  stats.recoveredSources+=fresh.filter(c=>c.identityBasis==='partiallyIndexedPhysicalDeclaration').length;
  for(const c of fresh.sort((a,b)=>cmp(a.selectionId,b.selectionId)))selected.push({selectionId:c.selectionId,sourceId:c.sourceId,path,rulesEra:era});
 }
 return {selected,summary:{recoveredCandidates,byEra,blocked,additionalSources:selected.length,maxFilesPerEra,maxRootRowsPerEra},scope:'disposablePartialIndexBatchOnly',runtimeEligible:false,executable:false};
}
// Expand the measured largest pending family without replacing previous
// regression sources. Only independently reviewable, single-source files
// with explicit edition and no metadata dependencies are eligible.
function prepareFamilyScaleBatch(draft,worksheet,priorIds,kinds,family,{maxSourcesPerEra=32,maxRootRowsPerEra=2000}={}){
 const {fingerprint,...body}=worksheet;
 assert(worksheet.schemaVersion==='dnd-upstream-functional-review-worksheet.v1'&&worksheet.corpusFingerprint===draft.fingerprint&&digest(worksheet.commits)===digest(draft.commits)&&digest(body)===fingerprint&&worksheet.executable===false,'functionalRehearsalBatchBindingMismatch');
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const prior=new Set(priorIds),sources=new Map(draft.sources.map(s=>[s.id,s])),seen=new Set(),reserved=new Set(),candidates=[];
 const byEra={'2014':{eligible:0,eligibleFamilyRows:0,selected:0,rootRows:0,familyRows:0,budgetBlocked:0},'2024':{eligible:0,eligibleFamilyRows:0,selected:0,rootRows:0,familyRows:0,budgetBlocked:0}};
 for(const c of worksheet.candidates){
  const s=sources.get(c.selectionId);
  assert(s?.origin==='homebrew'&&s.source!==null&&!seen.has(c.selectionId),'functionalRehearsalBatchSourceMismatch');seen.add(c.selectionId);
  if(prior.has(c.selectionId)){if(c.path)reserved.add(c.path);continue;}
  if(c.status!=='reviewRequired'||!Object.hasOwn(byEra,c.editionCandidate)||!c.path||!c.fileMetadataFingerprint||c.identityBasis||!Array.isArray(c.dependencies)||c.dependencies.length)continue;
  const o=s.observations;
  assert(Number.isSafeInteger(o.resolverRows)&&o.resolverRows>=0&&Number.isSafeInteger(o.otherRootRows)&&o.otherRootRows>=0,'functionalRehearsalBatchRowsInvalid');
  const rootRows=o.resolverRows+o.otherRootRows;
  let familyRows=0;
  for(const k of kinds){
   const n=s.coverage?.[k]?.observed??0;
   assert(Number.isSafeInteger(n)&&n>=0,'functionalRehearsalBatchRowsInvalid');familyRows+=n;
  }
  assert(familyRows<=o.resolverRows,'functionalRehearsalBatchRowsInvalid');
  if(!familyRows)continue;
  const t=byEra[c.editionCandidate];t.eligible++;t.eligibleFamilyRows+=familyRows;
  candidates.push({selectionId:c.selectionId,sourceId:c.sourceId,path:c.path,rulesEra:c.editionCandidate,rootRows,familyRows});
 }
 const selected=[];
 // Prefer the largest real family workloads, then deterministic tie breaks.
 for(const c of candidates.sort((a,b)=>b.familyRows-a.familyRows||a.rootRows-b.rootRows||cmp(a.selectionId,b.selectionId))){
  const t=byEra[c.rulesEra];
  if(reserved.has(c.path))continue;
  if(t.selected>=maxSourcesPerEra||t.rootRows+c.rootRows>maxRootRowsPerEra){t.budgetBlocked++;continue;}
  reserved.add(c.path);selected.push(c);t.selected++;t.rootRows+=c.rootRows;t.familyRows+=c.familyRows;
 }
 return {selected,summary:{byEra,additionalSources:selected.length,maxSourcesPerEra,maxRootRowsPerEra},scope:'disposable'+family+'ScaleBatchOnly',runtimeEligible:false,executable:false};
}
// Preserve the public class cohort API and its aggregate field names.
function prepareClassScaleBatch(draft,worksheet,priorIds,options){
 const r=prepareFamilyScaleBatch(draft,worksheet,priorIds,['class','subclass','classFeature','subclassFeature'],'Class',options);
 const selected=r.selected.map(({familyRows,...v})=>({...v,classRows:familyRows}));
 const byEra=Object.fromEntries(Object.entries(r.summary.byEra).map(([era,{eligibleFamilyRows,familyRows,...v}])=>[era,{...v,eligibleClassRows:eligibleFamilyRows,classRows:familyRows}]));
 return {...r,selected,summary:{...r.summary,byEra}};
}
function prepareCreatureScaleBatch(draft,worksheet,priorIds,options){
 return prepareFamilyScaleBatch(draft,worksheet,priorIds,['monster'],'Creature',options);
}
function prepareItemScaleBatch(draft,worksheet,priorIds,options){
 return prepareFamilyScaleBatch(draft,worksheet,priorIds,['item','baseitem','magicvariant'],'Item',options);
}
// Split the next scale workload across two families without doubling the
// previous milestone's root budget. Reserve complete files between families.
function prepareFeatureSpellScaleBatch(draft,worksheet,priorIds,{maxSourcesPerEra=32,maxRootRowsPerEra=2000}={}){
 assert(Number.isSafeInteger(maxSourcesPerEra)&&maxSourcesPerEra>=0&&Number.isSafeInteger(maxRootRowsPerEra)&&maxRootRowsPerEra>=0,'functionalRehearsalBatchBudgetInvalid');
 const featureOptions={maxSourcesPerEra:Math.ceil(maxSourcesPerEra/2),maxRootRowsPerEra:Math.ceil(maxRootRowsPerEra/2)};
 const spellOptions={maxSourcesPerEra:Math.floor(maxSourcesPerEra/2),maxRootRowsPerEra:Math.floor(maxRootRowsPerEra/2)};
 const prior=new Set(priorIds);
 const features=prepareFamilyScaleBatch(draft,worksheet,prior,['feat','optionalfeature'],'Feature',featureOptions);
 const spells=prepareFamilyScaleBatch(draft,worksheet,new Set([...prior,...features.selected.map(c=>c.selectionId)]),['spell'],'Spell',spellOptions);
 const selected=[...features.selected,...spells.selected];
 const byEra=Object.fromEntries(['2014','2024'].map(era=>{
  const f=features.summary.byEra[era],s=spells.summary.byEra[era];
  return [era,{selected:f.selected+s.selected,rootRows:f.rootRows+s.rootRows,featureRows:f.familyRows,spellRows:s.familyRows}];
 }));
 assert(new Set(selected.map(c=>c.selectionId)).size===selected.length&&new Set(selected.map(c=>c.path)).size===selected.length&&Object.values(byEra).every(t=>t.selected<=maxSourcesPerEra&&t.rootRows<=maxRootRowsPerEra),'functionalRehearsalBatchBudgetInvalid');
 return {selected,summary:{byEra,features:features.summary,spells:spells.summary,additionalSources:selected.length,maxSourcesPerEra,maxRootRowsPerEra},scope:'disposableFeatureSpellScaleBatchOnly',runtimeEligible:false,executable:false};
}
module.exports={prepareRehearsalBatch,prepareMainDependencyBatch,prepareMultiSourceBatch,prepareDependencyClosureBatch,preparePartialIndexBatch,prepareClassScaleBatch,prepareCreatureScaleBatch,prepareItemScaleBatch,prepareFeatureSpellScaleBatch};
