const {digest}=require('../../scripts/5etools/integrated-review');
const {createItemGroupSession}=require('../../scripts/5etools/functional-item-group-context');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const commit='2512db75eb48ef06f6190b086a82430887906dca',path='data/items.json',blob='fixture',commits={main:commit,homebrew:'brew',application:'app'};
 const data={item:[{name:'Alpha',source:'DMG'},{name:'Beta',source:'FIX'}],itemGroup:[{name:'Group',source:'FIX',items:['Alpha','Beta|FIX','Missing|FIX','Nested|FIX']},{name:'Nested',source:'FIX',items:['Beta|FIX']}]};
 const rows=Object.entries(data).flatMap(([kind,values])=>values.map((v,index)=>({origin:'main',path,kind,index,blob,rootArray:true,disposition:'included',sourceId:JSON.stringify(['main',v.source]),valueFingerprint:digest(v)})));
 const plan=seal({commits,rows});
 const items=data.item.map((v,index)=>({id:'item-'+index,kind:'equipment',provenance:{origin:'5etools',path,index,blob,commit,entityKey:JSON.stringify(['item',v.name.toLowerCase(),v.source.toLowerCase()])}}));
 const records=data.itemGroup.map((v,index)=>({id:'group-'+index,kind:'itemGroup',usage:'mechanicalReferencePending',sourceId:JSON.stringify(['main',v.source]),activation:'review-required',mechanicallyExecutable:false,content:v,provenance:{origin:'main',path,kind:'itemGroup',index,blob,commit,inputFingerprint:digest(v)}}));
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


test('preserved canonical and isolated Homebrew fallbacks never become item group endpoints',()=>{
 const f=fixture(),{fingerprint:pf,...pb}=f.plan,{fingerprint:mf,...mb}=f.manifest;
 const binding=(path:string,extra={})=>({path,blob:'brew-blob',classification:'homebrew',rulesEra:'2014',activation:'review-required',distribution:'blocked',...extra});
 const values=[{name:'Missing',source:'FIX'},{name:'Isolated',source:'FIX',items:['Beta|FIX']}];
 const descriptors=values.map((value,index)=>({origin:'homebrew',path:'brew-'+index+'.json',kind:index?'itemGroup':'item',index:0,blob:'brew-blob',rootArray:true,attribution:'explicitRecord',lane:index?'unscannedEntity':'resolverEntity',disposition:'included',sourceId:JSON.stringify(['homebrew','FIX']),valueFingerprint:digest(value),homebrewReview:binding('brew-'+index+'.json',index?{identityBasis:'isolatedPhysicalDeclaration'}:{})}));
 const plan=seal({...pb,rows:[...pb.rows,...descriptors]});
 const records=descriptors.map((r,index)=>({id:'fallback-'+index,kind:r.kind,usage:'mechanicalReferencePending',sourceId:r.sourceId,activation:'review-required',mechanicallyExecutable:false,content:values[index],provenance:{origin:r.origin,path:r.path,kind:r.kind,index:r.index,blob:r.blob,commit:plan.commits.homebrew,inputFingerprint:r.valueFingerprint,homebrewReview:r.homebrewReview,...(index?{physicalConversionFallback:true,isolatedIdentityReview:true}:{canonicalConversionFallback:true})}}));
 const ledger=descriptors.map((r,i)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,status:'homebrewPending',outputs:[],referenceOutput:{id:records[i].id,packId:'fallback-pack',usage:records[i].usage,fingerprint:digest(records[i])}}));
 const body={...mb,bindings:{inputPlan:plan.fingerprint},canonicalFallback:'inputBound',physicalFallback:'inputBound',ledger:[...mb.ledger,...ledger]};
 const refs=[...f.refs,{id:'fallback-pack',records}];
 const result=createItemGroupSession(plan,seal(body),f.packs,refs,f.main);
 expect(result.prepared.summary).toMatchObject({preservedFallbacks:2,groups:2,boundDeclarations:4,pendingDeclarations:1});
 expect(result.prepared.groups[0].members[2].status).toBe('endpointPending');
 expect(()=>createItemGroupSession(plan,seal({...body,canonicalFallback:undefined}),f.packs,refs,f.main)).toThrow('functionalItemGroupFallbackMismatch');
 expect(()=>createItemGroupSession(plan,seal(body),f.packs,f.refs,f.main)).toThrow('functionalItemGroupCoverageMismatch');
});


test('exact expanded-name witness is a locally reviewed candidate, not a direct or global alias',()=>{
 const f=fixture(),{fingerprint:pf,...pb}=f.plan,{fingerprint:mf,...mb}=f.manifest;
 const template={origin:'main',path:'data/magicvariants.json',kind:'magicvariant',index:0,disposition:'included',valueFingerprint:'template-hash'},base={origin:'main',path:'data/items-base.json',kind:'baseitem',index:0,disposition:'included',rootArray:true,blob:'base-blob',sourceId:JSON.stringify(['main','FIX']),valueFingerprint:digest({name:'Base',source:'FIX'})};
 const key=(r:any)=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
 const plan=seal({...pb,rows:[...pb.rows,template,base]});
 const output={id:'expanded',packId:'variants',fingerprint:'expanded-hash'};
 const manifest=seal({...mb,bindings:{inputPlan:plan.fingerprint},ledger:[...mb.ledger,{coordinate:key(template),inputFingerprint:template.valueFingerprint,status:'convertedReview',outputs:[output]},{coordinate:key(base),sourceId:base.sourceId,inputFingerprint:base.valueFingerprint,status:'convertedReview',outputs:[]}]});
 const record={template:key(template),base:key(base),templateFingerprint:template.valueFingerprint,baseFingerprint:base.valueFingerprint,name:'Missing',source:'FIX',id:output.id,packId:output.packId,outputFingerprint:output.fingerprint,ledgerStatus:'convertedReview'};
 const index=seal({bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},records:[record],reviewOnly:true});
 const main={...f.main,files:new Map([...f.main.files,[base.path,base.blob]]),readJson:(path:string)=>path===base.path?{baseitem:[{name:'Base',source:'FIX'}]}:f.data};
 const s=createItemGroupSession(plan,manifest,f.packs,f.refs,main,index);
 expect(s.prepared.summary).toMatchObject({variantCandidates:1,boundDeclarations:4,pendingDeclarations:1});
 const g=s.prepared.groups[0],w=g.members[2].variantWitness,q={schemaVersion:'dnd-upstream-item-group-request.v1',contextFingerprint:s.prepared.fingerprint,coordinate:g.coordinate,ordinal:2,rulesEra:'2014'};
 const review={groupFingerprint:g.fingerprint,rulesEra:'2014',scope:'declaredMemberLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 const vr={...review,scope:'localGroupMemberCandidateOnly',witnessFingerprint:w.fingerprint};
 expect(s.evaluate({...q,editionReview:review}).reason).toBe('memberEndpointPending');
 expect(s.evaluate({...q,editionReview:review,variantReview:vr})).toMatchObject({status:'contextSatisfied',reason:'reviewedLocalVariantCandidate',selectionAuthorized:false});
 expect(()=>s.evaluate({...q,editionReview:review,variantReview:{...vr,witnessFingerprint:'stale'}})).toThrow('functionalItemGroupVariantReviewMismatch');
});
export {};
