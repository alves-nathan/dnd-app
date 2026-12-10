const {buildCollectionContext}=require('../../scripts/5etools/functional-collection-context');
const coord=(r:any)=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
function fixture(include=false){
 const owner={origin:'homebrew',path:'a.json',kind:'feat',index:0,blob:'a',disposition:'included',valueFingerprint:'owner',sourceId:'["homebrew","A"]'};
 const target={origin:'homebrew',path:'b.json',kind:include?'spell':'itemProperty',index:0,blob:'b',disposition:'included',valueFingerprint:'target',sourceId:'["homebrew","B"]',homebrewReview:{rulesEra:'2014'}};
 const e={ordinal:0,kind:target.kind,origin:'homebrew',source:'B',targetPath:target.path,...(include?{verifiedOccurrences:1}:{verifiedDefinitions:1})};
 const code=include?'homebrewIncludeCollectionReviewPending':'homebrewDependencyDefinitionReviewPending';
 const evidence={status:include?'includeCollectionVerifiedReviewPending':'definitionEndpointsVerifiedReviewPending',runtimeEligible:false,semanticClosure:'notEstablished',...(include?{collections:[e]}:{edges:[e]})};
 const item={id:'owner',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path:owner.path,index:0,blob:'a',commit:'commit'},metadata:{[include?'homebrewIncludeCollectionReview':'homebrewDependencyDefinitionReview']:evidence}};
 const targetItem={id:'target',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path:target.path,index:0,blob:'b',commit:'commit'},metadata:{}};
 const plan={fingerprint:'plan',commits:{homebrew:'commit'},rows:[owner,target]};
 const manifest={fingerprint:'manifest',ledger:[{coordinate:coord(owner),inputFingerprint:'owner',status:'partialReview',diagnostics:[code],outputs:[{id:'owner',fingerprint:'ofp'}]},{coordinate:coord(target),inputFingerprint:'target',status:include?'convertedReview':'definitionSupportReview',diagnostics:[],outputs:include?[{id:'target',fingerprint:'tfp'}]:[],...(include?{}:{referenceOutput:{id:'target',usage:'definitionSupport',fingerprint:'tfp'}})}]};
 const edge={field:include?'includes':'dependencies',kind:target.kind,source:'B',origin:'homebrew',targetPath:target.path,expectedOccurrences:1,matchedOccurrences:1,status:include?'includeSemanticsPending':'referenceEndpointsReviewPending',witnesses:[{coordinate:coord(target),inputFingerprint:'target',status:include?'directOutput':'definitionEvidence',...(include?{itemId:'target'}:{referenceId:'target'})}]};
 const file={fingerprint:'file',groups:[{path:'a.json',era:'2014',consumerIds:['owner'],edges:[edge]}]};
 const items=include?[item,targetItem]:[item];
 return {plan,manifest,items,file,edge};
}
test.each([false,true])('exact collection lookup remains read-only (%s)',include=>{
 const f=fixture(include),s=buildCollectionContext(f.plan,f.manifest,f.items,f.file),record=s.prepared.records[0];
 expect(record.status).toBe('collectionLookupReady');
 expect(s.prepared.summary).toMatchObject({physicalRows:1,obligations:1,collections:1,witnesses:1});
 const q={schemaVersion:'dnd-upstream-collection-request.v1',contextFingerprint:s.prepared.fingerprint,recordFingerprint:record.fingerprint,rulesEra:'2014'};
 const review={recordFingerprint:record.fingerprint,ownerOutputFingerprint:'ofp',rulesEra:'2014',scope:'collectionIdentityLookupOnly',collectionFingerprints:record.collectionFingerprints,compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{collections:[{witnesses:[{id:'target',outputFingerprint:'tfp'}]}]},mergeAuthorized:false,dependencyClosureAuthorized:false,grantAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>s.evaluate({...q,review:{...review,collectionFingerprints:['stale']}})).toThrow('functionalCollectionReviewMismatch');
 expect(s.evaluate({...q,rulesEra:'2024'}).reason).toBe('ownerEditionMismatch');
 f.edge.witnesses.length=0;
 const pending=buildCollectionContext(f.plan,f.manifest,f.items,f.file);
 expect(pending.prepared.records[0].status).toBe('contextPending');
 expect(pending.prepared.summary.obligations).toBe(1);
});
test('include cannot claim a derived output or different era',()=>{
 const f=fixture(true);
 f.items[1].source.rulesEra='2024';
 expect(buildCollectionContext(f.plan,f.manifest,f.items,f.file).prepared.records[0].status).toBe('contextPending');
 f.items[1].source.rulesEra='2014';
 Object.assign(f.items[1].metadata,{versionOrigin:'derived'});
 expect(buildCollectionContext(f.plan,f.manifest,f.items,f.file).prepared.records[0].status).toBe('contextPending');
});
export {};
