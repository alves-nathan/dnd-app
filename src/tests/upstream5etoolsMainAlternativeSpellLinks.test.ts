const {identity}=require('../../scripts/5etools/resolver');
const {buildMainAlternativeSpellLinks}=require('../../scripts/5etools/functional-main-alternative-spell-links');
const {buildEditionEndpointEvidence}=require('../../scripts/5etools/functional-edition-endpoint-evidence');
test('binds exact qualified alternative spell owners without authorizing additional spells',()=>{
 const raw={name:'Fixture Subclass',shortName:'Fixture',source:'SUP',className:'Fixture Class',classSource:'FIX',additionalSpells:[{expanded:{1:['Fixture Spell|FIX']}}]};
 const owner={id:'sub',kind:'subclass',source:{rulesEra:'2024'},provenance:{origin:'5etools',sourceCode:'SUP',entityKey:identity('subclass',raw)},payload:{mechanics:{upstreamClassRecord:raw}}};
 const spell={id:'spell',kind:'spell',source:{rulesEra:'2024'},provenance:{origin:'5etools'},payload:{mechanics:{upstreamSpell:{access:{class:{FIX:{'Fixture Class':true}},subclass:{FIX:{'Fixture Class':{SUP:{Fixture:{name:raw.name}},OTHER:{Fixture:{name:raw.name}}}}},reward:{FIX:{Reward:true}}}}}}};
 const items=new Map<string,any>([['sub',owner],['spell',spell],['brew',{...owner,id:'brew',provenance:{...owner.provenance,origin:'homebrew'}}]]);
 const r=buildMainAlternativeSpellLinks(items);
 expect(r.summary).toMatchObject({spells:1,spellsWithAlternativeAccess:1,declarations:3,ownerBound:1,ownerPending:2,semanticPending:3,byStatus:{qualifiedOwnerBound:1,ownerMissing:1,referenceOwnerPending:1}});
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

test('cross-checks forward explicit, choice and default UID evidence without migration guesses',()=>{
 const {buildAlternativeSpellForward}=require('../../scripts/5etools/functional-alternative-spell-forward');
 const raw:any={name:'Fixture Subclass',shortName:'Fixture',source:'SUP',className:'Fixture Class',classSource:'FIX',additionalSpells:[{expanded:{1:['Fixture Spell|PHB']}}]};
 const spellRaw={name:'Fixture Spell',source:'PHB'};
 const owner={id:'sub',kind:'subclass',source:{rulesEra:'2014'},provenance:{origin:'5etools',sourceCode:'SUP',entityKey:identity('subclass',raw)},payload:{mechanics:{upstreamClassRecord:raw}}};
 const spell={id:'spell',kind:'spell',source:{rulesEra:'2014'},provenance:{origin:'5etools',sourceCode:'PHB',entityKey:identity('spell',spellRaw)},payload:{mechanics:{upstreamSpellRecord:spellRaw,upstreamSpell:{access:{subclass:{FIX:{'Fixture Class':{SUP:{Fixture:{name:raw.name}}}}}}}}}};
 const items=new Map<string,any>([['sub',owner],['spell',spell]]);
 const build=()=>buildAlternativeSpellForward(items,buildMainAlternativeSpellLinks(items));
 expect(build().summary).toMatchObject({declarations:1,ownerBound:1,explicitUidWitness:1,semanticPending:1,byAdditionType:{expanded:1}});
 expect(build().records[0]).toMatchObject({status:'explicitUidWitness',witnesses:[{context:{additionType:'expanded',levelKey:'1'},status:'resolvedIdentity'}],grantAuthorized:false});
 raw.additionalSpells=[{known:{1:[{choose:{from:['Fixture Spell|PHB'],count:1}}]}}];
 expect(build().summary.choiceUidWitness).toBe(1);
 expect(build().records[0].witnesses[0].choiceBinding).toMatchObject({ownerId:'sub',count:1,candidateSpellIds:['spell']});
 raw.additionalSpells=[{known:{1:[{choose:{from:['Fixture Spell|PHB','Fixture Spell|PHB'],count:1}}]}}];
 expect(build().records[0].witnesses.every((w:any)=>!w.choiceBinding)).toBe(true);
 raw.additionalSpells=[{known:{1:[{choose:{from:['Fixture Spell|PHB']}}]}}];
 expect(build().records[0].witnesses[0].choiceBinding).toBeUndefined();
 raw.additionalSpells=[{known:{1:['Fixture Spell']}}];
 expect(build().summary.defaultUidCandidate).toBe(1);
 raw.additionalSpells=[{known:{1:[{all:'level=1'}]}}];
 expect(build().summary.selectorOrMigrationPending).toBe(1);
 raw.additionalSpells=[{known:{1:['Fixture Spell|OTHER']}}];
 expect(build().summary.selectorOrMigrationPending).toBe(1);
 raw.additionalSpells=[{known:{1:['Fixture Spell|PHB#c']}}];
 expect(build().summary.selectorOrMigrationPending).toBe(1);
});

test('attributes missing alternative owners to exact selected physical roots and corroborates only static defaults',()=>{
 const {digest}=require('../../scripts/5etools/integrated-review');
 const {buildAlternativeSpellReadback}=require('../../scripts/5etools/functional-alternative-spell-readback');
 const raw={name:'Fixture Feat',source:'FIX'},root={origin:'main',path:'fixture.json',kind:'feat',index:0,blob:'blob',key:identity('feat',raw)};
 const coordinate=JSON.stringify(['main','fixture.json','feat',0]),sourceId=JSON.stringify(['main','FIX']),inputFingerprint=digest(raw);
 const plan={rows:[{...root,disposition:'included',sourceId,valueFingerprint:inputFingerprint}]},manifest={ledger:[{coordinate,sourceId,inputFingerprint,status:'consultationReview',outputs:[],referenceOutput:{id:'reference',usage:'consultation'}}]};
 const context={additionType:'known',levelKey:'1'},w={path:'/fixture',rawFingerprint:digest('Fixture Spell'),context,status:'defaultIdentityCandidate'};
 const typed={mainAlternativeSpellLinks:{summary:{ownerPending:2},records:[{spellId:'spell',kind:'feat',path:['feat','FIX','Fixture Feat'],status:'ownerMissing'},{spellId:'spell',kind:'feat',path:['feat','OTHER','Fixture Feat'],status:'ownerMissing'}]},alternativeSpellForward:{summary:{defaultUidCandidate:1},records:[{spellId:'spell',ownerId:'owner',status:'defaultUidCandidate',witnesses:[w]}]}};
 const edge={family:'structuredSpell',relation:'additionalSpell',fromId:'owner',path:w.path,raw:'Fixture Spell',context,status:'defaultIdentityCandidate',defaulted:true,basis:'upstreamStaticDefaultNoRedirect',targetId:'spell'};
 const roots={records:[root]},references=[{...root,id:'reference',usage:'consultation'}];
 const r=buildAlternativeSpellReadback(plan,manifest,typed,roots,references,[edge]);
 expect(r.summary).toMatchObject({ownerPending:2,defaultCandidates:1,defaultCorroborated:1,byOwnerStatus:{verifiedConsultationEndpoint:1,noSelectedPhysicalIdentity:1}});
 expect(r.defaults[0]).toMatchObject({effectiveRedirect:'notEstablished',runtimeEligible:false});
 expect(buildAlternativeSpellReadback(plan,manifest,typed,roots,references,[{...edge,targetId:'other'}]).summary.defaultPending).toBe(1);
 expect(buildAlternativeSpellReadback(plan,manifest,typed,{records:[root,root]},references,[edge]).summary.byOwnerStatus).toMatchObject({ambiguousPhysicalIdentity:1});
 expect(()=>buildAlternativeSpellReadback(plan,{ledger:[{...manifest.ledger[0],inputFingerprint:'bad'}]},typed,roots,references,[edge])).toThrow('functionalAlternativeOwnerLedgerMismatch');
});

test('uses physical optionalfeature identity instead of mechanical sourceType',()=>{
 const raw={name:'Fixture Invocation',source:'FIX',featureType:['EI'],additionalSpells:[{known:{1:['Fixture Spell|PHB']}}]};
 const feature={id:'inv',kind:'feature',source:{rulesEra:'2014'},provenance:{origin:'5etools',sourceCode:'FIX',entityKey:identity('optionalfeature',raw)},payload:{sourceType:'eldritchInvocation',mechanics:{upstreamFeature:raw}}};
 const spell={id:'spell',kind:'spell',provenance:{origin:'5etools'},payload:{mechanics:{upstreamSpell:{access:{optionalfeature:{FIX:{'Fixture Invocation':{featureType:['EI']}}}}}}}};
 const items=new Map<string,any>([['inv',feature],['spell',spell]]);
 expect(buildMainAlternativeSpellLinks(items).summary).toMatchObject({ownerBound:1,ownerPending:0,semanticPending:1});
 const wrong={...feature,provenance:{...feature.provenance,entityKey:identity('feat',raw)}};
 items.set('inv',wrong);
 expect(buildMainAlternativeSpellLinks(items).summary.byStatus).toEqual({ownerMissing:1});
 items.set('inv',feature);
 raw.featureType=['OTHER'];
 expect(buildMainAlternativeSpellLinks(items).summary.byStatus).toEqual({ownerDescriptorPending:1});
});

test('binds derived species only with exact base descriptor and retained child provenance',()=>{
 const {digest}=require('../../scripts/5etools/integrated-review');
 const base={name:'Fixture (Base)',source:'FIX',additionalSpells:[{innate:{1:['Fixture Spell|PHB']}}]};
 const child={name:'Child',source:'SUP',raceName:base.name,raceSource:base.source};
 const baseKey=identity('race',base),childKey=identity('subrace',child);
 const parent={name:base.name,source:base.source,key:baseKey,path:'races.json',index:0,blob:'blob'};
 const b={id:'base',kind:'species',source:{rulesEra:'2014'},provenance:{origin:'5etools',sourceCode:'FIX',entityKey:baseKey,path:parent.path,index:0,blob:parent.blob,commit:'commit'},payload:{mechanics:{upstreamOrigin:base}}};
 const c={id:'child',kind:'species',source:{rulesEra:'2014'},provenance:{origin:'5etools',sourceCode:'SUP',entityKey:childKey,commit:'commit',lineage:[JSON.stringify(['main',baseKey])]},payload:{mechanics:{upstreamOrigin:{...base,name:'Fixture (Base) (Child)',source:'SUP'},baseRecord:base,subraceRecord:child,parent}}};
 const details={baseName:base.name,baseSource:base.source};
 const spell={id:'spell',kind:'spell',provenance:{origin:'5etools'},payload:{mechanics:{upstreamSpell:{access:{race:{SUP:{'Fixture (Base; Child)':details}}}}}}};
 const items=new Map<string,any>([['base',b],['child',c],['spell',spell]]);
 expect(buildMainAlternativeSpellLinks(items).records[0]).toMatchObject({ownerId:'child',status:'qualifiedOwnerBound',witnessFingerprint:digest(details)});
 details.baseSource='OTHER';
 expect(buildMainAlternativeSpellLinks(items).summary.byStatus).toEqual({derivedRaceOwnerPending:1});
 details.baseSource='FIX';
 c.provenance.lineage=[];
 expect(buildMainAlternativeSpellLinks(items).summary.ownerPending).toBe(1);
});
test('retains reward access as an exact mechanical reference without a canonical owner grant',()=>{
 const {digest}=require('../../scripts/5etools/integrated-review');
 const {buildAlternativeSpellReadback}=require('../../scripts/5etools/functional-alternative-spell-readback');
 const raw={name:'Fixture Reward',source:'FIX'},root={origin:'main',path:'rewards.json',kind:'reward',index:0,blob:'blob',key:identity('reward',raw)};
 const coordinate=JSON.stringify(['main','rewards.json','reward',0]),sourceId=JSON.stringify(['main','FIX']),inputFingerprint=digest(raw);
 const spell={id:'spell',kind:'spell',provenance:{origin:'5etools'},payload:{mechanics:{upstreamSpell:{access:{reward:{FIX:{'Fixture Reward':true}}}}}}};
 const reverse=buildMainAlternativeSpellLinks(new Map([['spell',spell]]));
 expect(reverse.summary).toMatchObject({ownerPending:1,ownerBound:0,byStatus:{referenceOwnerPending:1}});
 const plan={rows:[{...root,disposition:'included',sourceId,valueFingerprint:inputFingerprint}]};
 const manifest={ledger:[{coordinate,sourceId,inputFingerprint,status:'mechanicalReferencePending',outputs:[],referenceOutput:{id:'ref',usage:'mechanicalReferencePending'}}]};
 const typed={mainAlternativeSpellLinks:reverse,alternativeSpellForward:{summary:{defaultUidCandidate:0},records:[]}};
 expect(buildAlternativeSpellReadback(plan,manifest,typed,{records:[root]},[{...root,id:'ref',usage:'mechanicalReferencePending'}],[]).records[0]).toMatchObject({status:'verifiedMechanicalReferenceEndpoint',evidence:{referenceId:'ref',outputIds:[]},runtimeEligible:false});
});
