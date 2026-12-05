const {digest}=require('../../scripts/5etools/integrated-review');
const {createItemGroupSession}=require('../../scripts/5etools/functional-item-group-context');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const commit='2512db75eb48ef06f6190b086a82430887906dca',path='data/items.json',blob='fixture',commits={main:commit,homebrew:'brew',application:'app'};
 const data={item:[{name:'Alpha',source:'DMG'},{name:'Beta',source:'FIX'}],itemGroup:[{name:'Group',source:'FIX',items:['Alpha','Beta|FIX','Missing|FIX','Nested|FIX']},{name:'Nested',source:'FIX',items:['Beta|FIX']}]};
 const rows=Object.entries(data).flatMap(([kind,values])=>values.map((v,index)=>({origin:'main',path,kind,index,blob,rootArray:true,disposition:'included',sourceId:JSON.stringify(['main',v.source]),valueFingerprint:digest(v)})));
 const plan=seal({commits,rows});
 const items=data.item.map((v,index)=>({id:'item-'+index,kind:'equipment',provenance:{origin:'5etools',path,index,blob,commit,entityKey:JSON.stringify(['item',v.name.toLowerCase(),v.source.toLowerCase()])}}));
 const records=data.itemGroup.map((v,index)=>({id:'group-'+index,kind:'itemGroup',usage:'mechanicalReferencePending',sourceId:JSON.stringify(['main',v.source]),mechanicallyExecutable:false,content:v,provenance:{origin:'main',path,kind:'itemGroup',index,blob,commit,inputFingerprint:digest(v)}}));
 const ledger=rows.map(r=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,status:r.kind==='item'?'convertedReview':'mechanicalReferencePending',outputs:r.kind==='item'?[{id:items[r.index].id,packId:'items',fingerprint:digest(items[r.index])}]:[],...(r.kind==='itemGroup'?{referenceOutput:{id:records[r.index].id,packId:'refs',usage:records[r.index].usage,fingerprint:digest(records[r.index])}}:{})}));
 const manifest=seal({commits,bindings:{inputPlan:plan.fingerprint},ledger,complete:false,runtimeEligible:false});
 return {plan,manifest,packs:[{id:'items',items}],refs:[{id:'refs',records}],main:{commit,files:new Map([[path,blob]]),readJson:()=>data},data};
}
test('direct and nested group endpoints preserve missing declarations and require review',()=>{
 const f=fixture(),s=createItemGroupSession(f.plan,f.manifest,f.packs,f.refs,f.main);
 expect(s.prepared.summary).toMatchObject({groups:2,readyGroups:1,pendingGroups:1,declarations:5,boundDeclarations:4,pendingDeclarations:1,canonicalEndpoints:3,referenceEndpoints:1,defaultDeclarations:1});
 const g=s.prepared.groups[0],request={schemaVersion:'dnd-upstream-item-group-request.v1',contextFingerprint:s.prepared.fingerprint,coordinate:g.coordinate,ordinal:0,rulesEra:'2014'};
 const review={groupFingerprint:g.fingerprint,rulesEra:'2014',scope:'declaredMemberLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(request).reason).toBe('editionReviewPending');
 expect(s.evaluate({...request,editionReview:review})).toMatchObject({status:'contextSatisfied',result:{sourceBasis:'pinnedDefaultSource',endpoint:{id:'item-0'}},selectionAuthorized:false,inventoryWriteAuthorized:false});
 expect(s.evaluate({...request,ordinal:2,editionReview:review}).reason).toBe('memberEndpointPending');
 expect(s.evaluate({...request,ordinal:3,editionReview:review}).result.endpoint).toMatchObject({type:'reference',id:'group-1'});
 expect(s.evaluate({...request,editionReview:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>s.evaluate({...request,editionReview:{...review,groupFingerprint:'stale'}})).toThrow('functionalItemGroupEditionReviewMismatch');
});
test('rejects modified snapshot or canonical output',()=>{
 const f=fixture();f.data.item[0].name='changed';
 expect(()=>createItemGroupSession(f.plan,f.manifest,f.packs,f.refs,f.main)).toThrow('functionalItemGroupSnapshotMismatch');
 const g=fixture();g.packs[0].items[0].kind='weapon';
 expect(()=>createItemGroupSession(g.plan,g.manifest,g.packs,g.refs,g.main)).toThrow('functionalItemGroupItemMismatch');
});
export {};
