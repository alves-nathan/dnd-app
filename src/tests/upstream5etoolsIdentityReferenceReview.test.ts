const {digest}=require('../../scripts/5etools/integrated-review');
const {buildIdentityReferenceReview,applyIdentityReferenceReview}=require('../../scripts/5etools/functional-identity-reference-review');
const seal=(body:any)=>({...body,fingerprint:digest(body)});
function fixture(){
 const commits={main:'main',homebrew:'brew',application:'app'};
 const raw={spell:[{source:'PHB',entries:['{@spell Example|Fixture}', '{@spell Default}', '{@classFeature Feature|Class|FIXTURE|1|Other}', '{@spell Broken'],_copy:{source:'fixture'}}],_meta:{dependencies:{spell:['Fixture']},otherSources:{spell:{Fixture:'Other'}}}};
 const blob='blob',path='fixture.json';
 const rows=Object.entries(raw).map(([kind,v])=>({origin:'main',path,kind,index:Array.isArray(v)?0:null,rootArray:Array.isArray(v),blob,sourceId:JSON.stringify(['main','PHB']),disposition:'included',valueFingerprint:digest(Array.isArray(v)?v[0]:v)}));
 const plan=seal({schemaVersion:'dnd-upstream-functional-input-plan.v1',commits,rows,executable:false});
 const manifest=seal({schemaVersion:'dnd-upstream-functional-conversion.v1',commits,bindings:{inputPlan:plan.fingerprint},runtimeEligible:false,ledger:rows.map(r=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),inputFingerprint:r.valueFingerprint,sourceId:r.sourceId}))});
 const identity=seal({schemaVersion:'dnd-upstream-source-identity-evidence.v1',commits,bindings:{inputPlan:plan.fingerprint},approval:false,runtimeEligible:false,summary:{pendingSources:3},records:['Fixture','fixture','Absent'].map(code=>seal({selectionId:JSON.stringify(['homebrew',code]),selectedRows:[],decision:'unresolved',approval:false,runtimeEligible:false}))});
 const snapshots={main:{commit:commits.main,files:new Map([[path,blob]]),readJson:()=>raw}};
 return {plan,manifest,identity,snapshots,raw};
}
test('scans exact and case candidates separately without inferring default sources or identity',()=>{
 const f=fixture(),r=buildIdentityReferenceReview(f.plan,f.manifest,f.snapshots,f.identity),w=r.worksheet;
 expect(w.summary).toMatchObject({sources:3,rowsScanned:2,matchedRows:2,withOccurrences:2,withoutOccurrences:1,malformedMarkupStrings:1});
 expect(w.summary.byChannel).toEqual({structuredSourceField:2,explicitInlineSource:4,metadataSourceList:2,metadataSourceMapKey:2});
 expect(w.summary.occurrences).toBe(10);
 expect(w.records.find((v:any)=>v.selectionId.includes('Absent')).occurrences).toEqual([]);
 expect(w.absenceEstablished).toBe(false);
 expect(JSON.stringify(w.summary)).not.toContain('Fixture');
 const d={...r.decisionsTemplate,decisions:r.decisionsTemplate.decisions.map((v:any)=>({...v,disposition:'retainUnresolvedEvidence',reviewer:'fixture',reason:'preserve only'}))};
 const applied=applyIdentityReferenceReview(r,d);
 expect(applied.summary).toMatchObject({retainedUnresolved:3,identityPending:3});
 expect(applied).toMatchObject({absenceEstablished:false,approval:false,runtimeEligible:false});
 expect(()=>applyIdentityReferenceReview(r,{...d,decisions:d.decisions.map((v:any)=>({...v,disposition:'exclude'}))})).toThrow('functionalIdentityReferenceDispositionInvalid');
 expect(()=>applyIdentityReferenceReview(r,{...d,decisions:[...d.decisions,d.decisions[0]]})).toThrow('functionalIdentityReferenceDecisionMismatch');
 expect(()=>buildIdentityReferenceReview(f.plan,f.manifest,f.snapshots,{...f.identity,fingerprint:'stale'})).toThrow('functionalIdentityReferenceBindingMismatch');
 f.raw.spell[0]._copy.source='changed';
 expect(()=>buildIdentityReferenceReview(f.plan,f.manifest,f.snapshots,f.identity)).toThrow('functionalPendingMaterializationInputMismatch');
});
export {};

test('structured UID extraction only accepts explicit slots in recognized contexts',()=>{
 const {collectStructuredUidSources}=require('../../scripts/5etools/functional-identity-structured-uids');
 const hits:any[]=[];
 const emit=(code:string,path:string,extra:any)=>hits.push({code,path,...extra});
 const feature={classFeatures:['Feature|Class|Fixture|1|Other',{classFeature:'Another|Class|Fixture|2'}],startingEquipment:{defaultData:[{a:['Sword|Fixture',{item:'Shield|Other'},'Default']}]},additionalSpells:[{known:{1:['Spell|Fixture#c','Default',{choose:{from:['Pick|Other']}}],2:{daily:{'1':['Daily|Fixture']}}}}],prerequisite:[{feat:['Feat|Fixture']}],entries:[{type:'refClassFeature',classFeature:'Ref|Class|Fixture|1|Other'},'arbitrary|Fixture'],description:'anything|Fixture'};
 const stats=collectStructuredUidSources(feature,'class',emit);
 expect(hits.map(h=>[h.code,h.path])).toEqual([
  ['Fixture','/classFeatures/0'],['Other','/classFeatures/0'],['Fixture','/classFeatures/1/classFeature'],
  ['Fixture','/additionalSpells/0/known/1/0'],['Other','/additionalSpells/0/known/1/2/choose/from/0'],['Fixture','/additionalSpells/0/known/2/daily/1/0'],
  ['Fixture','/startingEquipment/defaultData/0/a/0'],['Other','/startingEquipment/defaultData/0/a/1/item'],
  ['Fixture','/prerequisite/0/feat/0'],['Fixture','/entries/0/classFeature'],['Other','/entries/0/classFeature']
 ]);
 expect(stats.selectors).toBe(1);
 expect(stats.defaulted).toBeGreaterThan(0);
 expect(hits.some(h=>h.path==='/description'||h.path==='/entries/1')).toBe(false);
 const bad:any[]=[];
 collectStructuredUidSources({attachedSpells:['Spell|Fixture#unsupported','No source'],ammoType:'Ammo|Other'},'item',(code:string)=>bad.push(code));
 expect(bad).toEqual(['Other']);
});
test('integrates structured UID occurrences into literal candidate routing without approval',()=>{
 const f=fixture();
 const raw={...f.raw.spell[0],prerequisite:[{spell:['Example|Fixture']}]};
 f.raw.spell[0]=raw;
 const {fingerprint,...planBody}=f.plan;
 const rows=planBody.rows.map((r:any)=>r.kind==='spell'?{...r,valueFingerprint:digest(raw)}:r);
 const plan=seal({...planBody,rows});
 const {fingerprint:mf,...manifestBody}=f.manifest;
 const manifest=seal({...manifestBody,bindings:{inputPlan:plan.fingerprint},ledger:rows.map((r:any)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),inputFingerprint:r.valueFingerprint,sourceId:r.sourceId}))});
 const {fingerprint:ifp,...identityBody}=f.identity;
 const identity=seal({...identityBody,bindings:{inputPlan:plan.fingerprint}});
 const w=buildIdentityReferenceReview(plan,manifest,f.snapshots,identity).worksheet;
 expect(w.summary.byChannel.explicitStructuredUidSource).toBe(2);
 expect(w.summary.occurrences).toBe(12);
 expect(w.summary.sourceReviewRoutes).toEqual({otherReferenceEvidenceReview:2,unobservedInCoveredChannelsReview:1});
 expect(w.records.every((r:any)=>r.approval===false&&r.identityEstablished===false)).toBe(true);
});
