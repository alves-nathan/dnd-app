
const {digest}=require('../../scripts/5etools/integrated-review');
const {buildHomebrewReviewQueue}=require('../../scripts/5etools/functional-homebrew-review-queue');
const {prepareClassScaleBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
test('queues every source by file and unresolved qualification without approving anything',()=>{
 const commits={main:'a',homebrew:'b',application:'c'},id=(code:string)=>JSON.stringify(['homebrew',code]);
 const specs=[['A',10],['B',30],['C',20],['D',5],['E',4],['F',3],['G',2],['H',1]] as const;
 const seal=(body:Record<string,unknown>)=>({...body,fingerprint:digest(body)});
 const draft=seal({schemaVersion:'dnd-upstream-functional-corpus.v1',commits,executable:false,sources:specs.map(([code,n])=>({id:id(code),origin:'homebrew',source:code,observations:{resolverRows:n,otherRootRows:1},coverage:{classFeature:{observed:n}}}))});
 const c=(code:string,extra:Record<string,unknown>={})=>({selectionId:id(code),sourceId:'source:'+code,path:code+'.json',blob:'blob:'+code,status:'reviewRequired',editionCandidate:'2014',fingerprint:'fp:'+code,fileMetadataFingerprint:'meta',fileDeclarationCount:1,fileIndexCount:1,declarationIndex:0,dependencies:[],...extra});
 const candidates=[c('A'),c('B',{path:'multi.json',blob:'multi',fileDeclarationCount:2,fileIndexCount:2}),c('C',{path:'multi.json',blob:'multi',fileDeclarationCount:2,fileIndexCount:2,declarationIndex:1}),c('D',{editionCandidate:'unknown'}),c('E',{dependencies:[{field:'dependencies',kind:'class',code:'A'}]}),{selectionId:id('F'),sourceId:'source:F',status:'identityPending',reasons:['ambiguousOrMissingDeclaration']},c('G',{fileDeclarationCount:2}),c('H',{fileIndexCount:0,identityBasis:'unindexedPhysicalDeclaration'})];
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:draft.fingerprint,executable:false,counts:{selected:8,reviewRequired:7,identityPending:1},candidates};
 const w=seal(body),queue=buildHomebrewReviewQueue(draft,w);
 expect(queue.summary).toMatchObject({sources:8,rootRows:83,classRows:75,byRoute:{standaloneReview:{sources:1},multiSourceReview:{sources:2,classRows:50},editionReview:{sources:1},dependencyReview:{sources:1},identityResolution:{sources:1},incompleteFileReview:{sources:1},physicalIdentityReview:{sources:1}}});
 expect(queue.groups[0]).toMatchObject({route:'multiSourceReview',classRows:50,approval:false});
 expect(queue.groups.flatMap((g:any)=>g.members).every((m:any)=>m.approved===false&&m.classification===null&&m.rulesEra===null)).toBe(true);
 expect(queue).toMatchObject({approval:false,complete:false,runtimeEligible:false,executable:false});
 expect(buildHomebrewReviewQueue(draft,w)).toEqual(queue);
 expect(JSON.stringify(queue.summary)).not.toContain('multi.json');
 expect(()=>buildHomebrewReviewQueue(draft,{...w,corpusFingerprint:'wrong'})).toThrow('functionalHomebrewReviewQueueBindingMismatch');
 const dupe=seal({...body,candidates:[...candidates,candidates[0]]});
 expect(()=>buildHomebrewReviewQueue(draft,dupe)).toThrow('functionalHomebrewReviewQueueSourceMismatch');
 const first=prepareClassScaleBatch(draft,w,new Set([id('B'),id('C'),id('D'),id('E'),id('F'),id('G'),id('H')]),{maxSourcesPerEra:1,maxRootRowsPerEra:11});
 expect(first.selected.map((x:any)=>x.selectionId)).toEqual([id('A')]);
 expect(prepareClassScaleBatch(draft,w,new Set(specs.map(([code])=>id(code))),{maxSourcesPerEra:16,maxRootRowsPerEra:1500}).selected).toEqual([]);
});
export {};
