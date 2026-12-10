const {digest}=require('../../scripts/5etools/integrated-review');
const {buildReferenceContractReconciliation}=require('../../scripts/5etools/functional-reference-contract-reconciliation');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const bindings={inputPlan:'plan',manifest:'manifest'};
 const row=(kind:string,i:number,action:string)=>({coordinate:JSON.stringify(['main','fixture.json',kind,i]),kind,origin:'main',status:'mechanicalReferencePending',inputFingerprint:'input-'+i,ledgerFingerprint:'ledger-'+i,referenceOutput:{id:'ref-'+i,usage:'mechanicalReferencePending'},work:[{action,diagnostic:'mechanicalReferencePending'}]});
 const rows=[row('card',0,'deckCardContract'),row('itemGroup',1,'itemGroupSelection'),row('reward',2,'rewardGrant'),row('facility',3,'facilityContract'),row('unclassifiedFixture',4,'creatureConstruction')];
 const queue=seal({schemaVersion:'dnd-upstream-functional-contract-work-queue.v1',bindings,rows,summary:{byStatus:{mechanicalReferencePending:5},semanticClosureEstablished:0},complete:false,runtimeEligible:false,executable:false});
 const evidence=(i:number,status:string,extra={})=>({coordinate:rows[i].coordinate,inputFingerprint:rows[i].inputFingerprint,referenceId:rows[i].referenceOutput.id,status,...extra});
 const report=(schemaVersion:string,summary:any,fields:any)=>({prepared:seal({schemaVersion,bindings,summary:{...summary,semanticClosureEstablished:0},...fields,semanticClosure:'notEstablished',runtimeEligible:false,executable:false})});
 const sessions={
  deckCardSession:report('dnd-upstream-deck-card-context.v1',{rows:1},{cards:[evidence(0,'identityVerified')],decks:[]}),
  itemGroupSession:report('dnd-upstream-item-group-context.v1',{groups:1},{groups:[evidence(1,'membershipPending',{members:[{status:'endpointVerified'},{status:'endpointPending'}]})]}),
  rewardSpellSession:report('dnd-upstream-reward-spell-context.v1',{rewards:1},{owners:[evidence(2,'noStructuredSpells',{declarations:[]})]}),
  referenceRuleSession:report('dnd-upstream-reference-rule-context.v1',{rows:1},{owners:[evidence(3,'unsupportedOwner',{fields:[]})]})
 };
 return {queue,sessions};
}
test('reconciles exact physical references without changing pending obligations',()=>{
 const {queue,sessions}=fixture(),result=buildReferenceContractReconciliation(queue,sessions);
 expect(result.summary).toMatchObject({referenceRows:5,contractRows:4,withoutContract:1,byState:{boundedEvidence:1,partialEvidence:1,pendingEvidence:1,unsupportedScope:1,noContract:1},semanticClosureEstablished:0,runtimeEligible:false});
 expect(result.summary.byAction.creatureConstruction).toEqual({noContract:1});
 expect(result.records.every((r:any)=>r.semanticClosure==='notEstablished')).toBe(true);
 expect(buildReferenceContractReconciliation(queue,sessions)).toEqual(result);
});
test('rejects stale, missing or misbound context evidence',()=>{
 const {queue,sessions}=fixture();
 const {fingerprint,...body}=sessions.itemGroupSession.prepared;
 const missing={...sessions,itemGroupSession:{prepared:seal({...body,groups:[],summary:{...body.summary,groups:0}})}};
 expect(()=>buildReferenceContractReconciliation(queue,missing)).toThrow('functionalReferenceContractReconciliationMismatch');
 const misbound={...sessions,itemGroupSession:{prepared:seal({...body,groups:[{...body.groups[0],referenceId:'wrong'}]})}};
 expect(()=>buildReferenceContractReconciliation(queue,misbound)).toThrow('functionalReferenceContractReconciliationMismatch');
 expect(()=>buildReferenceContractReconciliation(queue,{...sessions,itemGroupSession:{prepared:{...body,fingerprint}}})).not.toThrow();
});
export {};
