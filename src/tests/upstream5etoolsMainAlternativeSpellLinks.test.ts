const {identity}=require('../../scripts/5etools/resolver');
const {buildMainAlternativeSpellLinks}=require('../../scripts/5etools/functional-main-alternative-spell-links');
const {buildEditionEndpointEvidence}=require('../../scripts/5etools/functional-edition-endpoint-evidence');
test('binds exact qualified alternative spell owners without authorizing additional spells',()=>{
 const raw={name:'Fixture Subclass',shortName:'Fixture',source:'SUP',className:'Fixture Class',classSource:'FIX',additionalSpells:[{expanded:{1:['Fixture Spell|FIX']}}]};
 const owner={id:'sub',kind:'subclass',source:{rulesEra:'2024'},provenance:{origin:'5etools',sourceCode:'SUP',entityKey:identity('subclass',raw)},payload:{mechanics:{upstreamClassRecord:raw}}};
 const spell={id:'spell',kind:'spell',source:{rulesEra:'2024'},provenance:{origin:'5etools'},payload:{mechanics:{upstreamSpell:{access:{class:{FIX:{'Fixture Class':true}},subclass:{FIX:{'Fixture Class':{SUP:{Fixture:{name:raw.name}},OTHER:{Fixture:{name:raw.name}}}}},reward:{FIX:{Reward:true}}}}}}};
 const items=new Map<string,any>([['sub',owner],['spell',spell],['brew',{...owner,id:'brew',provenance:{...owner.provenance,origin:'homebrew'}}]]);
 const r=buildMainAlternativeSpellLinks(items);
 expect(r.summary).toMatchObject({spells:1,spellsWithAlternativeAccess:1,declarations:3,ownerBound:1,ownerPending:2,semanticPending:3,byStatus:{qualifiedOwnerBound:1,ownerMissing:1,unsupportedAccessCategoryPending:1}});
 expect(r.records.find((x:any)=>x.ownerId)).toMatchObject({ownerId:'sub',semanticClosure:'notEstablished',runtimeEligible:false});
 raw.additionalSpells=[];
 expect(buildMainAlternativeSpellLinks(items).summary.byStatus).toMatchObject({forwardDeclarationPending:1});
});
test('counts unique unknown edition endpoints separately from relationship occurrences',()=>{
 const i={id:'unknown',kind:'feature',source:{id:'fixture',rulesEra:'unknown'},provenance:{origin:'5etools'},metadata:{sourceEditionEvidence:{status:'conflict'}}};
 const known={id:'known',kind:'class',source:{rulesEra:'2024'}};
 const r=buildEditionEndpointEvidence(new Map<string,any>([['unknown',i],['known',known]]),[{fromId:'unknown',resolvedItemId:'known'},{fromId:'known',resolvedItemId:'unknown'}],{records:[{recipientId:'known',ownerId:'known',featureId:'unknown',declaringOwnerId:'known'}]});
 expect(r.summary).toMatchObject({endpoints:1,occurrences:3,byReason:{conflictingEditionEvidence:1},byOrigin:{main:1}});
 expect(r.records[0]).toMatchObject({itemId:'unknown',runtimeEligible:false,byRole:{typedFrom:1,typedTarget:1,grantFeature:1}});
});
export {};
