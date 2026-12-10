const {prepareReview,applyReview,privateOutput}=require('../../scripts/5etools/functional-homebrew-review-workflow');
const {digest}=require('../../scripts/5etools/integrated-review');
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
function fixture(){
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)},file='spell/fixture.json',blob='d'.repeat(40);
 const data:Record<string,any>={'_generated/index-sources.json':{FIX:file},[file]:{_meta:{sources:[{json:'FIX',full:'Private Fixture'}],edition:'one'},spell:[{name:'Fixture',source:'FIX'}]}};
 const snapshot={commit:commits.homebrew,files:new Map(Object.keys(data).map(k=>[k,blob])),readJson:(p:string)=>data[p]};
 const inventory={commits:{main:commits.main,homebrew:commits.homebrew},sources:[{origin:'main',code:'PHB'}]};
 const id=JSON.stringify(['homebrew','FIX']),body={schemaVersion:'dnd-upstream-functional-corpus.v1',commits,bindings:{inventory:digest(inventory)},sources:[{id,origin:'homebrew',source:'FIX'}],scope:'privateScopeDraft',executable:false};
 const draft={...body,fingerprint:digest(body)},selection={schemaVersion:'dnd-upstream-functional-source-selection.v1',corpusFingerprint:draft.fingerprint,decisions:[{sourceId:id,disposition:'include',reason:'fixture'}]};
 return {snapshot,inventory,draft,selection,data,file};
}
test('worksheet never approves by default, binds explicit approval and rejects stale or duplicate decisions',()=>{
 const f=fixture(),args=[f.snapshot,f.inventory,f.draft,f.selection],{worksheet,decisionsTemplate}=prepareReview(...args);
 expect(worksheet.counts).toEqual({selected:1,reviewRequired:1,identityPending:0});
 expect(decisionsTemplate.decisions[0]).toMatchObject({approved:false,classification:null,rulesEra:null});
 expect(applyReview(...args,worksheet,decisionsTemplate).selection.homebrewReviewDecisions).toEqual([]);
 const decision={...decisionsTemplate.decisions[0],approved:true,reviewer:'fixture',evidence:'fixture',classification:'third-party',rulesEra:'2024'};
 const doc={...decisionsTemplate,decisions:[decision]},result=applyReview(...args,worksheet,doc);
 expect(result.selection.homebrewReviewDecisions).toEqual([decision]);
 expect(result.reviewSummary).toMatchObject({approved:1,awaitingReview:0,executable:false});
 expect(JSON.stringify(result.reviewSummary)).not.toContain('Private Fixture');
 expect(()=>applyReview(...args,worksheet,{...doc,decisions:[decision,decision]})).toThrow('functionalReviewDecisionBindingMismatch');
 expect(()=>applyReview(...args,worksheet,{...doc,decisions:[{...decision,fingerprint:'stale'}]})).toThrow('functionalReviewDecisionBindingMismatch');
 expect(()=>applyReview(...args,worksheet,{...doc,decisions:[{...decision,reviewer:''}]})).toThrow('functionalHomebrewReviewNotAuthorized');
 f.data[f.file]._meta.sources[0].full='Changed';
 expect(()=>applyReview(...args,worksheet,doc)).toThrow('functionalReviewWorksheetStale');
});
test('readiness derives the same worksheet and bindings with one fresh source inspection',()=>{
 const f=fixture(),{prepareReviewReadinessInputs}=require('../../scripts/5etools/functional-homebrew-review-workflow');
 const {selectFunctionalCorpus}=require('../../scripts/5etools/functional-corpus');
 const {buildHomebrewReviewBindings}=require('../../scripts/5etools/functional-homebrew-review');
 const {decisionsTemplate}=prepareReview(f.snapshot,f.inventory,f.draft,f.selection);
 const decision={...decisionsTemplate.decisions[0],approved:true,reviewer:'fixture',evidence:'fixture',classification:'third-party',rulesEra:'2024'};
 const selection={...f.selection,homebrewReviewDecisions:[decision]},args=[f.snapshot,f.inventory,f.draft,selection];
 const scope=selectFunctionalCorpus(f.draft,selection),{worksheet}=prepareReview(...args);
 const decisions=new Map(scope.sources.map((s:any)=>[s.id,s.decision?.disposition??null]));
 const bindings=buildHomebrewReviewBindings(f.snapshot,f.inventory,f.draft.commits,decisions,[decision]);
 const read=f.snapshot.readJson,spy=jest.spyOn(f.snapshot,'readJson').mockImplementation(read);
 prepareReview(...args);buildHomebrewReviewBindings(f.snapshot,f.inventory,f.draft.commits,decisions,[decision]);
 const separateReads=spy.mock.calls.length;spy.mockClear();
 expect(prepareReviewReadinessInputs(...args)).toEqual({scope,worksheet,bindings});
 expect(spy.mock.calls.length).toBeLessThan(separateReads);
 spy.mockRestore();
 expect(()=>prepareReviewReadinessInputs(f.snapshot,f.inventory,f.draft,{...selection,homebrewReviewDecisions:[{...decision,reviewer:''}]})).toThrow('functionalHomebrewReviewNotAuthorized');
 f.data[f.file]._meta.sources[0].full='Changed';
 expect(()=>prepareReviewReadinessInputs(...args)).toThrow('functionalHomebrewReviewStale');
});
test('identity gaps remain visible and cannot be approved, output is exclusive and external',()=>{
 const f=fixture();f.data[f.file]._meta.sources.push({json:'fix',full:'Collision'});
 const {worksheet,decisionsTemplate}=prepareReview(f.snapshot,f.inventory,f.draft,f.selection);
 expect(worksheet.counts).toEqual({selected:1,reviewRequired:0,identityPending:1});
 expect(decisionsTemplate.decisions).toEqual([]);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-review-')),out=path.join(dir,'worksheet.json');
 try{
  privateOutput(out,process.cwd(),worksheet);
  expect(JSON.parse(fs.readFileSync(out,'utf8'))).toEqual(worksheet);
  expect(()=>privateOutput(out,process.cwd(),worksheet)).toThrow();
  expect(()=>privateOutput(path.join(process.cwd(),'review-forbidden.json'),process.cwd(),worksheet)).toThrow('functionalReviewOutputMustBeOutsideRepository');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('selects bounded source cohorts independently by explicit edition and retains identity gaps',()=>{
 const {prepareRehearsalBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
 const {digest}=require('../../scripts/5etools/integrated-review');
 const commits={main:'a',homebrew:'b',application:'c'};
 const names=['A','B','C','D','E','F','G','H'];
 const id=(name:string)=>JSON.stringify(['homebrew',name]);
 const draft={fingerprint:'fixture',commits,sources:names.map(name=>({id:id(name),origin:'homebrew',source:name,observations:{resolverRows:name==='C'?9:2,otherRootRows:1}}))};
 const candidate=(name:string,editionCandidate:string,extra:Record<string,unknown>={})=>({selectionId:id(name),sourceId:'fixture:'+name,path:name+'.json',status:'reviewRequired',editionCandidate,fileMetadataFingerprint:'meta',dependencies:[],...extra});
 const body=JSON.parse(JSON.stringify({schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,candidates:[candidate('A','2014'),candidate('B','2024'),candidate('C','2014'),candidate('D','unknown'),candidate('E','2014',{dependencies:[{}]}),candidate('F','2014',{status:'identityPending',reasons:['mainNamespaceCollision']}),candidate('G','2014'),candidate('H','2024',{fileMetadataFingerprint:undefined})]}));
 const w={...body,fingerprint:digest(body)},budget={maxSourcesPerEra:1,maxRootRowsPerEra:3};
 const result=prepareRehearsalBatch(draft,w,new Set([id('A')]),budget);
 expect(result.selected.map((c:any)=>[c.selectionId,c.rulesEra])).toEqual([[id('B'),'2024'],[id('G'),'2014']]);
 expect(result.summary).toMatchObject({additionalSources:2,identityReasons:{mainNamespaceCollision:1},byEra:{'2014':{selected:1,rootRows:3},'2024':{selected:1,rootRows:3}}});
 expect(result).toMatchObject({scope:'disposableConversionBatchOnly',runtimeEligible:false,executable:false});
 expect(prepareRehearsalBatch(draft,w,new Set([id('A')]),budget)).toEqual(result);
 expect(()=>prepareRehearsalBatch(draft,{...w,corpusFingerprint:'stale'},new Set(),budget)).toThrow('functionalRehearsalBatchBindingMismatch');
});

test('expands a separate bounded cohort only for explicit dependencies with unambiguous Main kind coverage',()=>{
 const {prepareMainDependencyBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
 const commits={main:'a',homebrew:'b',application:'c'},id=(name:string)=>JSON.stringify(['homebrew',name]);
 const names=['A','B','C','D','E','F','G','H','COLLIDE'];
 const draft={fingerprint:'fixture',commits,sources:[...names.map(name=>({id:id(name),origin:'homebrew',source:name,observations:{resolverRows:2,otherRootRows:1}})),{id:JSON.stringify(['main','PHB']),origin:'main',source:'PHB',coverage:{spell:{observed:4}}},{id:JSON.stringify(['main','COLLIDE']),origin:'main',source:'COLLIDE',coverage:{spell:{observed:1}}}]};
 const dep=(code:string,kind='spell',field='dependencies')=>({code,kind,field});
 const candidate=(name:string,editionCandidate:string,dependencies:unknown[])=>({selectionId:id(name),sourceId:'fixture:'+name,path:name+'.json',status:'reviewRequired',editionCandidate,fileMetadataFingerprint:'meta',dependencies});
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,candidates:[candidate('A','2014',[dep('PHB')]),candidate('B','2024',[dep('PHB')]),candidate('C','2014',[dep('PHB')]),candidate('D','2014',[dep('COLLIDE')]),candidate('E','2014',[dep('PHB','monster')]),candidate('F','2014',[dep('PHB','spell','includes')]),candidate('G','2014',[dep('MISSING')]),candidate('H','2014',[])]};
 const w={...body,fingerprint:digest(body)},prior=new Set([id('A')]),budget={maxSourcesPerEra:1,maxRootRowsPerEra:3};
 const result=prepareMainDependencyBatch(draft,w,prior,budget);
 expect(result.selected.map((c:any)=>[c.selectionId,c.rulesEra])).toEqual([[id('B'),'2024'],[id('C'),'2014']]);
 expect(result.summary).toMatchObject({additionalSources:2,byEra:{'2014':{eligible:1,selected:1,rootRows:3},'2024':{eligible:1,selected:1,rootRows:3}}});
 expect(result).toMatchObject({scope:'disposableMainDependencyBatchOnly',runtimeEligible:false,executable:false});
 expect(prepareMainDependencyBatch(draft,w,prior,budget)).toEqual(result);
 expect(()=>prepareMainDependencyBatch(draft,{...w,corpusFingerprint:'stale'},prior,budget)).toThrow('functionalRehearsalBatchBindingMismatch');
});

test('reviews multi-source files as complete bounded groups without assigning shared metadata',()=>{
 const {prepareMultiSourceBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
 const commits={main:'a',homebrew:'b',application:'c'},id=(name:string)=>JSON.stringify(['homebrew',name]);
 const names=['A','B','C','D','E','F','G','H','I','J'];
 const draft={fingerprint:'fixture',commits,sources:names.map(name=>({id:id(name),origin:'homebrew',source:name,observations:{resolverRows:2,otherRootRows:1}}))};
 const candidate=(name:string,path:string,extra:Record<string,unknown>={})=>({selectionId:id(name),sourceId:'fixture:'+name,path,blob:'blob:'+path,status:'reviewRequired',editionCandidate:'2014',fileDeclarationCount:2,fileIndexCount:2,dependencies:[],...extra});
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,candidates:[candidate('A','a'),candidate('B','a'),candidate('C','b',{fileDeclarationCount:3}),candidate('D','b',{fileDeclarationCount:3}),candidate('E','c'),candidate('F','c',{dependencies:[{}]}),candidate('G','d',{editionCandidate:'2024'}),candidate('H','d',{editionCandidate:'2024'}),candidate('I','e'),candidate('J','e',{fileIndexCount:3})]};
 const w={...body,fingerprint:digest(body)},budget={maxFilesPerEra:1,maxRootRowsPerEra:6};
 const result=prepareMultiSourceBatch(draft,w,new Set(),budget);
 expect(result.selected.map((c:any)=>c.selectionId)).toEqual(['A','B','G','H'].map(id));
 expect(result.summary).toMatchObject({additionalSources:4,byEra:{'2014':{eligibleFiles:1,selectedFiles:1,selectedSources:2,rootRows:6},'2024':{eligibleFiles:1,selectedFiles:1,selectedSources:2,rootRows:6}}});
 expect(prepareMultiSourceBatch(draft,w,new Set([id('A')]),budget).selected.map((c:any)=>c.selectionId)).toEqual(['G','H'].map(id));
 expect(prepareMultiSourceBatch(draft,w,new Set(),{...budget,maxRootRowsPerEra:5}).selected).toEqual([]);
 expect(()=>prepareMultiSourceBatch(draft,{...w,corpusFingerprint:'stale'},new Set(),budget)).toThrow('functionalRehearsalBatchBindingMismatch');
});

test('selects bounded transitive dependency closure atomically and rejects cycles, missing kinds and edition conflicts',()=>{
 const {prepareDependencyClosureBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
 const commits={main:'a',homebrew:'b',application:'c'},id=(name:string)=>JSON.stringify(['homebrew',name]);
 const names=['A','B','C','D','E','F','G','H','I'];
 const draft={fingerprint:'fixture',commits,sources:names.map(name=>({id:id(name),origin:'homebrew',source:name,observations:{resolverRows:2,otherRootRows:1},coverage:{feat:{observed:2}}}))};
 const dep=(code:string,kind='feat',field='dependencies')=>({code,kind,field});
 const candidate=(name:string,dependencies:unknown[],era='2014')=>({selectionId:id(name),sourceId:'fixture:'+name,path:name+'.json',blob:'blob:'+name,status:'reviewRequired',editionCandidate:era,fileDeclarationCount:1,fileIndexCount:1,dependencies});
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,candidates:[candidate('A',[dep('B')]),candidate('B',[dep('C','feat','includes')]),candidate('C',[]),candidate('D',[dep('E')]),candidate('E',[dep('D')]),candidate('F',[dep('C','spell')]),candidate('G',[dep('H')]),candidate('H',[],'2024'),candidate('I',[dep('C','feat','otherSources')])]};
 const w={...body,fingerprint:digest(body)},budget={maxFilesPerEra:3,maxRootRowsPerEra:9};
 const result=prepareDependencyClosureBatch(draft,w,new Set(),budget);
 expect(result.selected.map((c:any)=>c.selectionId)).toEqual(['C','B','A'].map(id));
 expect(result.summary).toMatchObject({additionalSources:3,byEra:{'2014':{selectedConsumers:1,additionalFiles:3,additionalSources:3,rootRows:9}}});
 expect(result).toMatchObject({scope:'disposableDependencyClosureBatchOnly',runtimeEligible:false,executable:false});
 expect(prepareDependencyClosureBatch(draft,w,new Set(),budget)).toEqual(result);
 const limited=prepareDependencyClosureBatch(draft,w,new Set(),{maxFilesPerEra:1,maxRootRowsPerEra:3});
 expect(limited.selected).toEqual([]);
 const prior=prepareDependencyClosureBatch(draft,w,new Set([id('C')]),{maxFilesPerEra:2,maxRootRowsPerEra:6});
 expect(prior.selected.map((c:any)=>c.selectionId)).toEqual(['B','A'].map(id));
 expect(()=>prepareDependencyClosureBatch(draft,{...w,corpusFingerprint:'stale'},new Set(),budget)).toThrow('functionalRehearsalBatchBindingMismatch');
});

test('selects complete partially indexed file groups without repeating previous approvals',()=>{
 const {preparePartialIndexBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
 const commits={main:'a',homebrew:'b',application:'c'},id=(name:string)=>JSON.stringify(['homebrew',name]);
 const names=['A','B','C','D','E','F','G','H','I'];
 const draft={fingerprint:'fixture',commits,sources:names.map(name=>({id:id(name),origin:'homebrew',source:name,observations:{resolverRows:2,otherRootRows:1}}))};
 const c=(name:string,path:string,index:number,recovered=false,extra:Record<string,unknown>={})=>({selectionId:id(name),sourceId:'fixture:'+name,path,blob:'blob:'+path,status:'reviewRequired',editionCandidate:'2014',fileDeclarationCount:2,fileIndexCount:1,declarationIndex:index,dependencies:[],...(recovered?{identityBasis:'partiallyIndexedPhysicalDeclaration'}:{}),...extra});
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,candidates:[c('A','a',0),c('B','a',1,true),c('C','b',0,true,{fileDeclarationCount:3}),c('D','b',1,false,{fileDeclarationCount:3}),c('E','c',0),c('F','c',1,true,{dependencies:[{}]}),c('G','d',0,false,{editionCandidate:'2024'}),c('H','d',1,true,{editionCandidate:'2024'}),c('I','e',0,true)]};
 const w={...body,fingerprint:digest(body)},budget={maxFilesPerEra:1,maxRootRowsPerEra:6};
 const result=preparePartialIndexBatch(draft,w,new Set([id('A')]),budget);
 expect(result.selected.map((v:any)=>v.selectionId)).toEqual(['B','G','H'].map(id));
 expect(result.summary).toMatchObject({additionalSources:3,byEra:{'2014':{selectedFiles:1,selectedSources:1,recoveredSources:1,rootRows:3},'2024':{selectedFiles:1,selectedSources:2,recoveredSources:1,rootRows:6}},blocked:{incompleteOrInconsistent:2,dependencies:1}});
 expect(preparePartialIndexBatch(draft,w,new Set(),{...budget,maxRootRowsPerEra:5}).selected).toEqual([]);
 expect(()=>preparePartialIndexBatch(draft,{...w,corpusFingerprint:'stale'},new Set(),budget)).toThrow('functionalRehearsalBatchBindingMismatch');
});


test('prioritizes complete dependency proposals by class workload without approving sources',()=>{
 const {prepareDependencyReviewProposal}=require('../../scripts/5etools/functional-homebrew-dependency-proposal');
 const commits={main:'a',homebrew:'b',application:'c'},id=(code:string)=>JSON.stringify(['homebrew',code]);
 const seal=(body:Record<string,unknown>)=>({...body,fingerprint:digest(body)});
 const specs=[['A',2,0],['B',5,5],['P',1,0],['Q',1,0],['Missing',8,8]] as const;
 const draft=seal({schemaVersion:'dnd-upstream-functional-corpus.v1',commits,executable:false,sources:specs.map(([code,n,classes])=>({id:id(code),origin:'homebrew',source:code,observations:{resolverRows:n,otherRootRows:0},coverage:{classFeature:{observed:classes},feat:{observed:1}}}))});
 const dep=(code:string)=>({field:'dependencies',kind:'feat',code});
 const c=(code:string,dependencies:unknown[])=>({selectionId:id(code),sourceId:'source:'+code,path:code+'.json',blob:'blob:'+code,fingerprint:'fp:'+code,status:'reviewRequired',editionCandidate:'2014',fileDeclarationCount:1,fileIndexCount:1,dependencies});
 const candidates=[c('A',[dep('P')]),c('B',[dep('Q')]),c('P',[]),c('Q',[]),c('Missing',[dep('NO')])];
 const worksheet=seal({schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,candidates});
 const budget={maxFilesPerEra:2,maxRootRowsPerEra:6};
 const proposal=prepareDependencyReviewProposal(draft,worksheet,[],budget);
 expect(proposal.selected.map((v:any)=>v.selectionId)).toEqual([id('Q'),id('B')]);
 expect(proposal.summary).toMatchObject({additionalSources:2,blocked:{unresolvedOrCycle:1},byEra:{'2014':{rootRows:6,additionalFiles:2}}});
 expect(proposal.selected.every((v:any)=>v.approved===false&&v.rulesEra===null&&v.classification===null)).toBe(true);
 expect(proposal.decisionsTemplate.decisions.every((v:any)=>v.approved===false&&v.reviewer===''&&v.rulesEra===null)).toBe(true);
 expect(proposal).toMatchObject({approval:false,runtimeEligible:false,executable:false});
 expect(prepareDependencyReviewProposal(draft,worksheet,[],budget)).toEqual(proposal);
 expect(prepareDependencyReviewProposal(draft,worksheet,[id('Q')],{maxFilesPerEra:1,maxRootRowsPerEra:5}).selected.map((v:any)=>v.selectionId)).toEqual([id('B')]);
 expect(()=>prepareDependencyReviewProposal(draft,worksheet,[id('NO')],budget)).toThrow('functionalDependencyReviewProposalPriorInvalid');
});


test('applies exact privately reviewed standalone waves via the canonical decision contract',()=>{
 const f=fixture(),{applyStandaloneWaves}=require('../../scripts/5etools/functional-homebrew-review-workflow');
 const {prepareStandaloneReviewWaves}=require('../../scripts/5etools/functional-homebrew-standalone-waves');
 const {prepareDependencyReviewProposal}=require('../../scripts/5etools/functional-homebrew-dependency-proposal');
 const {prepareMultiSourceReviewProposal}=require('../../scripts/5etools/functional-homebrew-multisource-proposal');
 const {fingerprint,...body}=f.draft;
 const draftBody={...body,sources:body.sources.map(s=>({...s,observations:{resolverRows:1,otherRootRows:0},coverage:{spell:{observed:1}}}))};
 const draft={...draftBody,fingerprint:digest(draftBody)},selection={...f.selection,corpusFingerprint:draft.fingerprint};
 const args=[f.snapshot,f.inventory,draft,selection],{worksheet,decisionsTemplate}=prepareReview(...args);
 const proposal=prepareStandaloneReviewWaves(draft,worksheet),wave=proposal.waves[0];
 expect(wave.decisionsTemplate).toEqual(decisionsTemplate);
 for(const p of [prepareDependencyReviewProposal(draft,worksheet),prepareMultiSourceReviewProposal(draft,worksheet)])expect(applyReview(...args,worksheet,p.decisionsTemplate).reviewSummary.approved).toBe(0);
 const batch={editionCandidate:wave.editionCandidate,ordinal:wave.ordinal,waveFingerprint:wave.fingerprint,decisions:wave.decisionsTemplate};
 const doc={schemaVersion:'dnd-upstream-standalone-wave-decisions.v1',proposalFingerprint:proposal.fingerprint,batches:[batch]};
 expect(()=>applyStandaloneWaves(...args,worksheet,doc)).toThrow('functionalWaveDecisionEvidenceRequired');
 const approval={...wave.decisionsTemplate.decisions[0],approved:true,reviewer:'fixture',evidence:'fixture',classification:'third-party',rulesEra:'2024'};
 const approvedBatch={...batch,decisions:{...batch.decisions,decisions:[approval]}},approvedDoc={...doc,batches:[approvedBatch]};
 const result=applyStandaloneWaves(...args,worksheet,approvedDoc);
 expect(result.selection.homebrewReviewDecisions).toEqual([approval]);
 expect(result.waveSummary).toMatchObject({waves:1,reviewed:1,approved:1,declined:0,priorApproved:0,totalApproved:1,complete:false,runtimeEligible:false});
 expect(result.reviewSummary.approved).toBe(1);
 expect(()=>applyStandaloneWaves(...args,worksheet,{...approvedDoc,batches:[approvedBatch,approvedBatch]})).toThrow('functionalWaveDecisionWaveMismatch');
 expect(()=>applyStandaloneWaves(...args,worksheet,{...approvedDoc,proposalFingerprint:'stale'})).toThrow('functionalWaveDecisionDocumentInvalid');
 expect(()=>applyStandaloneWaves(...args,worksheet,{...approvedDoc,batches:[{...approvedBatch,decisions:{...batch.decisions,decisions:[]}}]})).toThrow('functionalWaveDecisionIncomplete');
 expect(()=>applyStandaloneWaves(...args,worksheet,{...approvedDoc,batches:[{...approvedBatch,decisions:{...batch.decisions,decisions:[{...approval,rulesEra:'2014'}]}}]})).toThrow('functionalWaveDecisionClassificationMismatch');
 expect(()=>applyStandaloneWaves(f.snapshot,f.inventory,draft,result.selection,worksheet,approvedDoc)).toThrow('functionalWaveDecisionSourceMismatch');
 const declined={...wave.decisionsTemplate.decisions[0],reviewer:'fixture',evidence:'decline fixture'};
 const rejected=applyStandaloneWaves(...args,worksheet,{...doc,batches:[{...batch,decisions:{...batch.decisions,decisions:[declined]}}]});
 expect(rejected.selection.homebrewReviewDecisions).toEqual([]);
 expect(rejected.waveSummary).toMatchObject({reviewed:1,approved:0,declined:1});
});


test('composes complete file review packages and retains dependency closure as unresolved',()=>{
 const f=fixture(),{applyGroupedReview}=require('../../scripts/5etools/functional-homebrew-review-workflow');
 const {prepareGroupedReviewPackages}=require('../../scripts/5etools/functional-homebrew-grouped-review');
 const id=JSON.stringify(['homebrew','OTHER']);
 f.data[f.file]._meta.sources.push({json:'OTHER',full:'Other Fixture'});
 f.data[f.file].spell.push({name:'Other Spell',source:'OTHER'});
 f.data['_generated/index-sources.json'].OTHER=f.file;
 const {fingerprint,...body}=f.draft;
 const draftBody={...body,sources:[...body.sources,{id,origin:'homebrew',source:'OTHER'}].map(s=>({...s,observations:{resolverRows:1,otherRootRows:0},coverage:{spell:{observed:1}}}))};
 const draft={...draftBody,fingerprint:digest(draftBody)},selection={...f.selection,corpusFingerprint:draft.fingerprint,decisions:[...f.selection.decisions,{sourceId:id,disposition:'include',reason:'fixture'}]};
 const args=[f.snapshot,f.inventory,draft,selection],{worksheet}=prepareReview(...args);
 const proposal=prepareGroupedReviewPackages(draft,worksheet),g=proposal.groups[0];
 expect(proposal.summary).toMatchObject({groups:1,sources:2,byRoute:{multiSourceReview:{groups:1,sources:2}}});
 expect(g).toMatchObject({route:'multiSourceReview',dependencyClosure:'notEstablished',approval:false});
 const approvals=g.decisionsTemplate.decisions.map((d:any)=>({...d,approved:true,reviewer:'fixture',evidence:'fixture',classification:'homebrew',rulesEra:'2024'}));
 const batch={groupId:g.groupId,packageFingerprint:g.fingerprint,decisions:{...g.decisionsTemplate,decisions:approvals}};
 const doc={schemaVersion:'dnd-upstream-grouped-review-decisions.v1',proposalFingerprint:proposal.fingerprint,batches:[batch]};
 const result=applyGroupedReview(...args,worksheet,doc);
 expect(result.reviewSummary.approved).toBe(2);
 expect(result.groupSummary).toMatchObject({groups:1,reviewed:2,totalApproved:2,dependencyClosure:'notEstablished',runtimeEligible:false});
 expect(()=>applyGroupedReview(...args,worksheet,{...doc,batches:[{...batch,decisions:{...batch.decisions,decisions:approvals.slice(1)}}]})).toThrow('functionalWaveDecisionIncomplete');
 expect(()=>applyGroupedReview(...args,worksheet,{...doc,batches:[{...batch,packageFingerprint:'stale'}]})).toThrow('functionalWaveDecisionWaveMismatch');
 expect(()=>applyGroupedReview(...args,worksheet,{...doc,batches:[batch,batch]})).toThrow('functionalWaveDecisionWaveMismatch');
 expect(()=>applyGroupedReview(f.snapshot,f.inventory,draft,result.selection,worksheet,doc)).toThrow('functionalWaveDecisionSourceMismatch');
});


test('reports source authorization separately from bound row coverage and preserves open gates',()=>{
 const f=fixture(),{buildReviewReadiness,publicReviewReadinessSummary}=require('../../scripts/5etools/functional-review-readiness');
 const {buildHomebrewReviewBindings,reviewForRow}=require('../../scripts/5etools/functional-homebrew-review');
 const {selectFunctionalCorpus}=require('../../scripts/5etools/functional-corpus');
 const {assembleReviewConversion}=require('../../scripts/5etools/functional-convert');
 const {buildInitialCatalogContract}=require('../../scripts/5etools/functional-initial-catalog-contract');
 const {fingerprint,...body}=f.draft;
 const draftBody={...body,sources:body.sources.map(s=>({...s,observations:{resolverRows:1,otherRootRows:0},coverage:{spell:{observed:1}}}))};
 const draft={...draftBody,fingerprint:digest(draftBody)},selection={...f.selection,corpusFingerprint:draft.fingerprint};
 const {worksheet,decisionsTemplate}=prepareReview(f.snapshot,f.inventory,draft,selection);
 const approval={...decisionsTemplate.decisions[0],approved:true,reviewer:'disposable-ci-fixture',evidence:'fixture',classification:'homebrew',rulesEra:'2024'};
 const approved=applyReview(f.snapshot,f.inventory,draft,selection,worksheet,{...decisionsTemplate,decisions:[approval]}).selection;
 const scope=selectFunctionalCorpus(draft,approved),sourceId=f.selection.decisions[0].sourceId;
 const bindings=buildHomebrewReviewBindings(f.snapshot,f.inventory,draft.commits,new Map([[sourceId,'include']]),[approval]);
 const raw=f.data[f.file].spell[0];
 const row={origin:'homebrew',path:f.file,blob:f.snapshot.files.get(f.file),kind:'spell',index:0,rootArray:true,lane:'resolverEntity',sourceId,attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(raw)};
 const planBody={schemaVersion:'dnd-upstream-functional-input-plan.v1',commits:draft.commits,bindings:{corpus:draft.fingerprint,scope:scope.fingerprint,inventory:draft.bindings.inventory},rows:[{...row,homebrewReview:reviewForRow(row,bindings)}],scope:'privateConversionInputs',executable:false};
 const plan={...planBody,fingerprint:digest(planBody)},result=assembleReviewConversion(plan,[],()=>({ok:true})),contract=buildInitialCatalogContract(plan,result.manifest);
 const report=buildReviewReadiness(f.snapshot,f.inventory,draft,approved,plan,result.manifest,contract);
 expect(report.summary.homebrew).toMatchObject({sources:1,approvedSources:1,selectedRows:1,boundRows:1,canonicalRows:0,referenceRows:0,outputlessRows:1,approvedOutputlessRows:1});
 expect(report.summary).toMatchObject({syntheticDecisions:1,transition:{gate19A:'blocked',gate19B:'notAuthorized'},runtimeEligible:false});
 expect(publicReviewReadinessSummary(report)).not.toHaveProperty('sources');
 expect(JSON.stringify(publicReviewReadinessSummary(report))).not.toContain(f.file);
 expect(()=>buildReviewReadiness(f.snapshot,f.inventory,draft,selection,plan,result.manifest,contract)).toThrow('functionalReviewReadinessReviewBindingMismatch');
 expect(()=>buildReviewReadiness(f.snapshot,f.inventory,draft,approved,plan,result.manifest,{...contract,fingerprint:'stale'})).toThrow('functionalReviewReadinessBindingMismatch');
});

test('exports remaining explicit review packages and applies them without losing prior approval',()=>{
 const {prepareExecutionPackages,composeExecutionPackageDecisions}=require('../../scripts/5etools/functional-homebrew-execution-packages');
 const {applyExecutionPackages}=require('../../scripts/5etools/functional-homebrew-review-workflow');
 const f=fixture(),{fingerprint:old,...body}=f.draft;
 const enriched={...body,sources:body.sources.map(s=>({...s,observations:{resolverRows:1,otherRootRows:0},coverage:{spell:{observed:1}}}))};
 const draft={...enriched,fingerprint:digest(enriched)},selection={...f.selection,corpusFingerprint:draft.fingerprint};
 const args=[f.snapshot,f.inventory,draft,selection],{worksheet}=prepareReview(...args);
 const proposal=prepareExecutionPackages(draft,worksheet),p=proposal.packages[0];
 expect(proposal.summary).toMatchObject({sources:1,reviewSources:1,identityPending:0,priorApproved:0});
 expect(p.decisionsTemplate.decisions[0]).toMatchObject({approved:false,rulesEra:null});
 const decision={...p.decisionsTemplate.decisions[0],approved:true,reviewer:'fixture',evidence:'explicit evidence',classification:'third-party',rulesEra:'2024'};
 const doc={schemaVersion:'dnd-upstream-source-execution-decisions.v1',proposalFingerprint:proposal.fingerprint,batches:[{packageId:p.packageId,packageFingerprint:p.fingerprint,decisions:{...p.decisionsTemplate,decisions:[decision]}}]};
 expect(()=>applyExecutionPackages(...args,worksheet,{...doc,batches:[{...doc.batches[0],decisions:p.decisionsTemplate}]})).toThrow('functionalExecutionPackageEvidenceRequired');
 expect(()=>applyExecutionPackages(...args,worksheet,{...doc,batches:[...doc.batches,...doc.batches]})).toThrow('functionalExecutionPackageMembershipMismatch');
 expect(()=>applyExecutionPackages(...args,worksheet,{...doc,batches:[{...doc.batches[0],decisions:{...p.decisionsTemplate,decisions:[{...decision,rulesEra:'2014'}]}}]})).toThrow('functionalExecutionPackageClassificationMismatch');
 const result=applyExecutionPackages(...args,worksheet,doc);
 expect(result.selection.homebrewReviewDecisions).toEqual([decision]);
 expect(result.executionSummary).toMatchObject({reviewed:1,approved:1,priorApproved:0});
 const prior=prepareExecutionPackages(draft,worksheet,[decision]);
 expect(prior.summary).toMatchObject({priorApproved:1,reviewSources:0,packages:0});
 expect(()=>composeExecutionPackageDecisions(draft,worksheet,proposal,doc,[decision])).toThrow('functionalExecutionPackageStale');
 f.data[f.file]._meta.sources.push({json:'fix',full:'Collision'});
 const identity=prepareReview(...args).worksheet,blocked=prepareExecutionPackages(draft,identity);
 expect(blocked.packages).toEqual([]);
 expect(blocked.identityCases).toHaveLength(1);
 expect(blocked.identityCases[0]).toMatchObject({decision:'unresolved',approval:false});
 expect(blocked.identityCases[0]).not.toHaveProperty('decisionsTemplate');
 expect(JSON.stringify(blocked.summary)).not.toContain('Private Fixture');
});

test('keeps literal selection identities separate when normalized Brew review identifiers collide',()=>{
 const {prepareExecutionPackages}=require('../../scripts/5etools/functional-homebrew-execution-packages');
 const f=fixture(),{fingerprint:old,...body}=f.draft;
 const id=JSON.stringify(['homebrew','fix']);
 const sources=[...body.sources,{id,origin:'homebrew',source:'fix'}].map((s:any,i:number)=>({...s,observations:{resolverRows:i,otherRootRows:0},coverage:{spell:{observed:i}}}));
 const enriched={...body,sources},draft={...enriched,fingerprint:digest(enriched)};
 const selection={...f.selection,corpusFingerprint:draft.fingerprint,decisions:[...f.selection.decisions,{sourceId:id,disposition:'include',reason:'fixture case collision'}]};
 f.data[f.file]._meta.sources.push({json:'fix',full:'Fixture case collision'});
 const {worksheet}=prepareReview(f.snapshot,f.inventory,draft,selection);
 expect(worksheet.counts).toEqual({selected:2,reviewRequired:0,identityPending:2});
 expect(new Set(worksheet.candidates.map((c:any)=>c.sourceId)).size).toBe(1);
 const report=prepareExecutionPackages(draft,worksheet);
 expect(report.summary).toMatchObject({sources:2,reviewSources:0,identityPending:2,identityRootRows:1,priorApproved:0});
 expect(report.packages).toEqual([]);
 expect(new Set(report.identityCases.map((c:any)=>c.member.selectionId))).toEqual(new Set(sources.map(s=>s.id)));
 expect(report.identityCases.every((c:any)=>c.approval===false&&!c.decisionsTemplate)).toBe(true);
 expect(prepareExecutionPackages(draft,worksheet)).toEqual(report);
});

test('does not transfer a valid indexed source approval to a pending literal case alias',()=>{
 const {prepareExecutionPackages}=require('../../scripts/5etools/functional-homebrew-execution-packages');
 const {applyExecutionPackages}=require('../../scripts/5etools/functional-homebrew-review-workflow');
 const f=fixture(),{fingerprint:old,...body}=f.draft;
 const alias=JSON.stringify(['homebrew','fix']),exact=JSON.stringify(['homebrew','FIX']);
 // Only the exact uppercase code has an indexed physical declaration.
 const sources=[...body.sources,{id:alias,origin:'homebrew',source:'fix'}].map((s:any,i:number)=>({...s,observations:{resolverRows:i+1,otherRootRows:0},coverage:{spell:{observed:i+1}}}));
 const enriched={...body,sources},draft={...enriched,fingerprint:digest(enriched)};
 const selection={...f.selection,corpusFingerprint:draft.fingerprint,decisions:[...f.selection.decisions,{sourceId:alias,disposition:'include',reason:'fixture literal alias'}]};
 const args=[f.snapshot,f.inventory,draft,selection],{worksheet}=prepareReview(...args);
 expect(worksheet.counts).toEqual({selected:2,reviewRequired:1,identityPending:1});
 expect(new Set(worksheet.candidates.map((c:any)=>c.sourceId)).size).toBe(1);
 const report=prepareExecutionPackages(draft,worksheet),p=report.packages[0];
 expect(report.summary).toMatchObject({sources:2,reviewSources:1,identityPending:1,reviewRootRows:1,identityRootRows:2,priorApproved:0});
 expect(p.members.map((m:any)=>m.selectionId)).toEqual([exact]);
 expect(report.identityCases[0]).toMatchObject({member:{selectionId:alias},approval:false,decision:'unresolved'});
 const d={...p.decisionsTemplate.decisions[0],approved:true,reviewer:'fixture',evidence:'exact indexed declaration',classification:'third-party',rulesEra:'2024'};
 const doc={schemaVersion:'dnd-upstream-source-execution-decisions.v1',proposalFingerprint:report.fingerprint,batches:[{packageId:p.packageId,packageFingerprint:p.fingerprint,decisions:{...p.decisionsTemplate,decisions:[d]}}]};
 const result=applyExecutionPackages(...args,worksheet,doc);
 expect(result.reviewSummary).toMatchObject({approved:1,identityPending:1,awaitingReview:0});
 const next=prepareExecutionPackages(draft,worksheet,result.selection.homebrewReviewDecisions);
 expect(next.summary).toMatchObject({sources:2,priorApproved:1,reviewSources:0,identityPending:1,priorRootRows:1,identityRootRows:2});
 expect(next.packages).toEqual([]);
 expect(next.identityCases).toEqual(report.identityCases);
});

test('replays private package rounds in order, preserves declined decisions, and never treats history as approval',()=>{
 const {prepareExecutionPackages,composeExecutionPackageSeries}=require('../../scripts/5etools/functional-homebrew-execution-packages');
 const {applyExecutionPackageSeries,verifyExecutionPackageSeries}=require('../../scripts/5etools/functional-homebrew-review-workflow');
 const f=fixture(),{fingerprint:old,...body}=f.draft;
 const enriched={...body,sources:body.sources.map(s=>({...s,observations:{resolverRows:1,otherRootRows:0},coverage:{spell:{observed:1}}}))};
 const draft={...enriched,fingerprint:digest(enriched)},selection={...f.selection,corpusFingerprint:draft.fingerprint};
 const args=[f.snapshot,f.inventory,draft,selection],{worksheet}=prepareReview(...args);
 const proposal=prepareExecutionPackages(draft,worksheet),p=proposal.packages[0];
 const decline={...p.decisionsTemplate.decisions[0],reviewer:'fixture reviewer',evidence:'explicitly declined for fixture'};
 const approve={...decline,approved:true,classification:'third-party',rulesEra:'2024',evidence:'independently reconsidered fixture'};
 const round=(d:any)=>({schemaVersion:'dnd-upstream-source-execution-decisions.v1',proposalFingerprint:proposal.fingerprint,batches:[{packageId:p.packageId,packageFingerprint:p.fingerprint,decisions:{...p.decisionsTemplate,decisions:[d]}}]});
 const doc={schemaVersion:'dnd-upstream-source-execution-series.v1',worksheetFingerprint:worksheet.fingerprint,rounds:[round(decline),round(approve)]};
 const before=JSON.stringify(doc),declined=applyExecutionPackageSeries(...args,worksheet,{...doc,rounds:[round(decline)]});
 expect(declined.selection.homebrewReviewDecisions).toEqual([]);
 expect(declined.executionSeriesSummary).toMatchObject({rounds:1,latestDeclined:1,awaitingReview:1,totalApproved:0,complete:false,runtimeEligible:false});
 const result=applyExecutionPackageSeries(...args,worksheet,doc);
 expect(result.selection.homebrewReviewDecisions).toEqual([approve]);
 expect(result.executionSeriesSummary).toMatchObject({rounds:2,reviewed:2,approved:1,declined:1,distinctReviewed:1,latestDeclined:0,totalApproved:1,awaitingReview:0,identityPending:0,complete:false,runtimeEligible:false});
 const receipt=result.executionReceipt,{fingerprint,...sealed}=receipt;
 expect(fingerprint).toBe(digest(sealed));
 expect(receipt.rounds.map((x:any)=>x.document)).toEqual(doc.rounds);
 expect(receipt.rounds[0].resultFingerprint).toBe(receipt.rounds[1].priorFingerprint);
 expect(JSON.stringify(doc)).toBe(before);
 expect(composeExecutionPackageSeries(draft,worksheet,doc).receipt).toEqual(receipt);
 const check=(candidate:any,expected=fingerprint)=>verifyExecutionPackageSeries(...args,worksheet,candidate,expected);
 const report=check(result);
 expect(report).toMatchObject({integrity:'replayedExactResult',reviewerAuthentication:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false,bindings:{receipt:fingerprint,initialSelection:digest(selection),finalSelection:digest(result.selection)}});
 expect(JSON.stringify(report)).not.toContain(decline.evidence);
 expect(check(result)).toEqual(report);
 // Each top-level operation must freshly inspect the snapshot exactly
 // once, with no cache shared between application and independent replay.
 const read=f.snapshot.readJson,spy=jest.spyOn(f.snapshot,'readJson').mockImplementation(read);
 prepareReview(...args);
 const singleInspectionReads=spy.mock.calls.length;spy.mockClear();
 expect(applyExecutionPackageSeries(...args,worksheet,doc)).toEqual(result);
 expect(spy.mock.calls.length).toBe(singleInspectionReads);spy.mockClear();
 expect(check(result)).toEqual(report);
 expect(spy.mock.calls.length).toBe(singleInspectionReads);
 spy.mockRestore();
 const originalFull=f.data[f.file]._meta.sources[0].full;
 f.data[f.file]._meta.sources[0].full='Changed after receipt';
 expect(()=>check(result)).toThrow('functionalReviewWorksheetStale');
 f.data[f.file]._meta.sources[0].full=originalFull;
 expect(()=>check(result,'0'.repeat(64))).toThrow('functionalExecutionReceiptFingerprintMismatch');
 const changedSelection=JSON.parse(JSON.stringify(result));changedSelection.selection.homebrewReviewDecisions=[];
 expect(()=>check(changedSelection)).toThrow('functionalExecutionReceiptReplayMismatch');
 const changedSummary=JSON.parse(JSON.stringify(result));changedSummary.executionSeriesSummary.latestDeclined=99;
 expect(()=>check(changedSummary)).toThrow('functionalExecutionReceiptReplayMismatch');
 const changedReceipt=JSON.parse(JSON.stringify(result));changedReceipt.executionReceipt.rounds[0].resultFingerprint='stale';
 const {fingerprint:ignored,...modified}=changedReceipt.executionReceipt;
 changedReceipt.executionReceipt.fingerprint=digest(modified);
 expect(()=>check(changedReceipt)).toThrow('functionalExecutionReceiptFingerprintMismatch');
 expect(()=>check(changedReceipt,changedReceipt.executionReceipt.fingerprint)).toThrow('functionalExecutionReceiptReplayMismatch');
 const missingRound=JSON.parse(JSON.stringify(result));missingRound.executionReceipt.rounds.shift();
 const {fingerprint:ignoredRound,...modifiedRounds}=missingRound.executionReceipt;
 missingRound.executionReceipt.fingerprint=digest(modifiedRounds);
 expect(()=>check(missingRound,missingRound.executionReceipt.fingerprint)).toThrow('functionalExecutionReceiptReplayMismatch');
 expect(()=>verifyExecutionPackageSeries(f.snapshot,f.inventory,draft,result.selection,worksheet,result,fingerprint)).toThrow('functionalExecutionPackageDocumentInvalid');
 expect(()=>check(declined,declined.executionReceipt.fingerprint)).not.toThrow();
 expect(()=>applyExecutionPackageSeries(...args,worksheet,{...doc,worksheetFingerprint:'stale'})).toThrow('functionalExecutionSeriesInvalid');
 expect(()=>applyExecutionPackageSeries(...args,worksheet,{...doc,rounds:[round(approve),round(decline)]})).toThrow('functionalExecutionPackageDocumentInvalid');
 const bad={...doc,rounds:[round(decline),round({...approve,evidence:''})]};
 expect(()=>applyExecutionPackageSeries(...args,worksheet,bad)).toThrow('functionalExecutionPackageEvidenceRequired');
 expect(JSON.stringify(result.executionSeriesSummary)).not.toContain(decline.evidence);
 receipt.rounds[0].document.batches[0].decisions.decisions[0].evidence='mutated';
 expect(JSON.stringify(doc)).toBe(before);
});
