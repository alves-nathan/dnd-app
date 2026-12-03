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
