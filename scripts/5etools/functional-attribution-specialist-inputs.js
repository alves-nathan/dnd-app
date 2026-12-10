'use strict';
// Private specialist inputs. Route contracts specify evidence that must be
// established before integration; they are not results of those checks.
const {digest}=require('./integrated-review');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=body=>({...body,fingerprint:digest(body)});
const clone=v=>JSON.parse(JSON.stringify(v));
const contracts={
 consultation:{owner:'19A/19B',target:'privateConsultationProjection',requiredChecks:['identifyConsultableFields','preserveRawProvenance','validateReadOnlyProjection','exerciseSearchAndReadback']},
 dependencySupport:{owner:'19A/19D',target:'qualifiedDependencyEvidence',requiredChecks:['identifyDeclarationAndRelationKind','qualifyTargetNamespaceAndEdition','verifyEndpointCoverage','testAmbiguityAndMissingTargets']},
 mechanicalSupport:{owner:'19C/19D',target:'mechanicalConsumerContract',requiredChecks:['identifyMechanicalFieldsAndRuleEdition','defineExpectedBehavior','bindProductionConsumer','verifyIndependentRegressionOracle']}
};
function buildSpecialistInputs(report,queue,evidence){
 const items=[],seen=new Set(),byRoute={},byCategory={};
 assert(queue.bindings.attributionDisposition===report.fingerprint&&queue.bindings.unattributedEvidence===evidence.fingerprint,'functionalSpecialistInputBindingMismatch');
 const raw=new Map(evidence.records.map(r=>[r.coordinate,r]));
 for(const item of queue.items){
  if(!Object.hasOwn(contracts,item.route))continue;
  const contract=contracts[item.route];
  assert(item.blocked===true&&item.decisionRecorded===true&&item.approval===false&&item.executable===false&&item.runtimeEligible===false,'functionalSpecialistInputBindingMismatch');
  const records=item.rows.map(row=>{
   const source=raw.get(row.coordinate);
   assert(source&&!seen.has(row.coordinate)&&source.classification==='classifiedNeutralSupport'&&source.category===item.category&&source.origin===item.origin&&source.inputFingerprint===row.inputFingerprint&&digest(source.value)===row.inputFingerprint&&source.ownership==='notEstablished'&&source.selected===false&&source.approval===false&&source.executable===false&&source.runtimeEligible===false,'functionalSpecialistInputRecordMismatch');
   seen.add(row.coordinate);
   return {coordinate:source.coordinate,origin:source.origin,path:source.path,kind:source.kind,index:source.index,blob:source.blob,sourceId:source.sourceId,inputFingerprint:source.inputFingerprint,evidenceFingerprint:digest(source),value:clone(source.value)};
  });
  const checks=contract.requiredChecks.map(code=>({code,status:'pending'}));
  items.push(seal({workId:item.workId,workFingerprint:item.fingerprint,route:item.route,category:item.category,role:item.role,origin:item.origin,decision:clone(item.decision),owner:contract.owner,target:contract.target,checks,records,rowCount:records.length,activation:'review-required',approval:false,runtimeEligible:false,executable:false}));
  byRoute[item.route]=(byRoute[item.route]||0)+records.length;
  byCategory[item.category]=(byCategory[item.category]||0)+records.length;
 }
 const expected=report.summary.requiredSpecialistWork;
 assert(seen.size===expected&&Object.keys(contracts).every(route=>(byRoute[route]||0)===(queue.summary.byRoute[route]||0)),'functionalSpecialistInputCoverageMismatch');
 return seal({schemaVersion:'dnd-upstream-functional-attribution-specialist-inputs.v1',commits:report.commits,bindings:{...queue.bindings,workQueue:queue.fingerprint},summary:{groups:items.length,rows:seen.size,byRoute,byCategory,checksEstablished:0},items,scope:'privateSpecialistReviewInputsOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildSpecialistInputs};
