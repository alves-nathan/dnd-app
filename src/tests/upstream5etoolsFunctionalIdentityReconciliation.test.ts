
const {digest}=require('../../scripts/5etools/integrated-review');
const {buildIdentityReconciliation}=require('../../scripts/5etools/functional-identity-reconciliation');
const seal=(body:Record<string,unknown>)=>({...body,fingerprint:digest(body)});
test('distinguishes exact cross-origin duplicates from divergent, ambiguous and absent identities without changing dispositions',()=>{
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)},sourceId=(origin:string)=>JSON.stringify([origin,'FIX']);
 const exact={name:'Exact',source:'FIX',entries:['Fixture.']},different={name:'Different',source:'FIX',entries:['Original.']},ambiguous={name:'Ambiguous',source:'FIX'};
 const main=[exact,different,ambiguous,ambiguous],brew=[exact,{...different,entries:['Changed.']},ambiguous,{name:'Absent',source:'FIX'},{source:'FIX'}];
 const files={main:'data/spells/spells-fixture.json',homebrew:'spell/fixture.json'},blob='d'.repeat(40);
 const rows=[...main.map((v,index)=>({origin:'main',path:files.main,blob,kind:'spell',index,rootArray:true,lane:'resolverEntity',sourceId:sourceId('main'),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(v)})),...brew.map((v,index)=>({origin:'homebrew',path:files.homebrew,blob,kind:'spell',index,rootArray:true,lane:'resolverEntity',sourceId:sourceId('homebrew'),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(v)}))];
 const plan=seal({schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits,bindings:{corpus:'fixture'},rows});
 const ledger=rows.map(r=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,lane:r.lane,status:r.origin==='homebrew'?'homebrewPending':r.index===0?'convertedReview':'conversionPending',outputs:r.origin==='main'&&r.index===0?[{id:'fixture-id',packId:'fixture-pack',fingerprint:'fixture'}]:[]}));
 const manifest=seal({schemaVersion:'dnd-upstream-functional-conversion.v1',commits,bindings:{inputPlan:plan.fingerprint},runtimeEligible:false,executable:false,validation:{status:'stagingValid'},ledger});
 const worksheet=seal({schemaVersion:'dnd-upstream-functional-review-worksheet.v1',commits,corpusFingerprint:'fixture',executable:false,candidates:[{selectionId:sourceId('homebrew'),status:'identityPending',reasons:['mainNamespaceCollision']}]});
 const snapshots={main:{commit:commits.main,files:new Map([[files.main,blob]]),readJson:()=>({spell:main})},homebrew:{commit:commits.homebrew,files:new Map([[files.homebrew,blob]]),readJson:()=>({spell:brew})}};
 const result=buildIdentityReconciliation(plan,manifest,snapshots,worksheet);
 expect(result.summary).toEqual({pendingSources:1,observedSources:1,rows:5,byStatus:{exactRawEquivalent:1,differentRawContent:1,ambiguousMainIdentity:1,noMainIdentity:1,invalidIdentity:1},exactWithReviewOutput:1});
 expect(result.rows.find((r:any)=>r.status==='exactRawEquivalent')).toMatchObject({ledgerStatus:'homebrewPending',mainReviewOutput:{id:'fixture-id'},main:{ledgerStatus:'convertedReview'}});
 expect(result).toMatchObject({approval:false,complete:false,runtimeEligible:false,executable:false,identityMigration:'notEstablished'});
 expect(buildIdentityReconciliation(plan,manifest,snapshots,worksheet)).toEqual(result);
 brew[0]={...exact,name:'Tampered'};
 expect(()=>buildIdentityReconciliation(plan,manifest,snapshots,worksheet)).toThrow('functionalIdentityReconciliationInputMismatch');
});
