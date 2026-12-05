const {digest}=require('../../scripts/5etools/integrated-review');
const {identity}=require('../../scripts/5etools/resolver');
const {buildCrossOwnerGrantContract}=require('../../scripts/5etools/functional-cross-owner-grant-contract');
function fixture(){
 const source={rulesEra:'2014'},uid='Fixture Feature|Fixture Class|PHB|1|PHB';
 const original={name:'Fixture Class',source:'PHB',classFeatures:[uid]};
 const recipient={name:'Fixture Copy',source:'PHB',classFeatures:[uid]};
 const feat={name:'Fixture Feature',source:'PHB',className:'Fixture Class',classSource:'PHB',level:1};
 const item=(id:string,kind:string,raw:any,index:number,payload:any,lineage:string[]=[])=>({id,kind:kind==='classFeature'?'feature':kind,source,provenance:{origin:'5etools',commit:'main',path:'data/class/class-fixture.json',index,sourceCode:raw.source,entityKey:identity(kind,raw),lineage},payload:{...payload,mechanics:{upstreamClassRecord:raw}}});
 const owner=item('owner','class',original,0,{featureIds:['feature'],progression:[{level:1,featureIds:['feature']}]});
 const feature=item('feature','classFeature',feat,0,{classId:owner.id,sourceType:'classFeature',levelGained:1});
 const receiver=item('receiver','class',recipient,1,{featureIds:[],progression:[]},[JSON.stringify(['main',owner.provenance.entityKey])]);
 const g={ownerId:owner.id,featureId:feature.id,declaringOwnerId:owner.id,ownerKey:owner.provenance.entityKey,featureKey:feature.provenance.entityKey,declaringOwnerKey:owner.provenance.entityKey,basis:'copyAncestry',status:'inheritedGrantReviewPending',uid,level:1,raw:uid};
 receiver.payload.mechanics.inheritedFeatureGrantReferences=[g];
 const items=new Map([owner,feature,receiver].map(i=>[i.id,i]));
 const manifest={commits:{main:'main'},ledger:[owner,feature,receiver].map(i=>({coordinate:JSON.stringify(['main',i.provenance.path,i===feature?'classFeature':'class',i.provenance.index]),sourceId:JSON.stringify(['main','PHB']),status:'partialReview',outputs:[{id:i.id,fingerprint:digest(i)}]}))};
 return {manifest,items,owner,feature,receiver,g};
}
test('binds inherited grants without changing the original owner or direct progression',()=>{
 const f=fixture(),r=buildCrossOwnerGrantContract(f.manifest,f.items);
 expect(r.summary).toMatchObject({owners:1,grants:1,verified:1,pending:0,semanticPending:1,eraReviewPending:0});
 expect(r.records[0]).toMatchObject({ownerId:'owner',featureId:'feature',status:'structureVerified',semanticClosure:'notEstablished',runtimeEligible:false});
 expect(f.receiver.payload.featureIds).toEqual([]);
 expect(f.feature.payload.classId).toBe('owner');
 f.receiver.provenance.lineage=[];
 expect(buildCrossOwnerGrantContract(f.manifest,f.items).summary.byIssue).toEqual({copyAncestryPending:1});
 f.receiver.provenance.lineage=[JSON.stringify(['main',f.owner.provenance.entityKey])];
 f.receiver.payload.featureIds=['feature'];
 expect(buildCrossOwnerGrantContract(f.manifest,f.items).summary.byIssue).toEqual({crossOwnerDirectGrantConflict:1});
});
test('retains missing endpoints and mismatched literal declarations as pending',()=>{
 const f=fixture();
 f.g.uid='Different|Fixture Class|PHB|1|PHB';
 expect(buildCrossOwnerGrantContract(f.manifest,f.items).summary.byIssue).toMatchObject({recipientDeclarationPending:1});
 f.items.delete('owner');
 expect(buildCrossOwnerGrantContract(f.manifest,f.items).summary).toMatchObject({pending:1,semanticPending:1,byIssue:{grantEndpointPending:1,originalOwnershipPending:1}});
});
export {};

test('evaluates only explicit recipient class context, not actual grant eligibility',()=>{
 const {createCrossOwnerContextSession}=require('../../scripts/5etools/functional-cross-owner-context');
 const f=fixture();
 const build=()=>{
  const c=buildCrossOwnerGrantContract(f.manifest,f.items);
  const b={schemaVersion:'dnd-upstream-typed-dependency-report.v1',runtimeEligible:false,executable:false,semanticClosure:'notEstablished',summary:{crossOwnerGrantContract:c.summary},crossOwnerGrantContract:c};
  return {...b,fingerprint:digest(b)};
 };
 const report=build(),r=report.crossOwnerGrantContract.records[0];
 const request={schemaVersion:'dnd-upstream-cross-owner-context-request.v1',reportFingerprint:report.fingerprint,rulesEra:'2014',classInventoryComplete:true,classInstances:[{instanceId:'instance',classId:'receiver',rulesEra:'2014',level:1}],grants:[{recipientId:r.recipientId,field:r.field,index:r.index,grantFingerprint:r.grantFingerprint,instanceId:'instance'}]};
 const session=createCrossOwnerContextSession(report);
 expect(session.evaluate(request)).toMatchObject({summary:{contextSatisfied:1},grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,results:[{originalOwnerId:'owner',featureId:'feature',grantAuthorized:false}]});
 expect(session.evaluate({...request,classInventoryComplete:false}).summary.byReason).toEqual({classInventoryIncomplete:1});
 expect(session.evaluate({...request,classInstances:[{...request.classInstances[0],classId:'owner'}]}).summary.byReason).toEqual({recipientClassMismatch:1});
 expect(session.evaluate({...request,classInstances:[]}).summary.contextNotSatisfied).toBe(1);
 expect(session.evaluate({...request,rulesEra:'2024'}).summary.byReason).toEqual({editionPolicyPending:1});
 expect(()=>session.evaluate({...request,reportFingerprint:'stale'})).toThrow('functionalCrossOwnerContextRequestInvalid');
 expect(()=>session.evaluate({...request,grants:[...request.grants,...request.grants]})).toThrow('functionalCrossOwnerContextGrantMismatch');
 expect(()=>session.evaluate({...request,grants:[{...request.grants[0],grantFingerprint:'stale'}]})).toThrow('functionalCrossOwnerContextGrantMismatch');
 expect(f.receiver.payload.featureIds).toEqual([]);
});

test('requires exact directional edition decision before mixed-era recipient context',()=>{
 const {createEditionReviewSession}=require('../../scripts/5etools/functional-edition-review');
 const {createCrossOwnerContextSession}=require('../../scripts/5etools/functional-cross-owner-context');
 const f=fixture();
 f.feature.source={rulesEra:'2024'};
 const c=buildCrossOwnerGrantContract(f.manifest,f.items);
 const body={schemaVersion:'dnd-upstream-typed-dependency-report.v1',runtimeEligible:false,executable:false,semanticClosure:'notEstablished',edges:[],summary:{crossOwnerGrantContract:c.summary},crossOwnerGrantContract:c};
 const report={...body,fingerprint:digest(body)},session=createEditionReviewSession(report);
 const {worksheet,decisionsTemplate}=session.prepared;
 expect(worksheet.summary).toMatchObject({mixedEra:1,eligibleContext:1,reviewRequired:1});
 const d={...decisionsTemplate.decisions[0],disposition:'allowBoundedRelationContext',contextEra:'2014',reviewer:'fixture',reason:'verify exact directional decision',ruleReference:'fixture rule'};
 const decisions={...decisionsTemplate,decisions:[d]};
 expect(session.apply(decisions)).toMatchObject({summary:{allowedContext:1,semanticPending:1},grantAuthorized:false});
 expect(()=>session.apply({...decisions,decisions:[{...d,contextEra:'2024'}]})).toThrow('functionalEditionDispositionInvalid');
 expect(()=>session.apply({...decisions,decisions:[{...d,ruleReference:''}]})).toThrow('functionalEditionDispositionInvalid');
 const r=c.records[0],ctx=createCrossOwnerContextSession(report);
 const request={schemaVersion:'dnd-upstream-cross-owner-context-request.v1',reportFingerprint:report.fingerprint,rulesEra:'2014',classInventoryComplete:true,classInstances:[{instanceId:'instance',classId:'receiver',rulesEra:'2014',level:1}],grants:[{recipientId:r.recipientId,field:r.field,index:r.index,grantFingerprint:r.grantFingerprint,instanceId:'instance'}]};
 expect(ctx.evaluate(request).summary.byReason).toEqual({editionPolicyPending:1});
 expect(ctx.evaluate({...request,editionDecisions:decisions})).toMatchObject({summary:{contextSatisfied:1,byReason:{boundedEditionRecipientLevelContextMatched:1}},grantAuthorized:false,writeAuthorized:false});
 expect(ctx.evaluate({...request,editionDecisions:{...decisions,decisions:[{...d,disposition:'declineCompatibility',contextEra:null}]}}).summary.byReason).toEqual({editionCompatibilityDeclined:1});
 expect(()=>ctx.evaluate({...request,editionDecisions:{...decisions,worksheetFingerprint:'stale'}})).toThrow('functionalEditionDecisionBindingMismatch');
 f.feature.source={rulesEra:'unknown'};
 const u=buildCrossOwnerGrantContract(f.manifest,f.items);
 const ub={...body,summary:{crossOwnerGrantContract:u.summary},crossOwnerGrantContract:u};
 const unknown=createEditionReviewSession({...ub,fingerprint:digest(ub)});
 expect(unknown.prepared.worksheet.summary).toMatchObject({unknownEra:1,eligibleContext:0});
 expect(unknown.prepared.worksheet.records[0].allowedDispositions).not.toContain('allowBoundedRelationContext');
});
