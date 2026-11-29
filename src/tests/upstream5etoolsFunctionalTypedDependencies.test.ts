const {digest}=require('../../scripts/5etools/integrated-review');
const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
function fixture(){
 const source={rulesEra:'2024'},items=[
  {id:'class',kind:'class',source,payload:{featureIds:['feature'],progression:[{featureIds:['feature']}]}},
  {id:'feature',kind:'feature',source,payload:{classId:'class',prerequisite:{spellIds:['missing']}}},
  {id:'spell',kind:'spell',source,payload:{classIds:['feature','class']}},
  {id:'condition',kind:'condition',source,payload:{conditionId:'cond'}},
  {id:'creature',kind:'creatureStatBlock',source:{rulesEra:'2014'},payload:{actions:[{conditionIds:['cond']} ]}}
 ];
 const pack={id:'pack',items},body={schemaVersion:'dnd-upstream-functional-conversion.v1',runtimeEligible:false,commits:{},files:[{packId:'pack',items:items.length}],counts:{exportedItems:items.length},ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:pack.id,fingerprint:digest(i)}]}))};
 return {manifest:{...body,fingerprint:digest(body)},packs:[pack]};
}
test('inventories explicit typed references without inferring mechanical closure',()=>{
 const {manifest,packs}=fixture(),r=buildTypedDependencyReport(manifest,packs);
 expect(r.summary).toMatchObject({items:5,edges:7,byStatus:{resolvedIdentity:5,missingTarget:1,wrongKind:1},crossEra:1,unresolved:2});
 expect(r.edges.find((e:any)=>e.relation==='actionCondition')).toMatchObject({targetId:'cond',resolvedItemId:'condition',crossEra:true});
 expect(r).toMatchObject({semanticClosure:'notEstablished',complete:false,runtimeEligible:false});
 expect(buildTypedDependencyReport(manifest,packs)).toEqual(r);
 expect(()=>buildTypedDependencyReport(manifest,[])).toThrow('functionalTypedDependencyCoverageMismatch');
 const changed=JSON.parse(JSON.stringify(packs));changed[0].items[0].payload.featureIds=[];
 expect(()=>buildTypedDependencyReport(manifest,changed)).toThrow('functionalTypedDependencyItemMismatch');
});
