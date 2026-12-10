'use strict';
// Reconcile obligations, not just output counts. Bounded evidence never
// establishes semantic closure. Multiple diagnostics can share a witness.
const {digest}=require('./integrated-review');
const assert=(ok,c='functionalContractCoverageMismatch')=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const key=(...v)=>JSON.stringify(v);
const bump=(o,k)=>o[k]=(Object.hasOwn(o,k)?o[k]:0)+1;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const era=v=>['2014','2024'].includes(v);
const routes={
 itemMechanicalContract:'itemMechanical',
 variantMechanicalContract:'derivedCreature',copyMechanicalContract:'derivedCreature',creatureMechanicalContract:'derivedCreature',
 classProgression:'classChoice',optionalFeatureOwner:'classChoice',prerequisiteAndChoice:'classChoice',
 originChoiceAndGrant:'originGrant',featureGrant:'originGrant',qualifiedReference:'qualifiedReference',
 qualifiedDefinition:'collection',includeCollection:'collection',
 publicationRelationship:'publicationAccess',spellAccessAndChoice:'publicationAccess',
 crossOwnerGrant:'residualContract',itemIdentityMigration:'residualContract',itemConversion:'residualContract',itemTypeDefinition:'residualContract',conversionDiagnostic:'residualContract'
};
const schemas={itemMechanical:'item-mechanical',derivedCreature:'derived-creature',classChoice:'class-choice',originGrant:'origin-grant',qualifiedReference:'qualified-reference',collection:'collection',publicationAccess:'publication-access',residualContract:'residual-contract'};
const validStates=new Set(['boundedEvidence','partialEvidence','pendingEvidence','unsupportedScope','noStructuredEvidence','noContract']);
function stateOf(ready,pending,unsupported,hasContext){
 if(unsupported)return 'unsupportedScope';
 if(!ready&&!pending)return hasContext?'pendingEvidence':'noStructuredEvidence';
 return ready?(pending?'partialEvidence':'boundedEvidence'):'pendingEvidence';
}
function classify(name,record,action){
 let fields=record.fields??[],readyStatus='literalVerified',unsupported=record.status==='unsupportedOwner',hasContext=false;
 if(name==='classChoice')fields=fields.filter(f=>action==='classProgression'?['classProgression','featureOwner'].includes(f.kind):f.kind===action);
 if(name==='derivedCreature'){
  fields=fields.filter(f=>action==='copyMechanicalContract'?f.path==='/copyLineage':f.path!=='/copyLineage');
  if(action==='creatureMechanicalContract'&&record.work.includes('copyMechanicalContract'))unsupported=true;
  if(action==='variantMechanicalContract')hasContext=(record.witnesses??[]).some(w=>w.kind==='variantBase');
 }
 if(name==='qualifiedReference'){fields=record.edges;readyStatus='identityLookupReady';hasContext=!!record.fileEvidence;}
 if(name==='publicationAccess'||name==='residualContract')readyStatus='lookupReady';
 if(name==='collection')return {ready:record.status==='collectionLookupReady'&&era(record.rulesEra)?1:0,pending:record.status==='collectionLookupReady'&&era(record.rulesEra)?0:1,unsupported:false,hasContext:true};
 const ready=era(record.rulesEra)&&!unsupported?fields.filter(f=>f.status===readyStatus).length:0;
 return {ready,pending:fields.length-ready,unsupported,hasContext};
}
function buildContractCoverage(queue,sessions,reference){
 const {fingerprint:qf,...qb}=queue;
 assert(queue.schemaVersion==='dnd-upstream-functional-contract-work-queue.v1'&&digest(qb)===qf&&queue.complete===false&&queue.runtimeEligible===false&&queue.executable===false&&queue.summary.semanticClosureEstablished===0);
 const {fingerprint:rf,...rb}=reference;
 assert(reference.schemaVersion==='dnd-upstream-reference-contract-reconciliation.v1'&&digest(rb)===rf&&reference.bindings.workQueue===qf&&reference.complete===false&&reference.runtimeEligible===false&&reference.executable===false&&reference.summary.semanticClosureEstablished===0);
 const bindings={workQueue:qf,referenceContracts:rf},expected=new Map(),evidence=new Map(),refs=new Map(),summary={physicalRows:queue.rows.length,obligations:0,partialObligations:0,referenceObligations:0,outputObligations:0,byState:{},byAction:{},byContract:{},byOutputState:{},sharedOutputObligations:0,withoutContract:0,semanticClosureEstablished:0,runtimeEligible:false,countsAdditiveAcrossUnits:false};
 for(const r of queue.rows){
  assert(!expected.has(r.coordinate)&&['partialReview','mechanicalReferencePending'].includes(r.status));
  expected.set(r.coordinate,r);
 }
 assert(expected.size===queue.summary.physicalRows);
 for(const rr of reference.records){
  const r=expected.get(rr.coordinate);
  assert(r?.status==='mechanicalReferencePending'&&r.work.length===1&&r.work[0].action===rr.action&&r.inputFingerprint===rr.inputFingerprint&&r.ledgerFingerprint===rr.ledgerFingerprint&&r.referenceOutput.id===rr.referenceId&&validStates.has(rr.state)&&!refs.has(rr.coordinate));
  refs.set(rr.coordinate,rr);
 }
 assert(refs.size===(queue.summary.byStatus.mechanicalReferencePending||0));
 for(const [name,schema] of Object.entries(schemas)){
  const p=sessions[name+'Session']?.prepared;
  assert(p,'functionalContractCoverageSessionMissing');
  const {fingerprint,...body}=p,records=p.owners??p.records;
  assert(p.schemaVersion==='dnd-upstream-'+schema+'-context.v1'&&digest(body)===fingerprint&&p.bindings.inputPlan===queue.bindings.inputPlan&&p.bindings.manifest===queue.bindings.manifest&&p.complete===false&&p.runtimeEligible===false&&p.executable===false&&p.summary.semanticClosureEstablished===0&&Array.isArray(records)&&records.length===p.summary.outputRecords);
  bindings[name]=fingerprint;
  for(const record of records){
   const r=expected.get(record.coordinate),output=r?.outputs.find(o=>o.id===record.ownerId);
   assert(r?.status==='partialReview'&&output&&r.inputFingerprint===record.inputFingerprint&&output.fingerprint===(record.outputFingerprint??record.ownerOutputFingerprint));
   const work=r.work.filter(w=>routes[w.action]===name&&(name==='qualifiedReference'?record.work.includes(w.diagnostic):['publicationAccess','residualContract'].includes(name)?w.diagnostic===record.diagnostic&&w.action===record.action:name==='collection'?w.action===record.action:name==='itemMechanical'?true:record.work.includes(w.action)));
   assert(work.length>0);
   // A combined report must not attribute an unrelated action's fields
   // to this obligation. Same-action diagnostics share evidence explicitly.
   if(Array.isArray(record.work)){
    const declared=name==='qualifiedReference'?work.map(w=>w.diagnostic):work.map(w=>w.action);
    assert(record.work.every(v=>declared.includes(v)));
   }
   const fingerprintOfRecord=record.fingerprint??digest(record);
   for(const w of work){
    const k=key(r.coordinate,w.diagnostic,output.id);
    assert(!evidence.has(k));
    const counts=classify(name,record,w.action),shared=work.filter(x=>x.action===w.action).length>1;
    evidence.set(k,{contract:name,evidenceFingerprint:fingerprintOfRecord,attribution:shared?'sharedOwnerAction':'ownerAction',state:stateOf(counts.ready,counts.pending,counts.unsupported,counts.hasContext),readyFields:counts.ready,pendingFields:counts.pending});
   }
  }
 }
 const records=[],seen=new Set();
 function count(w,state,contract){
  assert(validStates.has(state));summary.obligations++;bump(summary.byState,state);bump(summary.byContract,contract??'none');
  const a=summary.byAction[w.action]??={};summary.byAction[w.action]=a;bump(a,state);
  if(state==='noContract')summary.withoutContract++;
 }
 for(const r of queue.rows)for(const w of r.work){
  let state,contract,outputs=[];
  if(r.status==='mechanicalReferencePending'){
   const rr=refs.get(r.coordinate);assert(rr);summary.referenceObligations++;state=rr.state;contract=rr.contract;
   outputs=[{id:r.referenceOutput.id,outputFingerprint:r.referenceOutput.fingerprint,state,evidenceFingerprint:rr.evidenceFingerprint??null,attribution:'physicalReference'}];
  }else{
   summary.partialObligations++;contract=routes[w.action]??null;
   assert(r.outputs.length);
   for(const o of r.outputs){
    const k=key(r.coordinate,w.diagnostic,o.id),e=evidence.get(k);
    assert(!contract||e,'functionalContractCoverageOutputMissing');
    if(e){assert(!seen.has(k)&&e.contract===contract);seen.add(k);}
    const x={id:o.id,outputFingerprint:o.fingerprint,...(e??{state:'noContract',attribution:'none'})};
    outputs.push(x);
    if(x.attribution==='sharedOwnerAction')summary.sharedOutputObligations++;
   }
   const bounded=outputs.filter(o=>o.state==='boundedEvidence').length,partial=outputs.some(o=>o.state==='partialEvidence');
   state=!contract?'noContract':bounded===outputs.length?'boundedEvidence':bounded||partial?'partialEvidence':outputs.every(o=>o.state==='unsupportedScope')?'unsupportedScope':outputs.every(o=>o.state==='noStructuredEvidence')?'noStructuredEvidence':'pendingEvidence';
  }
  for(const o of outputs){summary.outputObligations++;bump(summary.byOutputState,o.state);}
  count(w,state,contract);
  records.push({coordinate:r.coordinate,inputFingerprint:r.inputFingerprint,ledgerFingerprint:r.ledgerFingerprint,diagnostic:w.diagnostic,action:w.action,owner:w.owner,groupId:w.groupId,contract,state,outputs,semanticClosure:'notEstablished',runtimeEligible:false});
 }
 assert(seen.size===evidence.size&&summary.obligations===queue.summary.obligations&&summary.obligations===summary.partialObligations+summary.referenceObligations&&Object.values(summary.byOutputState).reduce((n,v)=>n+v,0)===summary.outputObligations);
 for(const [action,n] of Object.entries(queue.summary.byAction))assert(Object.values(summary.byAction[action]??{}).reduce((a,b)=>a+b,0)===n);
 return seal({schemaVersion:'dnd-upstream-contract-coverage.v1',bindings,summary,records:records.sort((a,b)=>cmp(a.coordinate,b.coordinate)||cmp(a.diagnostic,b.diagnostic)),scope:'privateObligationEvidenceCoverageOnly',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildContractCoverage,classify};
