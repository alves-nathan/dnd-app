const {classifyReference,buildQualifiedReferenceContext}=require('../../scripts/5etools/functional-qualified-reference-context');
const {digest}=require('../../scripts/5etools/integrated-review');
test('identity alone never bypasses namespace, edition or declared dependency checks',()=>{
 const owner={id:'owner',path:'a.json',rulesEra:'2014',derived:false};
 const e={status:'resolvedIdentity',basis:'explicitUid'};
 const target={id:'target',type:'canonical',origin:'homebrew',path:'b.json',kind:'spell',coordinate:'b',inputFingerprint:'input',rulesEra:'2014',derived:false};
 expect(classifyReference(owner,e,target,null).status).toBe('namespacePending');
 expect(classifyReference(owner,e,{...target,path:'a.json'},null).reason).toBe('sameFileSameEra');
 expect(classifyReference(owner,e,{...target,rulesEra:'2024'},null).status).toBe('editionPending');
 expect(classifyReference(owner,{...e,defaulted:true},target,null).status).toBe('declarationPending');
 const group={path:'a.json',era:'2014',consumerIds:['owner'],edges:[{field:'dependencies',origin:'homebrew',targetPath:'b.json',kind:'spell',status:'directEndpointsReviewPending',expectedOccurrences:1,matchedOccurrences:1,witnesses:[{coordinate:'b',itemId:'target',status:'directOutput',inputFingerprint:'input'}]}]};
 expect(classifyReference(owner,e,target,group).reason).toBe('declaredCrossFileDependency');
 expect(classifyReference(owner,e,target,{...group,edges:[{...group.edges[0],field:'includes'}]}).status).toBe('namespacePending');
 const direct=group.edges[0].witnesses[0];
 for(const [status,siblingStatus] of [['referenceEndpointsReviewPending','definitionEvidence'],['outputOrEditionPending','outputless']]){
  const mixed={...group.edges[0],status,expectedOccurrences:2,matchedOccurrences:2,witnesses:[direct,{coordinate:'sibling',itemId:'other',status:siblingStatus,inputFingerprint:'other-input'}]};
  const g={...group,edges:[mixed]};
  expect(classifyReference(owner,e,target,g)).toEqual({status:'identityLookupReady',reason:'declaredCrossFileEndpointInPendingGroup',fileWitnessFingerprint:digest(mixed)});
  expect(classifyReference(owner,e,{...target,coordinate:'sibling',id:'other',inputFingerprint:'other-input'},g).status).toBe('namespacePending');
  expect(classifyReference(owner,e,{...target,inputFingerprint:'stale'},g).status).toBe('namespacePending');
  expect(classifyReference(owner,e,target,{...g,consumerIds:['other']}).status).toBe('namespacePending');
  expect(classifyReference(owner,e,target,{...g,path:'wrong.json'}).status).toBe('namespacePending');
  expect(classifyReference(owner,e,target,{...g,era:'2024'}).status).toBe('namespacePending');
  for(const invalid of [{...mixed,status:'scopeEvidenceMismatch'},{...mixed,field:'includes'},{...mixed,matchedOccurrences:1},{...mixed,witnesses:[direct]},{...mixed,witnesses:[direct,{...direct,status:'editionReview'}]}]){
   expect(classifyReference(owner,e,target,{...g,edges:[invalid]}).status).toBe('namespacePending');
  }
  expect(classifyReference(owner,e,target,{...g,edges:[mixed,mixed]}).status).toBe('namespacePending');
  expect(classifyReference(owner,{...e,defaulted:true},target,g).status).toBe('declarationPending');
 }
 expect(classifyReference(owner,e,{...target,origin:'main'},null).status).toBe('namespacePending');
 expect(classifyReference(owner,{...e,namespaceBasis:'explicitMainOnlySource'},{...target,origin:'main'},null).status).toBe('identityLookupReady');
});
test('literal lookup is output-bound and review gated',()=>{
 const raw='{@spell Example|BREW}',path='fixture.json',blob='blob',commit='commit';
 const row=(kind:string,index:number)=>({origin:'homebrew',path,kind,index,blob,disposition:'included',valueFingerprint:'input'+index});
 const rows=[row('feat',0),row('spell',1)];
 const make=(id:string,kind:string,index:number,payload:any)=>({id,kind,source:{rulesEra:'2014'},provenance:{origin:'homebrew',path,index,blob,commit,lineage:[]},payload,metadata:{}});
 const items=[make('owner','feat',0,{mechanics:{upstreamFeature:{entries:[raw]}}}),make('target','spell',1,{mechanics:{}})];
 const ledger=rows.map((r,i)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),inputFingerprint:r.valueFingerprint,status:i?'convertedReview':'partialReview',diagnostics:i?[]:['homebrewFeatureReferencePending'],outputs:[{id:items[i].id,fingerprint:digest(items[i])}]}));
 const e={fromId:'owner',family:'inline',path:'/payload/mechanics/upstreamFeature/entries/0',start:0,end:raw.length,raw,status:'resolvedIdentity',targetId:'target',basis:'explicitUid'};
 const plan={fingerprint:'plan',commits:{homebrew:commit},rows},manifest={fingerprint:'manifest',ledger};
 const s=buildQualifiedReferenceContext(plan,manifest,items,[],{byId:new Map(items.map(i=>[i.id,i])),lookup:()=>({status:'missingUpstreamIdentity'})},[e],{fingerprint:'file',groups:[]});
 const f=s.prepared.owners[0].edges.find((x:any)=>x.family==='inline');
 const q={schemaVersion:'dnd-upstream-qualified-reference-request.v1',contextFingerprint:s.prepared.fingerprint,edgeFingerprint:f.fingerprint,rulesEra:'2014'};
 const review={edgeFingerprint:f.fingerprint,rulesEra:'2014',scope:'literalReferenceIdentityOnly',ownerOutputFingerprint:f.ownerOutputFingerprint,endpointOutputFingerprint:f.endpoint.outputFingerprint,compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{endpoint:{id:'target'}},dependencyClosureAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>s.evaluate({...q,review:{...review,endpointOutputFingerprint:'stale'}})).toThrow('functionalQualifiedReferenceReviewMismatch');
});
test('shares a complete file group fingerprint across owners without aliasing their evidence',()=>{
 const commit='commit',blob='blob',path='fixture.json';
 const rows=[0,1,2,3].map(index=>({origin:'homebrew',path:index===3?'other.json':path,kind:'feat',index,blob,disposition:'included',valueFingerprint:'input'+index}));
 const items=rows.map(r=>({id:'owner-'+r.index,kind:'feat',source:{rulesEra:r.index===2?'2024':'2014'},provenance:{origin:'homebrew',path:r.path,index:r.index,blob,commit,lineage:[]},payload:{mechanics:{}},metadata:{}}));
 const ledger=rows.map((r,i)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),inputFingerprint:r.valueFingerprint,status:'partialReview',diagnostics:['homebrewFeatureReferencePending'],outputs:[{id:items[i].id,fingerprint:digest(items[i])}]}));
 const group={path,era:'2014',consumerIds:['owner-0','owner-1'],edges:[{status:'referenceEndpointsReviewPending',witnesses:[{coordinate:'private-fixture',inputFingerprint:'fp'}]},{status:'directEndpointsReviewPending',witnesses:[]},{status:'referenceEndpointsReviewPending',witnesses:[]}]};
 const revised={...group,era:'2024',consumerIds:['owner-2'],edges:[{status:'outputOrEditionPending',witnesses:[]}]};
 const plan={fingerprint:'plan',commits:{homebrew:commit},rows},manifest={fingerprint:'manifest',ledger};
 const fileDependencies={fingerprint:'file',groups:[group,revised]},before=JSON.stringify(fileDependencies);
 const build=()=>buildQualifiedReferenceContext(plan,manifest,items,[],{byId:new Map(items.map(i=>[i.id,i])),lookup:()=>({status:'missingUpstreamIdentity'})},[],fileDependencies).prepared;
 const first=build(),owners=first.owners;
 expect(first.summary).toMatchObject({physicalRows:4,outputRecords:4,fileDependencyOwners:3,ownersWithoutEdges:4});
 const expected={fingerprint:digest(group),statuses:['directEndpointsReviewPending','referenceEndpointsReviewPending']};
 expect(owners[0].fileEvidence).toEqual(expected);
 expect(owners[1].fileEvidence).toEqual(expected);
 expect(owners[2].fileEvidence).toEqual({fingerprint:digest(revised),statuses:['outputOrEditionPending']});
 expect(owners[3].fileEvidence).toBeNull();
 expect(owners[0].fileEvidence).not.toBe(owners[1].fileEvidence);
 expect(owners[0].fileEvidence.statuses).not.toBe(owners[1].fileEvidence.statuses);
 const {fingerprint,...body}=first;
 expect(fingerprint).toBe(digest(body));
 expect(build()).toEqual(first);
 owners[0].fileEvidence.statuses.push('tampered');
 owners[0].fileEvidence.fingerprint='tampered';
 expect(owners[1].fileEvidence).toEqual(expected);
 expect(JSON.stringify(fileDependencies)).toBe(before);
 expect(build().owners[0].fileEvidence).toEqual(expected);
 // No cache survives the call: a different group body gets a different hash.
 group.edges[0].witnesses[0].inputFingerprint='changed';
 expect(build().owners[0].fileEvidence.fingerprint).toBe(digest(group));
 expect(digest(group)).not.toBe(expected.fingerprint);
});
test('explicit prerequisite UID witnesses establish only reviewed identity, never eligibility',()=>{
 const commit='commit',blob='blob',path='fixture.json';
 const rows=['feat','feat','spell'].map((kind,index)=>({origin:'homebrew',path,kind,index,blob,disposition:'included',valueFingerprint:'input'+index}));
 const items=rows.map((r,index)=>({id:'item-'+index,kind:r.kind,source:{rulesEra:index===2?'2024':'2014'},provenance:{origin:'homebrew',path,index,blob,commit,lineage:[]},payload:{mechanics:index===0?{prerequisiteTree:{op:'and',children:[{op:'referenceRequirement',referenceType:'feat',raw:['Known|BREW','Known','Known|BREW|qualifier']},{op:'referenceRequirement',referenceType:'spell',raw:['Other|BREW']},{op:'referenceRequirement',referenceType:'unknown',raw:['Known|BREW']}]}}:{}},metadata:{}}));
 const ledger=rows.map((r,i)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),inputFingerprint:r.valueFingerprint,status:i?'convertedReview':'partialReview',diagnostics:i?[]:['homebrewFeatureReferencePending'],outputs:[{id:items[i].id,fingerprint:digest(items[i])}]}));
 const index={byId:new Map(items.map(i=>[i.id,i])),lookup:(origin:string,kinds:string[],target:any)=>{
  if(origin==='homebrew'&&target.source==='BREW'&&kinds.length===1){
   if(kinds[0]==='feat'&&target.name==='Known')return {status:'resolvedIdentity',targetId:'item-1',targetEra:'2014'};
   if(kinds[0]==='spell'&&target.name==='Other')return {status:'resolvedIdentity',targetId:'item-2',targetEra:'2024'};
  }
  return {status:'missingUpstreamIdentity'};
 }};
 const s=buildQualifiedReferenceContext({fingerprint:'plan',commits:{homebrew:commit},rows},{fingerprint:'manifest',ledger},items,[],index,[],{fingerprint:'file',groups:[]});
 const edges=s.prepared.owners[0].edges;
 expect(edges).toHaveLength(5);
 const f=edges.find((e:any)=>e.path.endsWith('/children/0/raw/0'));
 expect(f).toMatchObject({status:'identityLookupReady',reason:'sameFileSameEra',rawFingerprint:digest('Known|BREW'),semanticClosure:'notEstablished',runtimeEligible:false});
 expect(edges.find((e:any)=>e.path.endsWith('/children/0/raw/1'))).toMatchObject({status:'identityPending',reason:'sourceRequired'});
 expect(edges.find((e:any)=>e.path.endsWith('/children/0/raw/2'))).toMatchObject({status:'identityPending',reason:'unsupportedExpression'});
 expect(edges.find((e:any)=>e.path.endsWith('/children/1/raw/0'))).toMatchObject({status:'editionPending'});
 expect(edges.find((e:any)=>e.path.endsWith('/children/2'))).toMatchObject({status:'identityPending',reason:'selectorPending'});
 const q={schemaVersion:'dnd-upstream-qualified-reference-request.v1',contextFingerprint:s.prepared.fingerprint,edgeFingerprint:f.fingerprint,rulesEra:'2014'};
 const review={edgeFingerprint:f.fingerprint,rulesEra:'2014',scope:'literalReferenceIdentityOnly',ownerOutputFingerprint:f.ownerOutputFingerprint,endpointOutputFingerprint:f.endpoint.outputFingerprint,compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',result:{endpoint:{id:'item-1'}},dependencyClosureAuthorized:false,grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 expect(s.prepared.summary.semanticClosureEstablished).toBe(0);
});
test('binds exact class descriptors and literal feat map keys without evaluating access or grants',()=>{
 const commit='commit',blob='blob',path='fixture.json';
 const rows=['spell','class','feat','race'].map((kind,index)=>({origin:'homebrew',path,kind,index,blob,disposition:'included',valueFingerprint:'input'+index}));
 const known={name:'Known',source:'BREW'};
 const mechanics=[{upstreamSpell:{selectedClassAccess:[known,{...known,qualifier:'extra'},{name:'Known'}]},prerequisiteTree:{op:'classLevel',class:known,level:3}},{},{},{upstreamOrigin:{feats:[{'Feat~/One|BREW':true,'Feat|BREW':false},{any:1}]}}];
 const items=rows.map((r,i)=>({id:'item-'+i,kind:r.kind,source:{rulesEra:'2014'},provenance:{origin:'homebrew',path,index:i,blob,commit,lineage:[]},payload:{mechanics:mechanics[i]},metadata:{}}));
 const ledger=rows.map((r,i)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),inputFingerprint:r.valueFingerprint,status:i===0||i===3?'partialReview':'convertedReview',diagnostics:i===0?['homebrewSpellReferencePending']:i===3?['homebrewOriginReferencePending']:[],outputs:[{id:items[i].id,fingerprint:digest(items[i])}]}));
 const index={byId:new Map(items.map(i=>[i.id,i])),lookup:(origin:string,kinds:string[],target:any)=>{
  if(origin==='homebrew'&&target.source==='BREW'&&kinds.length===1){
   if(kinds[0]==='class'&&target.name==='Known')return {status:'resolvedIdentity',targetId:'item-1',targetEra:'2014'};
   if(kinds[0]==='feat'&&target.name==='Feat~/One')return {status:'resolvedIdentity',targetId:'item-2',targetEra:'2014'};
  }
  return {status:'missingUpstreamIdentity'};
 }};
 const s=buildQualifiedReferenceContext({fingerprint:'plan',commits:{homebrew:commit},rows},{fingerprint:'manifest',ledger},items,[],index,[],{fingerprint:'file',groups:[]});
 const spell=s.prepared.owners.find((o:any)=>o.ownerId==='item-0').edges;
 const race=s.prepared.owners.find((o:any)=>o.ownerId==='item-3').edges;
 expect(spell).toHaveLength(4);
 expect(spell.find((e:any)=>e.path.endsWith('/selectedClassAccess/0'))).toMatchObject({status:'identityLookupReady',rawFingerprint:digest(known)});
 expect(spell.find((e:any)=>e.path.endsWith('/selectedClassAccess/1'))).toMatchObject({status:'declarationPending',reason:'literalOutputWitnessUnavailable'});
 expect(spell.find((e:any)=>e.path.endsWith('/selectedClassAccess/2'))).toMatchObject({status:'identityPending'});
 expect(spell.find((e:any)=>e.path.endsWith('/prerequisiteTree'))).toMatchObject({status:'identityLookupReady',rawFingerprint:digest(known)});
 expect(race).toHaveLength(3);
 const f=race.find((e:any)=>e.path.endsWith('/Feat~0~1One|BREW'));
 expect(f).toMatchObject({status:'identityLookupReady',rawFingerprint:digest('Feat~/One|BREW')});
 expect(race.filter((e:any)=>e.status==='identityLookupReady')).toHaveLength(1);
 expect(s.prepared.summary.byStatus.identityLookupReady).toBe(3);
 const q={schemaVersion:'dnd-upstream-qualified-reference-request.v1',contextFingerprint:s.prepared.fingerprint,edgeFingerprint:f.fingerprint,rulesEra:'2014'};
 const review={edgeFingerprint:f.fingerprint,rulesEra:'2014',scope:'literalReferenceIdentityOnly',ownerOutputFingerprint:f.ownerOutputFingerprint,endpointOutputFingerprint:f.endpoint.outputFingerprint,compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',dependencyClosureAuthorized:false,grantAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
});
export {};
