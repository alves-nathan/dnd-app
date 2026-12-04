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
