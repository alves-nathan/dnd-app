
const {digest}=require('../../scripts/5etools/integrated-review');
const {prepareCreatureScaleBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
test('creature scale retains previous sources and prioritizes observed monster roots independently by edition',()=>{
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
 const specs=[{code:'prior',era:'2014',monsters:90,rows:90},{code:'large',era:'2014',monsters:40,rows:45},{code:'small',era:'2014',monsters:10,rows:10},{code:'new',era:'2024',monsters:25,rows:25},{code:'class',era:'2024',monsters:0,rows:20}];
 const id=(code:string)=>JSON.stringify(['homebrew',code]);
 const draft={fingerprint:'fixture',commits,sources:specs.map(s=>({id:id(s.code),origin:'homebrew',source:s.code,observations:{resolverRows:s.rows,otherRootRows:0},coverage:{monster:{observed:s.monsters},class:{observed:s.monsters?0:s.rows}}}))};
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',corpusFingerprint:draft.fingerprint,commits,executable:false,candidates:specs.map(s=>({selectionId:id(s.code),sourceId:s.code,path:s.code+'.json',status:'reviewRequired',editionCandidate:s.era,fileMetadataFingerprint:'fixture',dependencies:[]}))};
 const worksheet={...body,fingerprint:digest(body)};
 const result=prepareCreatureScaleBatch(draft,worksheet,new Set([id('prior')]),{maxSourcesPerEra:2,maxRootRowsPerEra:50});
 expect(result.selected.map((x:{sourceId:string})=>x.sourceId)).toEqual(['large','new']);
 expect(result.summary.byEra['2014']).toMatchObject({eligible:2,eligibleFamilyRows:50,selected:1,rootRows:45,familyRows:40,budgetBlocked:1});
 expect(result.summary.byEra['2024']).toMatchObject({eligible:1,selected:1,familyRows:25});
 expect(result).toMatchObject({runtimeEligible:false,executable:false});
});
export {};
