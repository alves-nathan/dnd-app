const {digest}=require('../../scripts/5etools/integrated-review');
const {inspectMechanicalValue}=require('../../scripts/5etools/functional-mechanical-support-evidence');
const {createMechanicalContractReviewSession}=require('../../scripts/5etools/functional-mechanical-contract-review');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const commits={main:'fixture'},plan={commits,fingerprint:'plan'},manifest={fingerprint:'manifest',ledger:[]},bindings={inputPlan:plan.fingerprint,manifest:manifest.fingerprint};
 const flags={approval:false,complete:false,runtimeEligible:false,executable:false};
 const shape='rollInterval',category='lootTableSupport',path='data/loot.json',kind='dragonMundaneItems';
 const rows=[{min:1,max:50,item:'A'},{min:51,max:100,item:'B'}].map((value,index)=>({origin:'main',path,kind,index,coordinate:JSON.stringify(['main',path,kind,index]),inputFingerprint:digest(value),value}));
 const item=seal({workId:'fixture',route:'mechanicalSupport',category,records:rows});
 const inputs=seal({schemaVersion:'dnd-upstream-functional-attribution-specialist-inputs.v1',commits,bindings,items:[item],summary:{byRoute:{mechanicalSupport:2}},...flags});
 const records=rows.map(row=>({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category,shape,status:'structuralShapeVerified',evidence:inspectMechanicalValue(shape,row.value)}));
 const evidence=seal({schemaVersion:'dnd-upstream-functional-mechanical-support-evidence.v1',commits,bindings:{...bindings,specialistInputs:inputs.fingerprint},records,collections:[{shape,status:'collectionStructureVerified',observedRows:2,expectedRows:2}],scope:'privateMechanicalSupportEvidenceOnly',summary:{rows:2,linkedLootEdges:0,linkedLootByStatus:{}},...flags});
 const obligations=seal({schemaVersion:'dnd-upstream-functional-specialist-obligations.v1',commits,bindings:{...bindings,specialistInputs:inputs.fingerprint},records:records.map(r=>({coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,workId:r.workId,workFingerprint:r.workFingerprint,category,route:'mechanicalSupport',verifier:'mechanicalSupportEvidence',reportFingerprint:evidence.fingerprint,recordFingerprint:digest(r),obligations:[{status:'pending'}],...flags})),transition:{gate19A:'blocked',gate19B:'notAuthorized'},...flags});
 return {plan,manifest,inputs,evidence,obligations};
}
test('groups physical rows and edition decisions without counting production closure',()=>{
 const f=fixture(),session=createMechanicalContractReviewSession(f.plan,f.manifest,f.inputs,f.evidence,f.obligations);
 const {worksheet,decisionsTemplate}=session.prepared;
 expect(worksheet.summary).toMatchObject({rows:2,groups:1,contractReadyRows:2,contractPendingRows:0,productionConsumersEstablished:0});
 expect(session.apply(decisionsTemplate).summary).toMatchObject({reviewedPhysicalRows:0,pendingPhysicalRows:2,pendingEditionDecisions:2});
 const decisions=decisionsTemplate.decisions.map((d:any)=>({...d,disposition:'acceptPrivateContract',reviewer:'fixture',reason:'fixture',ruleReference:'fixture'}));
 const accepted=session.apply({...decisionsTemplate,decisions});
 expect(accepted.summary).toMatchObject({reviewedPhysicalRows:2,acceptedEditionDecisions:2,productionConsumersEstablished:0,productionOraclesEstablished:0});
 expect(accepted).toMatchObject({approval:false,runtimeEligible:false,transition:{gate19A:'blocked',gate19B:'notAuthorized'}});
 expect(()=>session.apply({...decisionsTemplate,decisions:[...decisions,decisions[0]]})).toThrow('functionalMechanicalContractDecisionMismatch');
 expect(()=>session.apply({...decisionsTemplate,decisions:[{...decisions[0],groupFingerprint:'stale'}]})).toThrow('functionalMechanicalContractDecisionMismatch');
 expect(()=>session.apply({...decisionsTemplate,decisions:[{...decisions[0],ruleReference:''}]})).toThrow('functionalMechanicalContractDispositionInvalid');
 session.prepared.worksheet.candidates[0].rows.length=0;
 expect(session.apply({...decisionsTemplate,decisions}).summary.reviewedPhysicalRows).toBe(2);
});
test('a missing collection cannot be accepted and mismatched obligations fail closed',()=>{
 const f=fixture(),{fingerprint,...body}=f.evidence;
 const evidence=seal({...body,collections:[{...body.collections[0],status:'collectionCoveragePending'}]});
 const {fingerprint:of,...ob}=f.obligations;
 const obligations=seal({...ob,records:ob.records.map((r:any)=>({...r,reportFingerprint:evidence.fingerprint}))});
 const session=createMechanicalContractReviewSession(f.plan,f.manifest,f.inputs,evidence,obligations);
 expect(session.prepared.worksheet.summary.contractPendingRows).toBe(2);
 const template=session.prepared.decisionsTemplate;
 expect(()=>session.apply({...template,decisions:[{...template.decisions[0],disposition:'acceptPrivateContract',reviewer:'fixture',reason:'fixture',ruleReference:'fixture'}]})).toThrow('functionalMechanicalContractDispositionInvalid');
 expect(()=>createMechanicalContractReviewSession(f.plan,f.manifest,f.inputs,evidence,f.obligations)).toThrow('functionalMechanicalContractRowMismatch');
});
export {};
