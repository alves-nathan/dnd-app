const {buildPublicationAccessContext,publicationProjection}=require('../../scripts/5etools/functional-publication-access-context');
const {digest}=require('../../scripts/5etools/integrated-review');
test('publication citations do not resolve source identity, reprints or qualifiers',()=>{
 expect(publicationProjection('otherSources',{source:'A',page:12})).toEqual({type:'literalPublicationCitation',sourceCode:'A',page:12,publicationIdentity:'notEstablished'});
 expect(publicationProjection('reprintedAs','Name|A')).toBeNull();
 expect(publicationProjection('additionalSources',{source:'A',page:12,condition:'x'})).toBeNull();
 expect(publicationProjection('otherSources',{source:'A',page:-1})).toBeNull();
});
function fixture(){
 const raw={name:'Example',source:'B',otherSources:[{source:'A',page:7}],reprintedAs:['Example|A']};
 const row={origin:'homebrew',kind:'spell',path:'b.json',index:0,rootArray:true,blob:'blob',valueFingerprint:digest(raw),disposition:'included'};
 const coordinate=JSON.stringify(['homebrew','b.json','spell',0]);
 const item={id:'owner',kind:'spell',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path:'b.json',index:0,blob:'blob',commit:'commit',lineage:[]},metadata:{homebrewSpellPublicationReview:{status:'publicationRelationshipPending',runtimeEligible:false,observed:{otherSources:raw.otherSources,reprintedAs:raw.reprintedAs}}},payload:{mechanics:{upstreamSpellRecord:raw}}};
 const plan={fingerprint:'plan',commits:{homebrew:'commit'},rows:[row]};
 const manifest={fingerprint:'manifest',ledger:[{coordinate,inputFingerprint:row.valueFingerprint,status:'partialReview',diagnostics:['homebrewSpellPublicationRelationshipPending'],outputs:[{id:'owner',fingerprint:'ofp'}]}]};
 const snapshots={homebrew:{commit:'commit',files:new Map([['b.json','blob']]),readJson:()=>({spell:[raw]})}};
 const typed={fingerprint:'typed',edges:[],alternativeSpellForward:{records:[]}};
 return {raw,item,plan,manifest,snapshots,typed};
}
test('consultation is bound to owner, raw declaration and explicit review',()=>{
 const f=fixture(),s=buildPublicationAccessContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed);
 const field=s.prepared.records[0].fields.find((x:any)=>x.kind==='otherSources');
 expect(s.prepared.summary).toMatchObject({physicalRows:1,obligations:1,fields:2,byStatus:{contextPending:1,lookupReady:1}});
 const q={schemaVersion:'dnd-upstream-publication-access-request.v1',contextFingerprint:s.prepared.fingerprint,fieldFingerprint:field.fingerprint,rulesEra:'2014'};
 const review={fieldFingerprint:field.fingerprint,ownerOutputFingerprint:'ofp',projectionFingerprint:digest(field.projection),rulesEra:'2014',scope:'declarationLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{sourceCode:'A',page:7},aliasAuthorized:false,precedenceAuthorized:false,grantAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>s.evaluate({...q,review:{...review,projectionFingerprint:'stale'}})).toThrow('functionalPublicationAccessReviewMismatch');
 expect(s.evaluate({...q,rulesEra:'2024'}).reason).toBe('ownerEditionMismatch');
 f.raw.otherSources[0].page=9;
 expect(()=>buildPublicationAccessContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed)).toThrow('functionalPendingMaterializationInputMismatch');
});
test('absence of class list is a declaration, never a spell grant',()=>{
 const f=fixture();
 f.manifest.ledger[0].diagnostics=['homebrewSpellAccessReviewPending'];
 Object.assign(f.item.metadata,{homebrewSpellAccess:{runtimeEligible:false,direct:[],alternativeFields:[],otherAccessFields:[],policy:'directClassListNotObserved',listObservation:'classesAbsent'}});
 const s=buildPublicationAccessContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed);
 expect(s.prepared.records[0].fields[0]).toMatchObject({status:'lookupReady',projection:{type:'noDirectListDeclared',observation:'classesAbsent'}});
 Object.assign(f.item.metadata,{homebrewCopyReview:{status:'review'}});
 expect(buildPublicationAccessContext(f.plan,f.manifest,[f.item],f.snapshots,f.typed).prepared.records[0].fields[0].status).toBe('contextPending');
});
export {};
