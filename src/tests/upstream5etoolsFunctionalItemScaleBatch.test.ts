
const {digest}=require('../../scripts/5etools/integrated-review');
const {prepareItemScaleBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
test('item scale covers base items, ordinary items and variant templates under the same budget',()=>{
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
 const specs=[{code:'prior',era:'2014',item:30,baseitem:20,magicvariant:10,other:0},{code:'large',era:'2014',item:10,baseitem:15,magicvariant:15,other:5},{code:'small',era:'2014',item:25,baseitem:0,magicvariant:0,other:0},{code:'new',era:'2024',item:0,baseitem:0,magicvariant:20,other:0},{code:'nonitem',era:'2024',item:0,baseitem:0,magicvariant:0,other:20}];
 const id=(code:string)=>JSON.stringify(['homebrew',code]);
 const draft={fingerprint:'fixture',commits,sources:specs.map(s=>({id:id(s.code),origin:'homebrew',source:s.code,observations:{resolverRows:s.item+s.baseitem+s.magicvariant+s.other,otherRootRows:0},coverage:{item:{observed:s.item},baseitem:{observed:s.baseitem},magicvariant:{observed:s.magicvariant}}}))};
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',corpusFingerprint:draft.fingerprint,commits,executable:false,candidates:specs.map(s=>({selectionId:id(s.code),sourceId:s.code,path:s.code+'.json',status:'reviewRequired',editionCandidate:s.era,fileMetadataFingerprint:'fixture',dependencies:[]}))};
 const worksheet={...body,fingerprint:digest(body)};
 const result=prepareItemScaleBatch(draft,worksheet,new Set([id('prior')]),{maxSourcesPerEra:2,maxRootRowsPerEra:50});
 expect(result.selected.map((x:{sourceId:string})=>x.sourceId)).toEqual(['large','new']);
 expect(result.summary.byEra['2014']).toMatchObject({eligible:2,eligibleFamilyRows:65,selected:1,rootRows:45,familyRows:40,budgetBlocked:1});
 expect(result.summary.byEra['2024']).toMatchObject({eligible:1,selected:1,familyRows:20});
 expect(result).toMatchObject({runtimeEligible:false,executable:false});
});
export {};
