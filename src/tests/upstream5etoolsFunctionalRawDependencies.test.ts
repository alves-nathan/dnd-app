const {digest}=require('../../scripts/5etools/integrated-review');
const {identity}=require('../../scripts/5etools/resolver');
const {buildRawDependencyReport}=require('../../scripts/5etools/functional-raw-dependencies');
function fixture(){
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)},file='data/spells/spells-fixture.json',blob='d'.repeat(40);
 const raw=[{name:'One',source:'PHB',entries:['{@spell Two|PHB}, {@spell Two}, {@spell Missing|PHB}, {@filter test|spells}']},{name:'Two',source:'PHB'},{name:'Missing',source:'PHB'}];
 const rows=raw.map((v,index)=>({origin:'main',path:file,blob,kind:'spell',index,rootArray:true,lane:'resolverEntity',disposition:index===2?'sourcePending':'included',valueFingerprint:digest(v)}));
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',commits,executable:false,rows},plan={...body,fingerprint:digest(body)};
 const items=raw.slice(0,2).map((v,index)=>({id:'spell-'+index,kind:'spell',source:{rulesEra:'2014'},provenance:{origin:'5etools',entityKey:identity('spell',v),path:file,index,blob},payload:{mechanics:{upstreamSpell:JSON.parse(JSON.stringify(v))}}}));
 const pack={id:'pack',items},manifestBody={schemaVersion:'dnd-upstream-functional-conversion.v1',commits,bindings:{inputPlan:plan.fingerprint},runtimeEligible:false,counts:{exportedItems:items.length},files:[{packId:pack.id,items:items.length}],ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:pack.id,fingerprint:digest(i)}]}))};
 const manifest={...manifestBody,fingerprint:digest(manifestBody)},snapshots={main:{commit:commits.main,files:new Map([[file,blob]]),readJson:()=>({spell:raw})}};
 return {plan,manifest,packs:[pack],snapshots,raw};
}
test('reviews raw tags against selected exact roots without default or unselected identity promotion',()=>{
 const {plan,manifest,packs,snapshots}=fixture(),r=buildRawDependencyReport(plan,manifest,packs,snapshots);
 expect(r.summary).toMatchObject({items:2,selectedRoots:2,indexedRoots:2,edges:4,resolvedIdentity:1,byStatus:{resolvedIdentity:1,defaultIdentityCandidate:1,missingSelectedRootIdentity:1,specialTagPending:1}});
 expect(r.edges.find((e:any)=>e.status==='resolvedIdentity')).toMatchObject({targetId:'spell-1',family:'inline'});
 expect(r).toMatchObject({complete:false,runtimeEligible:false,semanticClosure:'notEstablished'});
 expect(buildRawDependencyReport(plan,manifest,packs,snapshots)).toEqual(r);
});
test('fails closed when selected raw input changes',()=>{
 const {plan,manifest,packs,snapshots,raw}=fixture();
 raw[1].name='Changed';
 expect(()=>buildRawDependencyReport(plan,manifest,packs,snapshots)).toThrow('functionalRawDependencyInputMismatch');
});

test('rejects altered canonical items before evaluating raw snapshot identity',()=>{
 const {plan,manifest,packs,snapshots}=fixture();
 packs[0].items[1].payload.mechanics.upstreamSpell.name='Changed canonical payload';
 expect(()=>buildRawDependencyReport(plan,manifest,packs,snapshots)).toThrow('functionalTypedDependencyItemMismatch');
});

test('resolves only input-bound reference endpoints, with explicit defaults still candidates',()=>{
 const {plan,manifest,packs,snapshots}=fixture();
 const value={name:'Fixture Action',source:'PHB'},file='data/actions.json',blob='e'.repeat(40),sourceId=JSON.stringify(['main','PHB']);
 const descriptor={...plan.rows[0],path:file,blob,kind:'action',index:0,sourceId,valueFingerprint:digest(value)};
 const {fingerprint:pf,...pb}=plan,body={...pb,rows:[...pb.rows,descriptor]},extended={...body,fingerprint:digest(body)};
 const originalRead=snapshots.main.readJson;
 snapshots.main.files.set(file,blob);
 const snapshot={...snapshots.main,readJson:(p:string)=>p===file?{action:[value]}:originalRead()};
 const reference={id:'reference-action',sourceId,kind:'action',usage:'mechanicalReferencePending',activation:'review-required',mechanicallyExecutable:false,content:value,provenance:{origin:'main',path:file,kind:'action',index:0,blob,commit:plan.commits.main,inputFingerprint:digest(value)}};
 const rp={id:'reference-pack',records:[reference]};
 const item=packs[0].items[0];item.payload.mechanics.upstreamSpell.entries=['{@action Fixture Action|PHB} {@action Fixture Action}'];
 const {fingerprint:mf,...mb}=manifest;
 const ledger=[...mb.ledger.map((l:any)=>({...l,outputs:l.outputs.map((o:any)=>o.id===item.id?{...o,fingerprint:digest(item)}:o)})),{coordinate:JSON.stringify(['main',file,'action',0]),status:'mechanicalReferencePending',outputs:[],referenceOutput:{id:reference.id,packId:rp.id,usage:reference.usage,fingerprint:digest(reference)}}];
 const m={...mb,bindings:{inputPlan:extended.fingerprint},ledger},sealed={...m,fingerprint:digest(m)};
 const r=buildRawDependencyReport(extended,sealed,packs,{main:snapshot},[rp]);
 expect(r.summary).toMatchObject({referenceEndpoints:1,resolvedReferenceIdentity:1,defaultReferenceIdentityCandidate:1,resolvedIdentity:0});
 expect(r.edges[0]).toMatchObject({status:'resolvedReferenceIdentity',targetId:reference.id,targetUsage:'mechanicalReferencePending',targetEra:'unknown'});
 expect(r.edges[1]).toMatchObject({status:'defaultReferenceIdentityCandidate'});
 expect(buildRawDependencyReport(extended,sealed,packs,{main:snapshot}).summary.byStatus).toEqual({targetNotEmitted:2});
 const tampered={...reference,content:{...value,name:'changed'}};
 expect(()=>buildRawDependencyReport(extended,sealed,packs,{main:snapshot},[{...rp,records:[tampered]}])).toThrow('functionalRawReferenceEndpointMismatch');
});
