const {digest}=require('../../scripts/5etools/integrated-review');
const {createDeckCardSession}=require('../../scripts/5etools/functional-deck-card-context');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const commits={main:'main',homebrew:'brew',application:'app'},path='data/decks.json',blob='blob';
 const declarations=[{kind:'deck',value:{name:'Deck',source:'FIX',cards:['Alpha|Set|FIX',{uid:'Beta|Set|FIX',count:3,replacement:true},'Alpha|Set|FIX']}},{kind:'deck',value:{name:'Default',source:'FIX',cards:['Alpha|Set']}},{kind:'deck',value:{name:'Copy',source:'FIX',_copy:{name:'Deck',source:'FIX'},cards:['Alpha|Set|FIX']}},{kind:'card',value:{name:'Alpha',set:'Set',source:'FIX'}},{kind:'card',value:{name:'Beta',set:'Set',source:'FIX'}}];
 const rows=declarations.map(({kind,value},index)=>({origin:'main',path,kind,index,blob,rootArray:true,disposition:'included',sourceId:JSON.stringify(['main','FIX']),valueFingerprint:digest(value)}));
 const plan=seal({schemaVersion:'dnd-upstream-functional-input-plan.v1',commits,executable:false,rows});
 const records=declarations.map(({kind,value},i)=>({id:'ref-'+i,kind,usage:'mechanicalReferencePending',sourceId:rows[i].sourceId,activation:'review-required',mechanicallyExecutable:false,content:value,provenance:{origin:'main',path,kind,index:i,blob,commit:commits.main,inputFingerprint:rows[i].valueFingerprint}}));
 const packs=[{id:'pack',records}];
 const ledger=rows.map((r,i)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),sourceId:r.sourceId,inputFingerprint:r.valueFingerprint,status:'mechanicalReferencePending',outputs:[],referenceOutput:{id:records[i].id,packId:'pack',usage:records[i].usage,fingerprint:digest(records[i])}}));
 const manifest=seal({schemaVersion:'dnd-upstream-functional-conversion.v1',commits,bindings:{inputPlan:plan.fingerprint},ledger,complete:false,runtimeEligible:false,executable:false});
 return {plan,manifest,packs};
}
test('explicit composition preserves repeated slots, counts and declared replacement without state or implicit defaults',()=>{
 const {plan,manifest,packs}=fixture(),session=createDeckCardSession(plan,manifest,packs);
 expect(session.prepared.summary).toMatchObject({rows:5,decks:3,cards:2,readyDecks:1,pendingDecks:2,declarations:5,boundDeclarations:4,pendingDeclarations:1,semanticClosureEstablished:0});
 const deck=session.prepared.decks.find((d:any)=>d.status==='compositionVerified');
 const request={schemaVersion:'dnd-upstream-deck-card-request.v1',contextFingerprint:session.prepared.fingerprint,coordinate:deck.coordinate,rulesEra:'2014',ordinal:1,copyIndex:2};
 const review={deckFingerprint:deck.fingerprint,rulesEra:'2014',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(session.evaluate(request).reason).toBe('editionReviewPending');
 expect(session.evaluate({...request,editionReview:review})).toMatchObject({status:'contextSatisfied',result:{multiplicity:3,replacement:true,copyIndex:2,value:{name:'Beta'}},writeAuthorized:false,mechanicalEffectAuthorized:false});
 expect(session.evaluate({...request,copyIndex:3,editionReview:review}).reason).toBe('slotNotFound');
 expect(session.evaluate({...request,editionReview:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>session.evaluate({...request,editionReview:{...review,deckFingerprint:'stale'}})).toThrow('functionalDeckCardEditionReviewMismatch');
 expect(deck.slots[0].cardReferenceId).toBe(deck.slots[2].cardReferenceId);
 expect(session.prepared.decks.map((d:any)=>d.status)).toEqual(['compositionVerified','compositionPending','derivedDeckPending']);
 session.prepared.decks[0].slots.length=0;
 expect(session.evaluate({...request,editionReview:review}).result.value.name).toBe('Beta');
});
test('rejects missing and altered reference endpoints',()=>{
 const {plan,manifest,packs}=fixture();
 expect(()=>createDeckCardSession(plan,manifest,[{...packs[0],records:packs[0].records.slice(0,-1)}])).toThrow('functionalDeckCardCoverageMismatch');
 packs[0].records[4].content.name='Changed';
 expect(()=>createDeckCardSession(plan,manifest,packs)).toThrow('functionalDeckCardRowMismatch');
});
export {};
