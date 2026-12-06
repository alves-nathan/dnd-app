const {digest}=require('../../scripts/5etools/integrated-review');
const {buildClassChoiceContext,projectPrerequisite}=require('../../scripts/5etools/functional-class-choice-context');
const {evaluatePrerequisite}=require('../../scripts/5etools/semantic-eligibility');
test('bounded prerequisite preserves OR, AND and unresolved leaves',()=>{
 const raw=[{level:4,ability:[{str:13,dex:13},{wis:15}]},{feat:['Example|BREW']}];
 const p=projectPrerequisite(raw);
 expect(evaluatePrerequisite(p,{characterLevel:4,abilities:{STR:13,DEX:13,WIS:8}})).toBe('satisfied');
 expect(evaluatePrerequisite(p,{characterLevel:3})).toBe('indeterminate');
 expect(evaluatePrerequisite(projectPrerequisite([{level:4,ability:[{str:13}]}]),{characterLevel:3})).toBe('notSatisfied');
});
test('prerequisite context is input bound and never authorizes acquisition',()=>{
 const raw={name:'Fixture',source:'BREW',prerequisite:[{level:4}]},path='brew.json',blob='blob',commit='commit',sourceId='["homebrew","BREW"]';
 const row={origin:'homebrew',path,kind:'feat',index:0,blob,sourceId,disposition:'included',valueFingerprint:digest(raw)};
 const coordinate=JSON.stringify(['homebrew',path,'feat',0]);
 const item={id:'feat',kind:'feat',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path,index:0,blob,commit,lineage:[]},payload:{mechanics:{upstreamFeature:raw}},metadata:{}};
 const plan={fingerprint:'plan',commits:{homebrew:commit},rows:[row]},manifest={fingerprint:'manifest',ledger:[{coordinate,status:'partialReview',diagnostics:['homebrewFeaturePrerequisiteReviewPending'],inputFingerprint:row.valueFingerprint,sourceId,outputs:[{id:item.id,packId:'pack',fingerprint:digest(item)}]}]};
 const snapshots={homebrew:{commit,files:new Map([[path,blob]]),readJson:()=>({feat:[raw]})}},packs=[{id:'pack',items:[item]}];
 const s=buildClassChoiceContext(plan,manifest,packs,snapshots,{edges:[]},new Map()),f=s.prepared.owners[0].fields[0];
 const q={schemaVersion:'dnd-upstream-class-choice-request.v1',contextFingerprint:s.prepared.fingerprint,ownerId:item.id,path:'/prerequisite',rulesEra:'2014',operation:'prerequisite',facts:{characterLevel:4}};
 const review={fieldFingerprint:f.fingerprint,rulesEra:'2014',scope:'prerequisite',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{eligibility:'satisfied'},eligibilityAuthorized:false,grantAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review,facts:{characterLevel:3}}).status).toBe('contextNotSatisfied');
 expect(s.evaluate({...q,review,facts:{}}).status).toBe('contextPending');
 expect(()=>s.evaluate({...q,review,facts:{characterLevel:21}})).toThrow('functionalClassChoiceRequestInvalid');
});
export {};
