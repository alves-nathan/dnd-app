const {digest}=require('../../scripts/5etools/integrated-review');
const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
const {buildIncrementalDependencyImpact,publicSummary}=require('../../scripts/5etools/functional-incremental-dependency-impact');
function fixture(change=false,remove=false){
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)},source={rulesEra:'2024'},sourceId=JSON.stringify(['main','FIX']);
 const items=[
  {id:'seed',kind:'feature',source,payload:{classId:'direct',label:change?'new':'old'}},
  {id:'direct',kind:'class',source,payload:{featureIds:remove?[]:['seed']}},
  {id:'transitive',kind:'spell',source,payload:{classIds:['direct']}},
  {id:'unrelated',kind:'spell',source,payload:{}}
 ];
 const rows=items.map((i,index)=>({origin:'main',path:'data/private-fixture.json',kind:i.kind,index,sourceId,lane:'resolverEntity',disposition:'included',valueFingerprint:digest(i)}));
 const pb={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits,bindings:{scope:'scope',corpus:'corpus'},rows};
 const plan={...pb,fingerprint:digest(pb)},pack={id:'pack',items};
 const ledger=rows.map((r,index)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),sourceId,lane:r.lane,inputFingerprint:r.valueFingerprint,status:'convertedReview',outputs:[{id:items[index].id,packId:pack.id,fingerprint:digest(items[index])}],diagnostics:[]}));
 const mb={schemaVersion:'dnd-upstream-functional-conversion.v1',scope:'privateReviewPacksOnly',complete:false,runtimeEligible:false,executable:false,commits,bindings:{...pb.bindings,inputPlan:plan.fingerprint},ledger,counts:{exportedItems:items.length},files:[{packId:pack.id,items:items.length,sha256:digest(pack)}],referenceFiles:[]};
 const manifest={...mb,fingerprint:digest(mb)},report=buildTypedDependencyReport(manifest,[pack]);
 return {plan,manifest,report};
}
function compare(a:ReturnType<typeof fixture>,b:ReturnType<typeof fixture>){
 return buildIncrementalDependencyImpact(a.plan,a.manifest,a.report,b.plan,b.manifest,b.report);
}
test('propagates changed identity evidence over reverse links with cycles and minimum distances',()=>{
 const a=fixture(),b=fixture(true),impact=compare(a,b);
 expect(impact.summary).toMatchObject({canonicalOutputChanges:1,changedEdgeSources:0,edges:{unchanged:3},before:{seeds:1,direct:1,transitive:1,affected:3},after:{seeds:1,direct:1,transitive:1,affected:3}});
 expect(impact.afterAffected).toEqual([{id:'direct',distance:1},{id:'seed',distance:0},{id:'transitive',distance:2}]);
 expect(impact).toMatchObject({semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 expect(compare(a,b)).toEqual(impact);
 expect(JSON.stringify(publicSummary(impact))).not.toContain('transitive","distance');
 expect(compare(a,a).summary).toMatchObject({requiresReview:false,before:{affected:0},after:{affected:0}});
});
test('reports removed edges without claiming identity migration or mixing snapshot graphs',()=>{
 const a=fixture(),b=fixture(false,true),impact=compare(a,b);
 expect(impact.summary).toMatchObject({canonicalOutputChanges:1,changedEdgeSources:1,edges:{removed:1,unchanged:2}});
 expect(impact.edgeChanges[0]).toMatchObject({status:'removed',before:{fromId:'direct',resolvedItemId:'seed'}});
 expect(impact.afterAffected).toEqual([{id:'direct',distance:0},{id:'seed',distance:1},{id:'transitive',distance:1}]);
 expect(()=>buildIncrementalDependencyImpact(a.plan,a.manifest,b.report,b.plan,b.manifest,b.report)).toThrow('functionalImpactReportBindingMismatch');
});
