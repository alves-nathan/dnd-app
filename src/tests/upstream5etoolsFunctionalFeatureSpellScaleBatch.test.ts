
const {digest}=require('../../scripts/5etools/integrated-review');
const {prepareFeatureSpellScaleBatch}=require('../../scripts/5etools/functional-homebrew-rehearsal-batch');
test('feature and spell scale shares a fixed per-era budget without replacing or repeating sources',()=>{
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
 const specs=[
  {code:'prior',era:'2014',feat:40,optionalfeature:0,spell:0,other:0},
  {code:'mixed',era:'2014',feat:12,optionalfeature:10,spell:3,other:0},
  {code:'featSmall',era:'2014',feat:4,optionalfeature:0,spell:0,other:0},
  {code:'spellLarge',era:'2014',feat:0,optionalfeature:0,spell:22,other:0},
  {code:'spellSmall',era:'2014',feat:0,optionalfeature:0,spell:4,other:0},
  {code:'newFeat',era:'2024',feat:0,optionalfeature:8,spell:0,other:0},
  {code:'newSpell',era:'2024',feat:0,optionalfeature:0,spell:9,other:0},
  {code:'unrelated',era:'2024',feat:0,optionalfeature:0,spell:0,other:10}
 ];
 const id=(code:string)=>JSON.stringify(['homebrew',code]);
 const draft={fingerprint:'fixture',commits,sources:specs.map(s=>({id:id(s.code),origin:'homebrew',source:s.code,observations:{resolverRows:s.feat+s.optionalfeature+s.spell+s.other,otherRootRows:0},coverage:{feat:{observed:s.feat},optionalfeature:{observed:s.optionalfeature},spell:{observed:s.spell}}}))};
 const body={schemaVersion:'dnd-upstream-functional-review-worksheet.v1',corpusFingerprint:draft.fingerprint,commits,executable:false,candidates:specs.map(s=>({selectionId:id(s.code),sourceId:s.code,path:s.code+'.json',status:'reviewRequired',editionCandidate:s.era,fileMetadataFingerprint:'fixture',dependencies:[]}))};
 const worksheet={...body,fingerprint:digest(body)},prior=new Set([id('prior')]),options={maxSourcesPerEra:2,maxRootRowsPerEra:49};
 const result=prepareFeatureSpellScaleBatch(draft,worksheet,prior,options);
 expect(result.selected.map((x:{sourceId:string})=>x.sourceId)).toEqual(['mixed','newFeat','spellLarge','newSpell']);
 expect(result.summary.byEra).toEqual({'2014':{selected:2,rootRows:47,featureRows:22,spellRows:22},'2024':{selected:2,rootRows:17,featureRows:8,spellRows:9}});
 expect(result.summary.features.maxRootRowsPerEra).toBe(25);
 expect(result.summary.spells.maxRootRowsPerEra).toBe(24);
 expect(result.summary.spells.byEra['2014'].eligible).toBe(2);
 expect(result).toMatchObject({runtimeEligible:false,executable:false});
 expect(prepareFeatureSpellScaleBatch(draft,worksheet,prior,options)).toEqual(result);
 expect(prepareFeatureSpellScaleBatch(draft,worksheet,prior,{maxSourcesPerEra:0,maxRootRowsPerEra:0}).selected).toEqual([]);
 expect(()=>prepareFeatureSpellScaleBatch(draft,worksheet,prior,{maxRootRowsPerEra:-1})).toThrow('functionalRehearsalBatchBudgetInvalid');
});
export {};
