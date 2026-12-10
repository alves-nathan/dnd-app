const {digest}=require('../../scripts/5etools/integrated-review');
const {buildItemMechanicalContext,projectItemFields}=require('../../scripts/5etools/functional-item-mechanical-context');
test('literal item facts never apply bonuses or interpret arbitrary expressions',()=>{
 const fields=projectItemFields({bonusWeapon:'+2',bonusWeaponAttack:'PB',bonusAc:-1,charges:5,rechargeAmount:'1d4 + 1',attachedSpells:['Light|PHB']});
 expect(fields.find((x:any)=>x.path==='/bonusWeapon').projection.value).toBe(2);
 expect(fields.find((x:any)=>x.path==='/bonusWeaponAttack').status).toBe('fieldPending');
 expect(fields.find((x:any)=>x.path==='/rechargeAmount').projection).toMatchObject({kind:'boundedDiceDeclaration',count:1,sides:4,add:1,randomRollAuthorized:false});
 expect(fields.find((x:any)=>x.path==='/attachedSpells').status).toBe('fieldPending');
});
test('variant field filtering preserves exactly the projected subset without hashing excluded payloads',()=>{
 const raw={bonusWeapon:'+2',bonusWeaponAttack:'PB',charges:5,rechargeAmount:'1d4 + 1',weight:0,value:100,entries:['Fixture'],attachedSpells:['Light|PHB']};
 const onlyFields=new Set(['bonusWeapon','bonusWeaponAttack','charges','rechargeAmount','weight','value']);
 expect(projectItemFields(raw,{onlyFields})).toEqual(projectItemFields(raw).filter((f:any)=>onlyFields.has(f.path.slice(1))));
 const cyclic:Record<string,unknown>={};cyclic.self=cyclic;
 expect(projectItemFields({...raw,entries:cyclic},{onlyFields})).toEqual(projectItemFields(raw,{onlyFields}));
 expect(projectItemFields(raw,{onlyFields:new Set()})).toEqual([]);
});
test('custom currency values remain pending even when numeric',()=>{
 expect(projectItemFields({value:125,currencyConversion:'FIXC',weight:1})).toEqual(expect.arrayContaining([expect.objectContaining({path:'/value',status:'fieldPending'}),expect.objectContaining({path:'/weight',status:'literalVerified'})]));
});
test('direct physical charge budgets are hypothetical, edition reviewed and input bound',()=>{
 const raw={name:'Fixture',source:'BREW',charges:5},commit='commit',path='brew.json',blob='blob',sourceId='["homebrew","BREW"]';
 const row={origin:'homebrew',path,kind:'item',index:0,blob,sourceId,disposition:'included',valueFingerprint:digest(raw)};
 const coordinate=JSON.stringify(['homebrew',path,'item',0]);
 const item={id:'item',kind:'magicItem',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path,index:0,blob,commit},payload:{mechanics:{upstreamItem:raw}},metadata:{}};
 const plan={fingerprint:'plan',commits:{homebrew:commit},rows:[row]},manifest={fingerprint:'manifest',ledger:[{coordinate,status:'partialReview',diagnostics:['homebrewItemMechanicsReviewPending'],inputFingerprint:row.valueFingerprint,sourceId,outputs:[{id:item.id,packId:'pack',fingerprint:digest(item)}]}]};
 const snapshots={homebrew:{commit,files:new Map([[path,blob]]),readJson:()=>({item:[raw]})}},packs=[{id:'pack',items:[item]}];
 const session=buildItemMechanicalContext(plan,manifest,packs,snapshots),f=session.prepared.owners[0].fields[0];
 const q={schemaVersion:'dnd-upstream-item-mechanical-request.v1',contextFingerprint:session.prepared.fingerprint,ownerId:item.id,path:'/charges',rulesEra:'2014',operation:'hypotheticalChargeBudget',used:4,requested:1};
 const review={fieldFingerprint:f.fingerprint,rulesEra:'2014',scope:q.operation,compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(session.evaluate(q).reason).toBe('editionReviewPending');
 expect(session.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{remaining:1},consumeAuthorized:false,rechargeAuthorized:false,writeAuthorized:false});
 expect(session.evaluate({...q,review,used:5}).reason).toBe('hypotheticalCapacityExceeded');
 expect(session.evaluate({...q,review,used:6}).reason).toBe('usedExceedsCapacity');
 expect(()=>session.evaluate({...q,review:{...review,scope:'fieldLookup'}})).toThrow('functionalItemMechanicalReviewMismatch');
 const shared=buildItemMechanicalContext(plan,manifest,packs,snapshots,{sharedReadOnly:true});
 expect(shared.prepared).toEqual(session.prepared);
 expect(Object.isFrozen(shared.prepared.owners[0].fields[0].projection)).toBe(true);
 expect(Reflect.set(shared.prepared.owners[0].fields[0].projection,'value',99)).toBe(false);
 expect(shared.evaluate({...q,review})).toEqual(session.evaluate({...q,review}));
 expect(Object.isFrozen(raw)).toBe(false);
 expect(Reflect.set(session.prepared.owners[0].fields[0].projection,'value',99)).toBe(true);
 expect(session.evaluate({...q,review})).toEqual(shared.evaluate({...q,review}));
 raw.charges=6;
 expect(()=>buildItemMechanicalContext(plan,manifest,packs,snapshots)).toThrow('functionalItemMechanicalBindingMismatch');
});
export {};
