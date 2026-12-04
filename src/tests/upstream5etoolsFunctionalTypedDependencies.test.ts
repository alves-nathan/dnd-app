const {digest}=require('../../scripts/5etools/integrated-review');
const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
function fixture(){
 const source={rulesEra:'2024'},items:any[]=[
  {id:'class',kind:'class',source,payload:{featureIds:['feature'],progression:[{featureIds:['feature']}]}},
  {id:'feature',kind:'feature',source,payload:{classId:'class',prerequisite:{spellIds:['missing']}}},
  {id:'spell',kind:'spell',source,payload:{classIds:['feature','class']}},
  {id:'condition',kind:'condition',source,payload:{conditionId:'cond'}},
  {id:'creature',kind:'creatureStatBlock',source:{rulesEra:'2014'},payload:{actions:[{conditionIds:['cond']} ]}}
 ];
 const pack={id:'pack',items},body={schemaVersion:'dnd-upstream-functional-conversion.v1',runtimeEligible:false,commits:{},files:[{packId:'pack',items:items.length}],counts:{exportedItems:items.length},ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:pack.id,fingerprint:digest(i)}]}))};
 return {manifest:{...body,fingerprint:digest(body)},packs:[pack]};
}
test('inventories explicit typed references without inferring mechanical closure',()=>{
 const {manifest,packs}=fixture(),r=buildTypedDependencyReport(manifest,packs);
 expect(r.summary).toMatchObject({items:5,edges:7,byStatus:{resolvedIdentity:5,missingTarget:1,wrongKind:1},crossEra:1,unresolved:2});
 expect(r.edges.find((e:any)=>e.relation==='actionCondition')).toMatchObject({targetId:'cond',resolvedItemId:'condition',crossEra:true});
 expect(r).toMatchObject({semanticClosure:'notEstablished',complete:false,runtimeEligible:false});
 expect(buildTypedDependencyReport(manifest,packs)).toEqual(r);
 expect(()=>buildTypedDependencyReport(manifest,[])).toThrow('functionalTypedDependencyCoverageMismatch');
 const changed=JSON.parse(JSON.stringify(packs));changed[0].items[0].payload.featureIds=[];
 expect(()=>buildTypedDependencyReport(manifest,changed)).toThrow('functionalTypedDependencyItemMismatch');
});

test('validates direct class progression and ownership without resolving era compatibility',()=>{
 const {packs}=fixture(),items=packs[0].items;
 const c=items[0],f=items[1];
 c.payload.progression=[{level:1,featureIds:['feature']}];
 Object.assign(f.payload,{levelGained:1});
 f.source={rulesEra:'2014'};
 const rebuild=()=>{
  const {manifest:old}=fixture(),{fingerprint,...body}=old;
  const next={...body,ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:'pack',fingerprint:digest(i)}]}))};
  return buildTypedDependencyReport({...next,fingerprint:digest(next)},packs);
 };
 const good=rebuild();
 expect(good.summary.classLinkContract).toMatchObject({owners:1,ownerStructuresVerified:1,checkedEdges:3,verifiedEdges:3,pendingEdges:0,unassessedEdges:4});
 expect(good.edges.find((e:any)=>e.relation==='progressionFeature')).toMatchObject({crossEra:true,classLinkContract:{status:'structureVerified',eraCompatibility:'reviewRequired',runtimeEligible:false}});
 expect(good.semanticClosure).toBe('notEstablished');
 c.payload.progression=[{level:2,featureIds:['feature']}];
 const wrongLevel=rebuild();
 expect(wrongLevel.summary.classLinkContract).toMatchObject({pendingEdges:2,byIssue:{featureLevelMismatch:2}});
 c.payload.progression=[{level:1,featureIds:[]}];
 expect(rebuild().summary.classLinkContract).toMatchObject({ownerStructuresPending:1,byIssue:{grantProgressionSetMismatch:1}});
 c.payload.progression=[{level:1,featureIds:['feature']}];
 Object.assign(f.payload,{classId:'missing-owner'});
 expect(rebuild().summary.classLinkContract).toMatchObject({pendingEdges:3,byIssue:{directFeatureOwnerMismatch:2,endpointPending:1}});
});

test('binds remaining typed spell, parent and variant links to independent endpoint evidence',()=>{
 const {validateRemainingLinks}=require('../../scripts/5etools/functional-remaining-link-contract');
 const source={rulesEra:'2024'},rawClass={name:'Fixture Class',source:'FIX'},base={name:'Fixture Base',source:'FIX'},race={name:'Fixture Race',source:'FIX'};
 const provenance=(key:string,index:number)=>({origin:'homebrew',commit:'commit',blob:'blob',path:'fixture.json',index,entityKey:key,sourceCode:'FIX'});
 const witness=(id:string,kind:string,raw:any,p:any)=>({origin:'homebrew',commit:p.commit,blob:p.blob,path:p.path,index:p.index,key:p.entityKey,kind,sourceId:JSON.stringify(['homebrew','FIX']),inputFingerprint:digest(raw),endpointId:id,activation:'review-required',runtimeEligible:false});
 const cl={id:'cl',kind:'class',name:rawClass.name,source,provenance:provenance('class',0),payload:{mechanics:{upstreamClassRecord:rawClass}}};
 const sp={id:'sp',kind:'spell',source,provenance:provenance('spell',1),payload:{mechanics:{upstreamSpell:{selectedClassAccess:[{...rawClass,details:true}]}}},metadata:{homebrewSpellAccess:{activation:'review-required',runtimeEligible:false,direct:[{status:'resolvedIdentity',targetId:'cl',raw:rawClass}]}}};
 const parent={id:'parent',kind:'species',source,provenance:provenance('race',2),payload:{mechanics:{upstreamOrigin:race}}};
 const child={id:'child',kind:'species',source,payload:{mechanics:{subraceRecord:{raceName:race.name,raceSource:race.source},baseRecord:race,parent:{key:'race'}}},metadata:{homebrewOriginParent:witness('parent','race',race,parent.provenance)}};
 const mundane={id:'base',kind:'equipment',source,provenance:provenance('baseitem',3),payload:{mechanics:{upstreamItem:base}}};
 const expanded={name:'Fixture Variant',source:'FIX'};
 const variant={id:'variant',kind:'magicItem',source,payload:{mechanics:{upstreamItem:expanded}},metadata:{homebrewVariantReview:{activation:'review-required',runtimeEligible:false,base:{...witness('base','baseitem',base,mundane.provenance),raw:base},expandedFingerprint:digest(expanded)},variantBase:{...base,path:mundane.provenance.path,index:3,blob:'blob'}}};
 const items=new Map<string,any>([cl,sp,parent,child,mundane,variant].map(i=>[i.id,i]));
 const makeEdges=()=>[['sp','cl','spellClass','/classIds/0'],['child','parent','originParent','/metadata/homebrewOriginParent/endpointId'],['variant','base','variantBase','/metadata/homebrewVariantReview/base/endpointId']].map(([fromId,resolvedItemId,relation,path])=>({fromId,resolvedItemId,targetId:resolvedItemId,relation,path,status:'resolvedIdentity'}));
 const good=makeEdges(),r=validateRemainingLinks(items,good);
 expect(r.summary).toMatchObject({checkedEdges:3,verifiedEdges:3,pendingEdges:0,classContractEdges:0});
 expect(r.runtimeEligible).toBe(false);
 sp.metadata.homebrewSpellAccess.direct[0].targetId='wrong';
 child.metadata.homebrewOriginParent.blob='wrong';
 variant.metadata.homebrewVariantReview.base.inputFingerprint='wrong';
 const bad=validateRemainingLinks(items,makeEdges());
 expect(bad.summary).toMatchObject({pendingEdges:3,byIssue:{spellClassAccessWitnessPending:1,originParentWitnessPending:1,variantBaseWitnessPending:1}});
});
test('keeps unsupported grants, prerequisites and condition application blocked',()=>{
 const {manifest,packs}=fixture(),r=buildTypedDependencyReport(manifest,packs);
 expect(r.summary.remainingLinkContract).toMatchObject({checkedEdges:4,pendingEdges:4,classContractEdges:3});
 expect(r.edges.find((e:any)=>e.relation==='actionCondition').remainingLinkContract).toMatchObject({status:'structurePending',issues:['conditionApplicationContractPending'],eraCompatibility:'reviewRequired',runtimeEligible:false});
 expect(r.summary.remainingLinkContract.byIssue.endpointPending).toBe(2);
});

test('binds Main variant base relationships to the exact physical ledger endpoint',()=>{
 const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
 const raw={name:'Fixture Base',source:'PHB'},source={rulesEra:'2014'},p={origin:'5etools',commit:'main',path:'data/items-base.json',index:0,blob:'base-blob',sourceCode:'PHB',entityKey:'base-key',lineage:[]};
 const b={id:'base',kind:'equipment',source,provenance:p,payload:{mechanics:{upstreamItem:raw}}};
 const v={id:'variant',kind:'magicItem',source,provenance:{...p,path:'data/magicvariants.json',blob:'variant-blob',sourceCode:'DMG',entityKey:'template-key'},payload:{mechanics:{baseItem:raw}},metadata:{variantTemplateKey:'template-key',variantBase:{...raw,path:p.path,index:p.index,blob:p.blob,lineage:[]}}};
 const rebuild=(items:any[],baseOutputs:any[],baseStatus='convertedReview')=>{
  const pack={id:'pack',items},output=(i:any)=>({id:i.id,packId:pack.id,fingerprint:digest(i)});
  const body={schemaVersion:'dnd-upstream-functional-conversion.v1',runtimeEligible:false,commits:{main:'main'},files:[{packId:pack.id,items:items.length}],counts:{exportedItems:items.length},ledger:[
   {coordinate:JSON.stringify(['main','data/magicvariants.json','magicvariant',0]),inputFingerprint:'template-input',sourceId:JSON.stringify(['main','DMG']),status:'partialReview',outputs:[output(v)]},
   {coordinate:JSON.stringify(['main','data/items-base.json','baseitem',0]),inputFingerprint:'base-input',sourceId:JSON.stringify(['main','PHB']),status:baseStatus,outputs:baseOutputs.map(output)},
   ...items.filter(i=>i.id!=='variant'&&!baseOutputs.includes(i)).map(i=>({coordinate:JSON.stringify(['main','data/items-base.json','baseitem',1]),status:'convertedReview',outputs:[output(i)]}))
  ]};
  return buildTypedDependencyReport({...body,fingerprint:digest(body)},[pack]).mainVariantLinkContract;
 };
 const good=rebuild([b,v],[b]);
 expect(good.summary).toMatchObject({variants:1,verified:1,pending:0});
 expect(good.records[0]).toMatchObject({endpointId:'base',status:'baseEndpointVerified',semanticClosure:'notEstablished',runtimeEligible:false});
 expect(rebuild([b,v],[],'homebrewPending').summary.byStatus).toEqual({baseEndpointMissing:1});
 const wrong={...b,provenance:{...p,blob:'wrong'}};
 expect(rebuild([wrong,v],[wrong]).summary.byStatus).toEqual({baseEndpointWitnessPending:1});
 const cross={...b,source:{rulesEra:'2024'}};
 expect(rebuild([cross,v],[cross]).summary).toMatchObject({pending:1,crossEra:1,byStatus:{baseCrossEraPending:1}});
});

test('consumes direct progression with reciprocal grant and owner evidence and spell list membership only',()=>{
 const {createDirectLinkContextSession}=require('../../scripts/5etools/functional-direct-link-context');
 const {edgeId}=require('../../scripts/5etools/functional-edition-review');
 const {packs}=fixture(),items=packs[0].items;
 const c=items[0],f=items[1],s=items[2],raw={name:'Fixture Class',source:'FIX'};
 c.name=raw.name;c.provenance={sourceCode:'FIX'};
 c.payload.progression=[{level:2,featureIds:['feature']}];
 c.payload.mechanics={upstreamClassRecord:raw,featureGrantReferences:[{featureId:'feature',level:2,uid:'Feature|Fixture Class|FIX|2|FIX',raw:'Feature|Fixture Class|FIX|2|FIX'}]};
 f.payload.levelGained=2;
 s.payload.classIds=['class'];s.payload.level=3;
 s.payload.mechanics={upstreamSpell:{selectedClassAccess:[{...raw,details:true}],access:{class:{FIX:{'Fixture Class':true}}}}};
 const rebuild=()=>{
  const {manifest:old}=fixture(),{fingerprint,...body}=old;
  const next={...body,ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:'pack',fingerprint:digest(i)}]}))};
  return buildTypedDependencyReport({...next,fingerprint:digest(next)},packs);
 };
 const makeRequest=(r:any)=>{
  const links=r.edges.filter((e:any)=>['progressionFeature','spellClass'].includes(e.relation)).map((e:any)=>({edgeId:edgeId(e),edgeFingerprint:digest(e),instanceId:'instance'}));
  return {schemaVersion:'dnd-upstream-direct-link-context-request.v1',reportFingerprint:r.fingerprint,rulesEra:'2024',classInventoryComplete:true,classInstances:[{instanceId:'instance',classId:'class',rulesEra:'2024',level:2}],links};
 };
 const report=rebuild(),request=makeRequest(report),session=createDirectLinkContextSession(report);
 expect(session.evaluate(request)).toMatchObject({summary:{contextSatisfied:2,byReason:{directProgressionContextMatched:1,directListMembershipMatched:1}},grantAuthorized:false,spellAccessAuthorized:false,writeAuthorized:false});
 expect(session.evaluate({...request,classInstances:[{...request.classInstances[0],level:1}]}).summary.byReason).toMatchObject({levelNotReached:1,directListMembershipMatched:1});
 expect(session.evaluate({...request,classInventoryComplete:false}).summary.contextPending).toBe(2);
 expect(()=>session.evaluate({...request,links:[...request.links,...request.links]})).toThrow('functionalDirectContextLinkMismatch');
 c.payload.mechanics.featureGrantReferences[0].raw={classFeature:c.payload.mechanics.featureGrantReferences[0].uid,unrecognizedOption:true};
 const conditional=rebuild();
 expect(createDirectLinkContextSession(conditional).evaluate(makeRequest(conditional)).summary.byReason).toMatchObject({grantOptionsPending:1});
 f.source={rulesEra:'unknown'};
 const unknown=rebuild();
 expect(createDirectLinkContextSession(unknown).evaluate(makeRequest(unknown)).summary.byReason).toMatchObject({editionPolicyPending:1});
});

test('binds Main direct spell list declarations to qualified Main classes without inventing class IDs',()=>{
 const {bindMainSpellLinks}=require('../../scripts/5etools/functional-main-spell-links');
 const {identity}=require('../../scripts/5etools/resolver');
 const raw={name:'Fixture Class',source:'FIX'};
 const c={id:'class',kind:'class',name:raw.name,provenance:{origin:'5etools',sourceCode:'FIX',entityKey:identity('class',raw)},payload:{mechanics:{upstreamClassRecord:raw}}};
 const spell={id:'spell',kind:'spell',provenance:{origin:'5etools'},payload:{mechanics:{upstreamSpell:{selectedClassAccess:[{...raw,details:true},{name:'Missing',source:'FIX',details:true},{name:raw.name,source:'OTHER',details:true}],access:{class:{FIX:{'Fixture Class':true,Missing:true},OTHER:{'Fixture Class':true}}}}}}};
 const items=new Map<string,any>([[c.id,c],[spell.id,spell],['brew',{...c,id:'brew',provenance:{...c.provenance,origin:'homebrew'}}]]);
 const emit=jest.fn(),r=bindMainSpellLinks(items,emit);
 expect(r.summary).toMatchObject({spells:1,selectedDeclarations:3,linked:1,pending:2,byStatus:{linked:1,classEndpointMissing:2}});
 expect(emit).toHaveBeenCalledTimes(1);
 expect(emit).toHaveBeenCalledWith(spell,'spellClass','/mechanics/upstreamSpell/selectedClassAccess/0','class','class');
 items.set('duplicate',{...c,id:'duplicate'});
 expect(bindMainSpellLinks(items,jest.fn()).summary.byStatus).toMatchObject({classEndpointAmbiguous:1,classEndpointMissing:2});
});

test('preserves publication-defined Main class access without turning it into unconditional membership',()=>{
 const {parseClassAccessDetails}=require('../../scripts/5etools/functional-main-spell-links');
 const {createDirectLinkContextSession}=require('../../scripts/5etools/functional-direct-link-context');
 const {edgeId}=require('../../scripts/5etools/functional-edition-review');
 const {identity}=require('../../scripts/5etools/resolver');
 expect(parseClassAccessDetails({definedInSources:['SUP']})).toEqual({kind:'publicationDefined',unqualified:false,sources:['SUP']});
 expect(parseClassAccessDetails({definedInSources:[null,'SUP']})).toEqual({kind:'publicationDefined',unqualified:true,sources:['SUP']});
 for(const v of [{definedInSources:['SUP','SUP']},{definedInSources:[]},{definedInSources:[null]},{definedInSources:['SUP'],other:true}])expect(parseClassAccessDetails(v)).toEqual({kind:'unsupported'});
 const {packs}=fixture(),items=packs[0].items,c=items[0],s=items[2],raw={name:'Fixture Class',source:'FIX'};
 c.name=raw.name;c.provenance={origin:'5etools',sourceCode:'FIX',entityKey:identity('class',raw)};
 c.payload.mechanics={upstreamClassRecord:raw};
 s.provenance={origin:'5etools'};delete s.payload.classIds;s.payload.level=1;
 const build=(details:any)=>{
  s.payload.mechanics={upstreamSpell:{selectedClassAccess:[{...raw,details}],access:{class:{FIX:{'Fixture Class':details}}}}};
  const {manifest:old}=fixture(),{fingerprint,...body}=old;
  const next={...body,ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:'pack',fingerprint:digest(i)}]}))};
  return buildTypedDependencyReport({...next,fingerprint:digest(next)},packs);
 };
 const report=build({definedInSources:['SUP']});
 expect(report.summary.mainSpellLinks).toMatchObject({linked:1,conditionalLinked:1,pending:0});
 const e=report.edges.find((x:any)=>x.relation==='spellClass');
 expect(e.remainingLinkContract.status).toBe('structureVerified');
 const request={schemaVersion:'dnd-upstream-direct-link-context-request.v1',reportFingerprint:report.fingerprint,rulesEra:'2024',classInventoryComplete:true,classInstances:[{instanceId:'i',classId:'class',level:1,rulesEra:'2024'}],links:[{edgeId:edgeId(e),edgeFingerprint:digest(e),instanceId:'i'}]};
 const session=createDirectLinkContextSession(report);
 expect(session.evaluate(request).summary.byReason).toEqual({classListPublicationPolicyPending:1});
 expect(session.evaluate({...request,classInstances:[{...request.classInstances[0],classListSourcePolicyConfirmed:true,enabledClassListSources:['OTHER']}]}).summary.byReason).toEqual({classListPublicationNotEnabled:1});
 expect(session.evaluate({...request,classInstances:[{...request.classInstances[0],classListSourcePolicyConfirmed:true,enabledClassListSources:['SUP']}]})).toMatchObject({summary:{contextSatisfied:1,byReason:{publicationDefinedListMembershipMatched:1}},spellAccessAuthorized:false});
 expect(build({definedInSources:['SUP'],other:true}).summary.mainSpellLinks).toMatchObject({linked:0,pending:1});
});

test('distinguishes literal UID wrappers and subclass milestone markers from unsupported grant options',()=>{
 const {classifyGrantDeclaration,createDirectLinkContextSession}=require('../../scripts/5etools/functional-direct-link-context');
 const {edgeId}=require('../../scripts/5etools/functional-edition-review');
 const uid='Feature|Fixture Class|FIX|2|FIX';
 expect(classifyGrantDeclaration({uid,level:2,raw:{classFeature:uid}},'class',2)).toEqual({declaration:'literalObject'});
 expect(classifyGrantDeclaration({uid,level:2,raw:{classFeature:uid,gainSubclassFeature:true}},'class',2)).toEqual({declaration:'subclassMilestone',gainSubclassFeature:true});
 expect(classifyGrantDeclaration({uid,level:2,raw:{classFeature:uid,gainSubclassFeature:false}},'class',2)).toMatchObject({declaration:'conditional'});
 expect(classifyGrantDeclaration({uid,level:2,raw:{classFeature:uid,gainSubclassFeature:true,unknown:true}},'class',2)).toMatchObject({declaration:'conditional'});
 expect(classifyGrantDeclaration({uid,level:2,raw:{subclassFeature:uid,gainSubclassFeature:true}},'subclass',2)).toMatchObject({declaration:'conditional'});
 expect(classifyGrantDeclaration({uid,level:1,raw:{classFeature:uid,gainSubclassFeature:true}},'class',2)).toEqual({declaration:'mismatch'});
 const {packs}=fixture(),items=packs[0].items,c=items[0],f=items[1];
 c.payload.progression=[{level:2,featureIds:['feature']}];
 c.payload.mechanics={featureGrantReferences:[{uid,level:2,featureId:'feature',raw:{classFeature:uid,gainSubclassFeature:true}}]};
 f.payload.levelGained=2;
 const {manifest:old}=fixture(),{fingerprint,...body}=old;
 const next={...body,ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:'pack',fingerprint:digest(i)}]}))};
 const report=buildTypedDependencyReport({...next,fingerprint:digest(next)},packs);
 const e=report.edges.find((x:any)=>x.relation==='progressionFeature');
 const result=createDirectLinkContextSession(report).evaluate({schemaVersion:'dnd-upstream-direct-link-context-request.v1',reportFingerprint:report.fingerprint,rulesEra:'2024',classInventoryComplete:true,classInstances:[{instanceId:'instance',classId:'class',rulesEra:'2024',level:2}],links:[{edgeId:edgeId(e),edgeFingerprint:digest(e),instanceId:'instance'}]});
 expect(result).toMatchObject({summary:{contextSatisfied:1,byReason:{subclassMilestoneContextMatched:1}},grantAuthorized:false,results:[{gainSubclassFeature:true,subclassGrantAuthorized:false,grantAuthorized:false,runtimeEligible:false}]});
});

test('preserves a content-bearing subclass milestone and rejects unknown marker fields',()=>{
 const {classifyGrantDeclaration}=require('../../scripts/5etools/functional-direct-link-context');
 const uid='Fixture|Class|FIX|2|FIX';
 expect(classifyGrantDeclaration({uid,level:2,raw:{classFeature:uid,gainSubclassFeature:true,gainSubclassFeatureHasContent:true}},'class',2)).toMatchObject({declaration:'subclassMilestone',gainSubclassFeature:true,gainSubclassFeatureHasContent:true});
 expect(classifyGrantDeclaration({uid,level:2,raw:{classFeature:uid,gainSubclassFeature:true,gainSubclassFeatureHasContent:false}},'class',2)).toMatchObject({declaration:'conditional'});
});
test('keeps optional variant class lists separate and requires explicit variant policy',()=>{
 const {identity}=require('../../scripts/5etools/resolver');
 const {bindMainVariantSpellLinks}=require('../../scripts/5etools/functional-main-spell-links');
 const {createDirectLinkContextSession}=require('../../scripts/5etools/functional-direct-link-context');
 const {edgeId}=require('../../scripts/5etools/functional-edition-review');
 const {packs}=fixture(),items=packs[0].items,c=items[0],s=items[2],raw={name:'Fixture Class',source:'FIX'};
 c.provenance={origin:'5etools',sourceCode:'FIX',entityKey:identity('class',raw)};
 c.payload.mechanics={upstreamClassRecord:raw};s.provenance={origin:'5etools'};delete s.payload.classIds;s.payload.level=1;
 s.payload.mechanics={upstreamSpell:{access:{classVariant:{FIX:{'Fixture Class':{definedInSources:['SUP']}}}}}};
 const {manifest:old}=fixture(),{fingerprint,...body}=old;
 const next={...body,ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:'pack',fingerprint:digest(i)}]}))};
 const report=buildTypedDependencyReport({...next,fingerprint:digest(next)},packs);
 expect(report.summary.mainVariantSpellLinks).toMatchObject({declarations:1,linked:1,pending:0});
 expect(report.edges.filter((x:any)=>x.relation==='spellClass')).toHaveLength(0);
 const e=report.edges.find((x:any)=>x.relation==='spellClassVariant');
 expect(e.remainingLinkContract.status).toBe('structureVerified');
 const i={instanceId:'i',classId:'class',level:1,rulesEra:'2024'};
 const request={schemaVersion:'dnd-upstream-direct-link-context-request.v1',reportFingerprint:report.fingerprint,rulesEra:'2024',classInventoryComplete:true,classInstances:[i],links:[{edgeId:edgeId(e),edgeFingerprint:digest(e),instanceId:'i'}]};
 const session=createDirectLinkContextSession(report);
 expect(session.evaluate(request).summary.byReason).toEqual({classVariantListPolicyPending:1});
 expect(session.evaluate({...request,classInstances:[{...i,classVariantListEnabled:false}]}).summary.byReason).toEqual({classVariantListDisabled:1});
 expect(session.evaluate({...request,classInstances:[{...i,classVariantListEnabled:true}]}).summary.byReason).toEqual({classListPublicationPolicyPending:1});
 expect(session.evaluate({...request,classInstances:[{...i,classVariantListEnabled:true,classListSourcePolicyConfirmed:true,enabledClassListSources:['SUP']}]})).toMatchObject({summary:{contextSatisfied:1},spellAccessAuthorized:false});
 expect(bindMainVariantSpellLinks(new Map([[s.id,s]]),jest.fn()).summary.pending).toBe(1);
});

test('retains table-only display metadata without changing physical grant identity',()=>{
 const {classifyGrantDeclaration}=require('../../scripts/5etools/functional-direct-link-context');
 const uid='Fixture|Class|FIX|2|FIX',raw={classFeature:uid,tableDisplayName:'Fixture label'};
 expect(classifyGrantDeclaration({uid,level:2,raw},'class',2)).toEqual({declaration:'literalObject',tableDisplayNameFingerprint:digest(raw.tableDisplayName)});
 expect(classifyGrantDeclaration({uid,level:2,raw:{...raw,unknown:true}},'class',2)).toMatchObject({declaration:'conditional'});
 expect(classifyGrantDeclaration({uid,level:2,raw:{...raw,tableDisplayName:42}},'class',2)).toMatchObject({declaration:'conditional'});
 expect(classifyGrantDeclaration({uid,level:2,raw:{...raw,classFeature:'Other'}},'class',2)).toEqual({declaration:'mismatch'});
});
