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

test('raw impact distinguishes explicit references and defaults without propagating them mechanically',()=>{
 const {buildRawIncrementalImpact,publicSummary}=require('../../scripts/5etools/functional-incremental-raw-impact');
 const a=fixture(),b=fixture(true);
 function report(f:ReturnType<typeof fixture>,status:string,duplicate=false){
  const edge={fromId:'unrelated',family:'inline',path:'/payload/fixture',start:0,status,targetId:'seed',activation:'review-required'};
  const edges=duplicate?[edge,edge]:[edge],body={schemaVersion:'dnd-upstream-functional-raw-dependencies.v1',commits:f.plan.commits,inputPlan:f.plan.fingerprint,manifest:f.manifest.fingerprint,typedDependencies:f.report.fingerprint,scope:'selectedRootVersionCanonicalAndReferenceEndpointReview',summary:{items:4,edges:edges.length,byStatus:{[status]:edges.length},byFamily:{inline:edges.length}},edges,semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false};
  return {...body,fingerprint:digest(body)};
 }
 // The fixture has no reference packs; explicitly bind zero reference records.
 function bind(f:ReturnType<typeof fixture>){
  const {fingerprint,...mb}=f.manifest,body={...mb,counts:{...mb.counts,referenceRecords:0}},manifest={...body,fingerprint:digest(body)};
  const {fingerprint:tf,...tb}=f.report,typed={...tb,manifestFingerprint:manifest.fingerprint};
  return {...f,manifest,report:{...typed,fingerprint:digest(typed)}};
 }
 const left=bind(a),right=bind(b),lr=report(left,'resolvedIdentity',true),rr=report(right,'defaultIdentityCandidate');
 const result=buildRawIncrementalImpact(left.plan,left.manifest,left.report,lr,right.plan,right.manifest,right.report,rr);
 expect(result.summary).toMatchObject({changedOutputs:1,changedObservationSources:1,observationLocations:{changed:1},before:{explicitConsumers:1,explicitEdges:2,candidateEdges:0},after:{explicitConsumers:0,candidateConsumers:1,candidateEdges:1}});
 expect(result.changes[0].before).toHaveLength(2);
 expect(result).toMatchObject({complete:false,runtimeEligible:false,scope:'directRawObservationImpactOnly'});
 expect(JSON.stringify(publicSummary(result))).not.toContain('/payload/fixture');
 expect(()=>buildRawIncrementalImpact(left.plan,left.manifest,left.report,rr,right.plan,right.manifest,right.report,rr)).toThrow('functionalRawImpactBindingMismatch');
});
