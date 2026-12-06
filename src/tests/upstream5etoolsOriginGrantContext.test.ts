const {digest}=require('../../scripts/5etools/integrated-review');
const {projectOriginGrantFields,buildOriginGrantContext}=require('../../scripts/5etools/functional-origin-grant-context');
test('separates alternatives and rejects open or overlapping choices',()=>{
 const rows=projectOriginGrantFields({skillProficiencies:[{athletics:true,choose:{from:['arcana','history'],count:1}},{any:2},{athletics:true,choose:{from:['athletics'],count:1}}],ability:[{str:2,choose:{from:['dex','con'],amount:1}},{choose:{weighted:{from:['str','dex','con'],weights:[2,1]}}}],additionalSpells:[{}]},'race');
 expect(rows.filter((f:any)=>f.path.startsWith('/skillProficiencies')).map((f:any)=>f.status)).toEqual(['literalVerified','fieldPending','fieldPending']);
 expect(rows.find((f:any)=>f.path==='/ability/0').projection.fixed).toEqual([{ability:'str',amount:2}]);
 expect(rows.find((f:any)=>f.path==='/ability/1').projection.kind).toBe('weightedAbilityDeclaration');
 expect(rows.find((f:any)=>f.path==='/additionalSpells').status).toBe('fieldPending');
});
test('finite choice validates only shape with an explicit review',()=>{
 const raw={name:'Fixture',source:'BREW',skillProficiencies:[{choose:{from:['arcana','history'],count:1}}]},path='brew.json',blob='blob',commit='commit',sourceId='["homebrew","BREW"]';
 const row={origin:'homebrew',path,kind:'race',index:0,blob,sourceId,disposition:'included',valueFingerprint:digest(raw)},coordinate=JSON.stringify(['homebrew',path,'race',0]);
 const item={id:'species',kind:'species',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path,index:0,blob,commit},payload:{mechanics:{upstreamOrigin:raw}},metadata:{}};
 const plan={fingerprint:'plan',commits:{homebrew:commit}},manifest={fingerprint:'manifest',ledger:[{coordinate,status:'partialReview',diagnostics:['homebrewOriginSemanticsReviewPending'],inputFingerprint:row.valueFingerprint,sourceId,outputs:[{id:item.id,packId:'pack',fingerprint:digest(item)}]}]};
 const snapshots={homebrew:{commit,files:new Map([[path,blob]]),readJson:()=>({race:[raw]})}};
 const session=buildOriginGrantContext(plan,manifest,[{id:'pack',items:[item]}],snapshots,new Map([[coordinate,row]])),f=session.prepared.owners[0].fields[0];
 const q={schemaVersion:'dnd-upstream-origin-grant-request.v1',contextFingerprint:session.prepared.fingerprint,ownerId:item.id,path:f.path,rulesEra:'2014',operation:'selection',selected:['arcana']};
 const review={fieldFingerprint:f.fingerprint,rulesEra:'2014',scope:'selection',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(session.evaluate(q).reason).toBe('editionReviewPending');
 expect(session.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',grantAuthorized:false,selectionAuthorized:false,allocationAuthorized:false,writeAuthorized:false});
 expect(session.evaluate({...q,review,selected:['arcana','arcana']}).status).toBe('contextNotSatisfied');
 expect(session.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 raw.skillProficiencies[0].choose.count=2;
 expect(()=>buildOriginGrantContext(plan,manifest,[{id:'pack',items:[item]}],snapshots,new Map([[coordinate,row]]))).toThrow('functionalOriginGrantBindingMismatch');
});
export {};
