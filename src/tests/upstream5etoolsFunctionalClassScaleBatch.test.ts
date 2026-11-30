
const {digest}=require('../../scripts/5etools/integrated-review');
const {prepareClassScaleBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
test('class scale selects whole eligible files by class volume per era, retaining prior controls and budget',()=>{
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
 const specs=[
  {code:'prior',era:'2014',classes:90,rows:90,deps:[]},
  {code:'small',era:'2014',classes:10,rows:10,deps:[]},
  {code:'large',era:'2014',classes:40,rows:45,deps:[]},
  {code:'tooBig',era:'2014',classes:60,rows:70,deps:[]},
  {code:'dependency',era:'2014',classes:50,rows:50,deps:[{code:'X'}]},
  {code:'new',era:'2024',classes:20,rows:22,deps:[]},
  {code:'nonclass',era:'2024',classes:0,rows:30,deps:[]},
  {code:'unknown',era:'unknown',classes:40,rows:40,deps:[]}
 ];
 const selectionId=(code:string)=>JSON.stringify(['homebrew',code]);
 const draft={fingerprint:'fixture',commits,sources:specs.map(s=>({id:selectionId(s.code),origin:'homebrew',source:s.code,observations:{resolverRows:s.rows,otherRootRows:0},coverage:{classFeature:{observed:s.classes}}}))};
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',corpusFingerprint:draft.fingerprint,commits,executable:false,candidates:specs.map(s=>({selectionId:selectionId(s.code),sourceId:s.code,path:s.code+'.json',status:'reviewRequired',editionCandidate:s.era,fileMetadataFingerprint:'fixture',dependencies:s.deps}))};
 const worksheet={...body,fingerprint:digest(body)};
 const result=prepareClassScaleBatch(draft,worksheet,new Set([selectionId('prior')]),{maxSourcesPerEra:2,maxRootRowsPerEra:50});
 expect(result.selected.map((x:{sourceId:string})=>x.sourceId)).toEqual(['large','new']);
 expect(result.summary.byEra['2014']).toEqual({eligible:3,eligibleClassRows:110,selected:1,rootRows:45,classRows:40,budgetBlocked:2});
 expect(result.summary.byEra['2024']).toMatchObject({eligible:1,selected:1,rootRows:22,classRows:20});
 expect(result).toMatchObject({runtimeEligible:false,executable:false});
 expect(prepareClassScaleBatch(draft,worksheet,new Set([selectionId('prior')]),{maxSourcesPerEra:2,maxRootRowsPerEra:50})).toEqual(result);
 expect(()=>prepareClassScaleBatch(draft,{...worksheet,corpusFingerprint:'stale'},new Set())).toThrow('functionalRehearsalBatchBindingMismatch');
});
export {};
