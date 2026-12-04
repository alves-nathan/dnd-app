const {parseBoundedSelector,matchBoundedSelector,bindSelectorCandidates}=require('../../scripts/5etools/functional-spell-selector');
test('interprets only positive level and school predicates, without expanding the upstream candidate universe',()=>{
 const raw={choose:'level=1;2|school=E;N',count:1};
 expect(parseBoundedSelector(raw)).toEqual({mode:'choose',predicates:{level:[1,2],school:['E','N']},count:1});
 expect(matchBoundedSelector(raw,{level:2,school:'N'})).toBe(true);
 expect(matchBoundedSelector(raw,{level:3,school:'N'})).toBe(false);
 expect(matchBoundedSelector(raw,{level:2,school:'A'})).toBe(false);
 for(const invalid of [{all:'level=1|class=Wizard'},{choose:'level=!1'},{choose:'level=1|level=2'},{choose:'level=1',count:0},{all:'school=unknown'},{all:'level=1',count:1}])expect(parseBoundedSelector(invalid)).toBeNull();
 const context={block:0,additionType:'known',levelKey:'1'};
 const rows=[{path:'/fixture',status:'selectorPending',raw,context}];
 const ownerRaw={additionalSpells:[{name:'Option',known:{1:[raw]}}]};
 const result=bindSelectorCandidates(rows,{level:2,school:'E'},{id:'owner'},ownerRaw,{subSubclasses:['Option']});
 expect(result).toHaveLength(1);
 expect(result[0]).toMatchObject({status:'boundedPredicateMatched',candidateUniverse:'notEstablished',grantAuthorized:false,runtimeEligible:false});
 expect(bindSelectorCandidates(rows,{level:2,school:'E'},{id:'owner'},ownerRaw,{subSubclasses:['Other']})).toEqual([]);
});
export {};
