const {digest}=require('../../scripts/5etools/integrated-review');
const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
function fixture(){
 const source={rulesEra:'2024'},items:any[]=[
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

test('validates direct class progression and ownership without resolving era compatibility',()=>{
 const {packs}=fixture(),items=packs[0].items;
 const c=items[0],f=items[1];
 c.payload.progression=[{level:1,featureIds:['feature']}];
 Object.assign(f.payload,{levelGained:1});
 f.source={rulesEra:'2014'};
 const rebuild=()=>{
  const {manifest:old}=fixture(),{fingerprint,...body}=old;
  const next={...body,ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:'pack',fingerprint:digest(i)}]}))};
  return buildTypedDependencyReport({...next,fingerprint:digest(next)},packs);
 };
 const good=rebuild();
 expect(good.summary.classLinkContract).toMatchObject({owners:1,ownerStructuresVerified:1,checkedEdges:3,verifiedEdges:3,pendingEdges:0,unassessedEdges:4});
 expect(good.edges.find((e:any)=>e.relation==='progressionFeature')).toMatchObject({crossEra:true,classLinkContract:{status:'structureVerified',eraCompatibility:'reviewRequired',runtimeEligible:false}});
 expect(good.semanticClosure).toBe('notEstablished');
 c.payload.progression=[{level:2,featureIds:['feature']}];
 const wrongLevel=rebuild();
 expect(wrongLevel.summary.classLinkContract).toMatchObject({pendingEdges:2,byIssue:{featureLevelMismatch:2}});
 c.payload.progression=[{level:1,featureIds:[]}];
 expect(rebuild().summary.classLinkContract).toMatchObject({ownerStructuresPending:1,byIssue:{grantProgressionSetMismatch:1}});
 c.payload.progression=[{level:1,featureIds:['feature']}];
 Object.assign(f.payload,{classId:'missing-owner'});
 expect(rebuild().summary.classLinkContract).toMatchObject({pendingEdges:3,byIssue:{directFeatureOwnerMismatch:2,endpointPending:1}});
});
