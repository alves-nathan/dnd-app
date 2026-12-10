const {buildContractCoverage,classify}=require('../../scripts/5etools/functional-contract-coverage');
const {digest}=require('../../scripts/5etools/integrated-review');
const seal=(b:any)=>({...b,fingerprint:digest(b)});
function fixture(){
 const bindings={inputPlan:'plan',manifest:'manifest'};
 const work=[{action:'qualifiedReference',diagnostic:'homebrewSpellReferencePending',owner:'19D',groupId:'g1'},{action:'qualifiedReference',diagnostic:'homebrewDependencyEndpointsReviewPending',owner:'19D',groupId:'g2'}];
 const row={coordinate:'c',status:'partialReview',inputFingerprint:'input',ledgerFingerprint:'ledger',outputs:[{id:'item',fingerprint:'out'}],work};
 const queue=seal({schemaVersion:'dnd-upstream-functional-contract-work-queue.v1',bindings,rows:[row],summary:{physicalRows:1,obligations:2,byStatus:{partialReview:1},byAction:{qualifiedReference:2},semanticClosureEstablished:0},complete:false,runtimeEligible:false,executable:false});
 const reference=seal({schemaVersion:'dnd-upstream-reference-contract-reconciliation.v1',bindings:{workQueue:queue.fingerprint},summary:{semanticClosureEstablished:0},records:[],complete:false,runtimeEligible:false,executable:false});
 const names={itemMechanical:'item-mechanical',derivedCreature:'derived-creature',classChoice:'class-choice',originGrant:'origin-grant',qualifiedReference:'qualified-reference',collection:'collection',publicationAccess:'publication-access',residualContract:'residual-contract'};
 const sessions:Record<string,any>={};
 const record={coordinate:'c',inputFingerprint:'input',ownerId:'item',outputFingerprint:'out',rulesEra:'2014',work:work.map(w=>w.diagnostic),edges:[{status:'identityLookupReady'},{status:'identityPending'}]};
 function update(records:any[]){
  sessions.qualifiedReferenceSession={prepared:seal({schemaVersion:'dnd-upstream-qualified-reference-context.v1',bindings,summary:{outputRecords:records.length,semanticClosureEstablished:0},owners:records,complete:false,runtimeEligible:false,executable:false})};
 }
 for(const [name,schema] of Object.entries(names))sessions[name+'Session']={prepared:seal({schemaVersion:'dnd-upstream-'+schema+'-context.v1',bindings,summary:{outputRecords:0,semanticClosureEstablished:0},owners:[],complete:false,runtimeEligible:false,executable:false})};
 update([record]);return {queue,reference,sessions,record,update};
}
test('shared diagnostic witnesses are not counted as resolved obligations',()=>{
 const f=fixture(),r=buildContractCoverage(f.queue,f.sessions,f.reference);
 expect(r.summary).toMatchObject({obligations:2,partialObligations:2,outputObligations:2,sharedOutputObligations:2,byState:{partialEvidence:2},semanticClosureEstablished:0});
 expect(r.records.every((v:any)=>v.outputs[0].attribution==='sharedOwnerAction'&&v.semanticClosure==='notEstablished')).toBe(true);
 expect(r.approval).toBe(false);
});
test('missing, stale and duplicate evidence fails rather than dropping work',()=>{
 const f=fixture();f.update([]);
 expect(()=>buildContractCoverage(f.queue,f.sessions,f.reference)).toThrow('functionalContractCoverageOutputMissing');
 f.update([{...f.record,outputFingerprint:'stale'}]);
 expect(()=>buildContractCoverage(f.queue,f.sessions,f.reference)).toThrow('functionalContractCoverageMismatch');
 f.update([f.record,f.record]);
 expect(()=>buildContractCoverage(f.queue,f.sessions,f.reference)).toThrow('functionalContractCoverageMismatch');
});
test('copy lineage and prerequisite evidence cannot satisfy unrelated actions',()=>{
 expect(classify('derivedCreature',{rulesEra:'2014',work:['copyMechanicalContract','creatureMechanicalContract'],fields:[{path:'/copyLineage',status:'literalVerified'}]},'creatureMechanicalContract')).toMatchObject({ready:0,unsupported:true});
 expect(classify('classChoice',{rulesEra:'2014',fields:[{kind:'prerequisiteAndChoice',status:'literalVerified'}]},'optionalFeatureOwner')).toMatchObject({ready:0,pending:0});
 expect(classify('qualifiedReference',{rulesEra:'unknown',edges:[{status:'identityLookupReady'}]},'qualifiedReference')).toMatchObject({ready:0,pending:1});
});
export {};
