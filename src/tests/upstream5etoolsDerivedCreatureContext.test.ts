const {digest}=require('../../scripts/5etools/integrated-review');
const {buildDerivedCreatureContext,projectCreatureFields}=require('../../scripts/5etools/functional-derived-creature-context');
test('creature fields do not manufacture missing or conditional statistics',()=>{
 const fields=projectCreatureFields({str:9,dex:17,con:{special:'varies'},ac:[12,{ac:15,condition:'while armed'}],hp:{average:12,formula:'2d8+3'},speed:{walk:30,fly:{number:60,condition:'while transformed'}}});
 expect(fields.find((x:any)=>x.path==='/str').projection).toMatchObject({value:9,modifier:-1});
 expect(fields.find((x:any)=>x.path==='/dex').projection.modifier).toBe(3);
 expect(fields.find((x:any)=>x.path==='/con').status).toBe('fieldPending');
 expect(fields.find((x:any)=>x.path==='/ac').status).toBe('fieldPending');
 expect(fields.find((x:any)=>x.path==='/hp').projection.formulaEvaluationAuthorized).toBe(false);
 expect(fields.find((x:any)=>x.path==='/speed').status).toBe('fieldPending');
 expect(fields.some((x:any)=>x.path==='/wis')).toBe(false);
});
test('creature lookup is edition reviewed and physically bound',()=>{
 const raw={name:'Fixture',source:'BREW',str:11,ac:[13]},commit='commit',path='brew.json',blob='blob',sourceId='["homebrew","BREW"]';
 const row={origin:'homebrew',path,kind:'monster',index:0,blob,sourceId,disposition:'included',valueFingerprint:digest(raw)};
 const coordinate=JSON.stringify(['homebrew',path,'monster',0]);
 const item={id:'creature',kind:'creatureStatBlock',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path,index:0,blob,commit},payload:{mechanics:{upstreamCreature:raw}},metadata:{}};
 const plan={fingerprint:'plan',commits:{homebrew:commit},rows:[row]},manifest={fingerprint:'manifest',ledger:[{coordinate,status:'partialReview',diagnostics:['homebrewCreatureSemanticsReviewPending'],inputFingerprint:row.valueFingerprint,sourceId,outputs:[{id:item.id,packId:'pack',fingerprint:digest(item)}]}]};
 const snapshots={homebrew:{commit,files:new Map([[path,blob]]),readJson:()=>({monster:[raw]})}},packs=[{id:'pack',items:[item]}];
 const s=buildDerivedCreatureContext(plan,manifest,packs,snapshots),f=s.prepared.owners[0].fields[0];
 const q={schemaVersion:'dnd-upstream-derived-creature-request.v1',contextFingerprint:s.prepared.fingerprint,ownerId:item.id,path:'/str',rulesEra:'2014'};
 const review={fieldFingerprint:f.fingerprint,rulesEra:'2014',scope:'literalDerivedOrCreatureLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{modifier:0},creatureMutationAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 raw.str=12;expect(()=>buildDerivedCreatureContext(plan,manifest,packs,snapshots)).toThrow('functionalDerivedCreatureBindingMismatch');
});
export {};
