const {digest}=require('../../scripts/5etools/integrated-review');
const {prepareLinkedLootReview,applyLinkedLootReview}=require('../../scripts/5etools/functional-linked-loot-review');
const seal=(body:any)=>({...body,fingerprint:digest(body)});
function fixture(){
 const plan={fingerprint:'plan',commits:{main:'fixture-main',homebrew:'fixture-brew',application:'fixture-app'}};
 const template={coordinate:'template',inputFingerprint:'template-fp',sourceId:JSON.stringify(['main','DMG']),ledgerStatus:'partialReview'};
 const base={coordinate:'base',inputFingerprint:'base-fp',sourceId:JSON.stringify(['main','PHB']),ledgerStatus:'convertedReview'};
 const out={id:'fixture-item',packId:'pack',outputFingerprint:'out-fp'};
 const table=(coordinate:string)=>({coordinate,inputFingerprint:coordinate+'-fp',sourceId:template.sourceId,ledgerStatus:'sourcePending'});
 const tables=[table('t1'),table('t2')];
 const ledger=[{...template,status:template.ledgerStatus,outputs:[{id:out.id,packId:out.packId,fingerprint:out.outputFingerprint}]},{...base,status:base.ledgerStatus,outputs:[]},...tables.map(t=>({...t,status:t.ledgerStatus,outputs:[]}))];
 const manifest={fingerprint:'manifest',ledger};
 const w={status:'prefixReviewOutputWitness',pairs:[{template,base,baseName:'Fixture Armor',baseSource:'PHB',name:'+1 Fixture Armor',source:'DMG'}],outputs:[out],aliasEstablished:false,semanticClosure:'notEstablished',runtimeEligible:false};
 const edge=(t:any)=>({source:'DMG',name:'Fixture Armor +1',table:t.coordinate,itemStatus:'variantOutputMissing',tableStatus:'physicalTableVerified',status:'endpointEvidencePending',endpointEvidenceStatus:'prefixReviewOutputWitness',nameWitness:w,outputs:[],tables:[t],semanticClosure:'notEstablished',runtimeEligible:false});
 const report=seal({schemaVersion:'dnd-upstream-functional-mechanical-support-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},scope:'privateMechanicalSupportEvidenceOnly',approval:false,complete:false,runtimeEligible:false,executable:false,summary:{linkedLootEdges:2,linkedLootByStatus:{endpointEvidencePending:2}},records:[{coordinate:'decl',inputFingerprint:'decl-fp',shape:'linkedLootDeclaration',status:'structuralShapeVerified',linkedLootEdges:tables.map(edge)}]});
 return {plan,manifest,report};
}
test('reviews one literal loot name with all table edges but does not establish a global alias',()=>{
 const {plan,manifest,report}=fixture(),{worksheet,decisionsTemplate}=prepareLinkedLootReview(plan,manifest,report);
 expect(worksheet.summary).toMatchObject({claims:1,pendingEdges:2,eligibleClaims:1,eligibleEdges:2});
 expect(applyLinkedLootReview(plan,manifest,report,decisionsTemplate).summary.acceptedEdges).toBe(0);
 const doc={...decisionsTemplate,decisions:decisionsTemplate.decisions.map((d:any)=>({...d,disposition:'acceptLocalLookupWitness',reviewer:'fixture',reason:'qualified pair'}))};
 const result=applyLinkedLootReview(plan,manifest,report,doc);
 expect(result.summary).toMatchObject({acceptedClaims:1,acceptedEdges:2,semanticPendingEdges:2});
 expect(result.records[0]).toMatchObject({lookup:{scope:'linkedLootDeclarationOnly',tables:[{coordinate:'t1'},{coordinate:'t2'}]},aliasEstablished:false,runtimeEligible:false});
 expect(result).toMatchObject({complete:false,aliasEstablished:false,runtimeEligible:false});
 expect(JSON.stringify(result.summary)).not.toContain('Fixture Armor');
 expect(()=>applyLinkedLootReview(plan,manifest,report,{...doc,decisions:[...doc.decisions,...doc.decisions]})).toThrow('functionalLinkedLootReviewDecisionMismatch');
 expect(()=>applyLinkedLootReview(plan,manifest,report,{...doc,decisions:doc.decisions.map((d:any)=>({...d,reason:''}))})).toThrow('functionalLinkedLootReviewDispositionInvalid');
 expect(()=>prepareLinkedLootReview(plan,manifest,{...report,fingerprint:'stale'})).toThrow('functionalLinkedLootReviewBindingMismatch');
});
test('requires every table witness and rejects a forged output binding',()=>{
 const {plan,manifest,report}=fixture(),{fingerprint,...body}=report;
 const r=body.records[0],e=r.linkedLootEdges[1];
 const incomplete=seal({...body,records:[{...r,linkedLootEdges:[r.linkedLootEdges[0],{...e,tableStatus:'tableMissing',endpointEvidenceStatus:'endpointEvidencePending',tables:[]}]}]});
 const {worksheet,decisionsTemplate}=prepareLinkedLootReview(plan,manifest,incomplete);
 expect(worksheet.summary).toMatchObject({eligibleClaims:0,eligibleEdges:0,otherPendingEdges:2});
 expect(()=>applyLinkedLootReview(plan,manifest,incomplete,{...decisionsTemplate,decisions:decisionsTemplate.decisions.map((d:any)=>({...d,disposition:'acceptLocalLookupWitness',reviewer:'fixture',reason:'fixture'}))})).toThrow('functionalLinkedLootReviewDispositionInvalid');
 expect(()=>prepareLinkedLootReview(plan,{...manifest,ledger:manifest.ledger.map(l=>l.coordinate==='template'?{...l,outputs:[]}:l)},report)).toThrow('functionalLinkedLootReviewWitnessMismatch');
});
test('lookup stays scoped to the exact declaration and table with independent edition review',()=>{
 const {plan,manifest,report}=fixture();
 manifest.ledger.push({coordinate:'decl',inputFingerprint:'decl-fp',sourceId:JSON.stringify(['main',null]),ledgerStatus:'sharedSupportPending',status:'sharedSupportPending',outputs:[]});
 const {fingerprint,...body}=report;
 const row=body.records[0],e=row.linkedLootEdges[0];
 const exact={...e,name:'Exact Fixture',itemStatus:'reviewVariantOutputVerified',status:'endpointWitnessesVerified',endpointEvidenceStatus:'exactEndpointWitness',outputs:[{id:'fixture-item',packId:'pack',outputFingerprint:'out-fp',template:'template',base:'base'}]};
 const full=seal({...body,summary:{linkedLootEdges:3,linkedLootByStatus:{endpointEvidencePending:2,endpointWitnessesVerified:1}},records:[{...row,linkedLootEdges:[...row.linkedLootEdges,exact]}]});
 const {decisionsTemplate}=prepareLinkedLootReview(plan,manifest,full);
 const doc={...decisionsTemplate,decisions:decisionsTemplate.decisions.map((d:any)=>({...d,disposition:'acceptLocalLookupWitness',reviewer:'fixture',reason:'fixture'}))};
 const {createLinkedLootSession}=require('../../scripts/5etools/functional-linked-loot-context');
 const pending=createLinkedLootSession(plan,manifest,full);
 const session=createLinkedLootSession(plan,manifest,full,doc);
 expect(session.prepared.summary).toEqual({edges:3,exact:1,reviewedLocalWitness:2,pending:0});
 const request=(s:any,f:any)=>({schemaVersion:'dnd-upstream-linked-loot-request.v1',contextFingerprint:s.prepared.fingerprint,rulesEra:'2014',coordinate:f.coordinate,source:f.source,name:f.name,tableName:f.tableName});
 for(const f of session.prepared.edges){
  const q=request(session,f),editionReview={contextFingerprint:q.contextFingerprint,edgeFingerprint:f.fingerprint,rulesEra:'2014',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
  expect(session.evaluate(q).reason).toBe('editionReviewPending');
  const matched=session.evaluate({...q,editionReview});
  expect(matched).toMatchObject({status:'contextSatisfied',lookup:{mode:f.mode,output:{id:'fixture-item'},table:{coordinate:f.tableName}},aliasEstablished:false,writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false});
  expect(session.evaluate({...q,editionReview:{...editionReview,compatible:false}}).reason).toBe('editionDeclined');
  expect(()=>session.evaluate({...q,editionReview:{...editionReview,edgeFingerprint:'stale'}})).toThrow('functionalLinkedLootContextEditionMismatch');
  expect(session.evaluate({...q,tableName:'missing'}).reason).toBe('declarationNotFound');
  expect(session.evaluate({...q,name:f.name.toLowerCase()}).reason).toBe('declarationNotFound');
  if(f.mode==='reviewedLocalWitness')expect(pending.evaluate(request(pending,f)).reason).toBe('lookupDecisionPending');
 }
 const declined=createLinkedLootSession(plan,manifest,full,{...doc,decisions:doc.decisions.map((d:any)=>({...d,disposition:'decline'}))});
 expect(declined.evaluate(request(declined,declined.prepared.edges[0])).reason).toBe('lookupDeclined');
 expect(()=>createLinkedLootSession(plan,{...manifest,ledger:manifest.ledger.filter(l=>l.coordinate!=='decl')},full,doc)).toThrow('functionalLinkedLootContextDeclarationMismatch');
});
export {};
