const {parseBoundedSelector,matchBoundedSelector,bindSelectorCandidates}=require('../../scripts/5etools/functional-spell-selector');
test('interprets only positive level and school predicates, without expanding the upstream candidate universe',()=>{
 const raw={choose:'level=1;2|school=E;N',count:1};
 expect(parseBoundedSelector(raw)).toEqual({mode:'choose',predicates:{level:[1,2],school:['E','N']},count:1});
 expect(matchBoundedSelector(raw,{level:2,school:'N'})).toBe(true);
 expect(matchBoundedSelector(raw,{level:3,school:'N'})).toBe(false);
 expect(matchBoundedSelector(raw,{level:2,school:'A'})).toBe(false);
 for(const invalid of [{all:'level=1|class=Artificer'},{choose:'level=!1'},{choose:'level=1|level=2'},{choose:'level=1',count:0},{all:'school=unknown'},{all:'level=1',count:1}])expect(parseBoundedSelector(invalid)).toBeNull();
 const context={block:0,additionType:'known',levelKey:'1'};
 const rows=[{path:'/fixture',status:'selectorPending',raw,context}];
 const ownerRaw={additionalSpells:[{name:'Option',known:{1:[raw]}}]};
 const result=bindSelectorCandidates(rows,{level:2,school:'E'},{id:'owner'},ownerRaw,{subSubclasses:['Option']});
 expect(result).toHaveLength(1);
 expect(result[0]).toMatchObject({status:'boundedPredicateMatched',candidateUniverse:'notEstablished',grantAuthorized:false,runtimeEligible:false});
 expect(bindSelectorCandidates(rows,{level:2,school:'E'},{id:'owner'},ownerRaw,{subSubclasses:['Other']})).toEqual([]);
});
export {};

test('binds standard class predicates only to verified direct list relationships',()=>{
 const {buildClassSelectorIndex}=require('../../scripts/5etools/functional-spell-selector');
 const spell={id:'spell',provenance:{origin:'5etools'}};
 const cls={id:'wizard',kind:'class',name:'Wizard',provenance:{origin:'5etools'},payload:{mechanics:{upstreamClassRecord:{name:'Wizard',source:'XPHB'}}}};
 const items=new Map<string,any>([['spell',spell],['wizard',cls]]);
 const edge={fromId:'spell',resolvedItemId:'wizard',relation:'spellClass',status:'resolvedIdentity',remainingLinkContract:{status:'structureVerified'},fromEra:'2024',targetEra:'2024',spellListCondition:{kind:'unconditional'}};
 const raw={choose:'level=1|class=Wizard;Cleric',count:1};
 expect(parseBoundedSelector(raw)).toEqual({mode:'choose',predicates:{level:[1],class:['CLERIC','WIZARD']},count:1});
 const evidence=buildClassSelectorIndex(items,[edge]).get('spell');
 expect(evidence).toMatchObject([{classId:'wizard',className:'WIZARD',source:'XPHB'}]);
 expect(matchBoundedSelector(raw,{level:1,school:'E'},evidence)).toBe(true);
 expect(matchBoundedSelector(raw,{level:1,school:'E'},[])).toBe(false);
 expect(matchBoundedSelector(raw,{level:2,school:'E'},evidence)).toBe(false);
 for(const bad of [{...edge,relation:'spellClassVariant'},{...edge,targetEra:'2014'},{...edge,spellListCondition:{kind:'publicationDefined',unqualified:false,sources:['SUP']}},{...edge,remainingLinkContract:{status:'structurePending'}}])expect(buildClassSelectorIndex(items,[bad]).size).toBe(0);
 expect(buildClassSelectorIndex(items,[{...edge,spellListCondition:{kind:'publicationDefined',unqualified:true,sources:['SUP']}}]).size).toBe(1);
});
