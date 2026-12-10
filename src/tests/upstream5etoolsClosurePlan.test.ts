const {digest}=require('../../scripts/5etools/integrated-review');
const {buildClosurePlan,publicClosurePlanSummary}=require('../../scripts/5etools/functional-closure-plan');
const seal=(body:any)=>({...body,fingerprint:digest(body)});
function fixture(){
 const commits={main:'fixture-main',homebrew:'fixture-brew',application:'fixture-app'};
 const plan={commits,fingerprint:'plan',rows:[{}, {}, {}]};
 const manifest={fingerprint:'manifest',counts:{selected:2,sourcePending:1,sharedSupportPending:0,homebrewPending:1,auxiliaryPending:0,partialReview:1,mechanicalReferencePending:0,conversionPending:0,validationBlocked:0}};
 const base={commits,complete:false,runtimeEligible:false,executable:false};
 const bindings={inputPlan:'plan',manifest:'manifest'};
 const contract=seal({...base,schemaVersion:'dnd-upstream-initial-catalog-contract.v1',bindings:{inputPlan:'plan',conversionManifest:'manifest'},inventory:{observed:3,selected:2,consultation:{selectedRows:2,pendingOutputlessRows:1,verifiedPendingConsultationRows:1}},readiness:{status:'blocked',blockers:[{code:'sourceDecisionsPending',count:1}],gates:{scopeAgreement:'notEstablished'}}});
 const readiness=seal({...base,schemaVersion:'dnd-upstream-functional-review-readiness.v1',bindings:{...bindings,initialCatalog:contract.fingerprint},summary:{syntheticDecisions:1,homebrew:{sources:3,approvedSources:1,awaitingReviewSources:1,identityPendingSources:1,outputlessRows:1}}});
 const scopeQueue=seal({...base,schemaVersion:'dnd-upstream-functional-scope-review-queue.v1',inputPlan:'plan',manifest:'manifest',summary:{observed:3,selected:2,pending:3,byStatus:{sourcePending:1,homebrewPending:1,partialReview:1}},sources:[{origin:'main',families:[{family:'items',byStatus:{sourcePending:1}}]},{origin:'homebrew',families:[{family:'classes',byStatus:{homebrewPending:1,partialReview:1}}]}]});
 const attribution=seal({...base,schemaVersion:'dnd-upstream-functional-attribution-disposition.v1',bindings,approval:false,summary:{observedPending:1,namedSourcePending:0,pendingAttributionWork:1}});
 const obligations=seal({...base,schemaVersion:'dnd-upstream-functional-specialist-obligations.v1',bindings,approval:false,transition:{gate19A:'blocked',gate19B:'notAuthorized'},records:[{coordinate:'private fixture',obligations:[{owner:'19A',status:'pending'},{owner:'19D',status:'pending'}]}],summary:{rows:1,obligations:2,byOwner:{'19A':1,'19D':1},structuralPendingRows:0,linkedLootEdges:2,linkedLootPending:1,linkedLootPrefixWitnesses:1}});
 return {plan,manifest,reports:{contract,readiness,scopeQueue,attribution,obligations}};
}
test('prioritizes physical review packages without adding overlapping units',()=>{
 const {plan,manifest,reports}=fixture(),result=buildClosurePlan(plan,manifest,reports);
 expect(result.packages.map((p:any)=>p.lane)).toEqual(['scopeAttribution','sourceReview','ruleContract']);
 expect(result.summary).toMatchObject({physicalRows:{pending:3},sourceDecisions:{syntheticBindings:1,nonFixtureBindings:0,identityPending:1},specialist:{tasksByOwner:{'19A':1,'19D':1},linkedLootWithoutPrefixWitness:0,aliasEstablished:false},countsAdditiveAcrossSections:false,approvalEstablished:false});
 expect(result.stages.find((s:any)=>s.id==='bootstrap')).toMatchObject({requires:['privateCandidate'],status:'pending'});
 expect(result.transition).toEqual({gate19A:'blocked',gate19B:'notAuthorized'});
 expect(buildClosurePlan(plan,manifest,reports)).toEqual(result);
 expect(JSON.stringify(publicClosurePlanSummary(result))).not.toContain('private fixture');
});
test('rejects stale reports and resealed accounting inconsistencies',()=>{
 const {plan,manifest,reports}=fixture();
 expect(()=>buildClosurePlan(plan,manifest,{...reports,readiness:{...reports.readiness,fingerprint:'wrong'}})).toThrow('functionalClosurePlanBindingMismatch');
 const {fingerprint:ignored,...q}=reports.scopeQueue;
 expect(()=>buildClosurePlan(plan,manifest,{...reports,scopeQueue:seal({...q,sources:[]})})).toThrow('functionalClosurePlanAccountingMismatch');
 const {fingerprint:ignored2,...o}=reports.obligations;
 expect(()=>buildClosurePlan(plan,manifest,{...reports,obligations:seal({...o,summary:{...o.summary,linkedLootPrefixWitnesses:2}})})).toThrow('functionalClosurePlanAccountingMismatch');
 expect(()=>buildClosurePlan(plan,manifest,{...reports,obligations:seal({...o,records:[]})})).toThrow('functionalClosurePlanAccountingMismatch');
});
export {};
