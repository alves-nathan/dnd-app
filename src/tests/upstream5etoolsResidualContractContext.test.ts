const {buildResidualContractContext}=require('../../scripts/5etools/functional-residual-contract-context');
const {digest}=require('../../scripts/5etools/integrated-review');
function fixture(){
 const raw={name:'Example',source:'A',rarity:'unknown'};
 const row={origin:'main',path:'items.json',kind:'item',index:0,rootArray:true,blob:'blob',valueFingerprint:digest(raw),disposition:'included'};
 const item={id:'old',kind:'magicItem',identity:{canonicalKey:'old-key'},source:{rulesEra:'2014'},provenance:{origin:'5etools',path:'items.json',index:0,blob:'blob',commit:'commit'},payload:{mechanics:{upstreamItem:raw}},metadata:{classificationReconciliation:{schemaVersion:'dnd-item-kind-reconciliation.v1',status:'proposal',basis:'upstreamMundanePredicate',rarity:'unknown',migrationAuthorized:false,from:{id:'old',kind:'magicItem',canonicalKey:'old-key'},target:{id:'new',kind:'equipment',canonicalKey:'new-key',payload:{quantity:1}}}}};
 const plan={fingerprint:'plan',commits:{main:'commit'},rows:[row]};
 const manifest={fingerprint:'manifest',ledger:[{coordinate:JSON.stringify(['main','items.json','item',0]),inputFingerprint:row.valueFingerprint,status:'partialReview',diagnostics:['itemKindMigrationPending'],outputs:[{id:'old',fingerprint:'ofp'}]}]};
 const snapshots={main:{commit:'commit',files:new Map([['items.json','blob']]),readJson:()=>({item:[raw]})}};
 const typed={fingerprint:'typed',crossOwnerGrantContract:{records:[]}};
 return {raw,item,plan,manifest,snapshots,typed};
}
test('proposal consultation never authorizes a migration or rewrites legacy id',()=>{
 const f=fixture(),s=buildResidualContractContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed),field=s.prepared.records[0].fields[0];
 expect(field.status).toBe('lookupReady');
 const q={schemaVersion:'dnd-upstream-residual-contract-request.v1',contextFingerprint:s.prepared.fingerprint,fieldFingerprint:field.fingerprint,rulesEra:'2014'};
 const review={fieldFingerprint:field.fingerprint,ownerOutputFingerprint:'ofp',projectionFingerprint:digest(field.projection),rulesEra:'2014',scope:'residualEvidenceLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{from:{id:'old'},target:{id:'new'}},migrationAuthorized:false,grantAuthorized:false,diagnosticClosureAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>s.evaluate({...q,review:{...review,projectionFingerprint:'stale'}})).toThrow('functionalResidualContractReviewMismatch');
 expect(f.item.id).toBe('old');
 const collision=buildResidualContractContext(f.plan,f.manifest,[f.item,{...f.item,id:'new',metadata:{}}],f.snapshots,f.typed);
 expect(collision.prepared.records[0].fields[0].status).toBe('contextPending');
});
test('unrepaired conversion diagnostics retain their denominator and exact input',()=>{
 const f=fixture();f.manifest.ledger[0].diagnostics=['unsupportedVariantTransform'];
 const s=buildResidualContractContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed);
 expect(s.prepared.summary).toMatchObject({obligations:1,byAction:{conversionDiagnostic:1},byStatus:{contextPending:1}});
 f.raw.rarity='none';
 expect(()=>buildResidualContractContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed)).toThrow('functionalPendingMaterializationInputMismatch');
});
export {};
