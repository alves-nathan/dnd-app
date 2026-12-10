import {stageImportV3} from '../compendium/importV3Staging';
const {collectFunctionalHomebrew}=require('../../scripts/5etools/functional-homebrew-converter');
const {assembleReviewConversion}=require('../../scripts/5etools/functional-convert');
const {sourceId}=require('../../scripts/5etools/homebrew-policy');
const {digest}=require('../../scripts/5etools/integrated-review');
const mainCommit='a'.repeat(40),brewCommit='b'.repeat(40),blob='c'.repeat(40),path='feat/fixture.json';
function fixture(){
 const code='FIX',id=sourceId(code),source={json:code,full:'Fixture'};
 const mainData:Record<string,any>={'data/items-base.json':{itemType:[{abbreviation:'G',source:'PHB',name:'Adventuring Gear'}]}};
 const feats=[{name:'Fixture One',source:code,entries:['Fixture.']},{name:'Fixture Two',source:code,entries:['Fixture.']},{name:'Complex',source:code,prerequisite:[{level:4}],entries:['Fixture.']},{name:'Unapproved',source:'NO',entries:['Fixture.']}];
 const brewData:Record<string,any>={'_generated/index-sources.json':{FIX:path,NO:path},[path]:{_meta:{sources:[source,{json:'NO',full:'Other'}],edition:'classic'},feat:feats}};
 const snapshot=(commit:string,data:Record<string,any>)=>({commit,files:new Map(Object.keys(data).map(p=>[p,blob])),readJson:(p:string)=>data[p]});
 const main=snapshot(mainCommit,mainData),brew=snapshot(brewCommit,brewData);
 const binding={sourceId:id,sourceFingerprint:'fixture',decisionFingerprint:'fixture',path,blob,declarationIndex:0,classification:'homebrew',rulesEra:'2014',distribution:'blocked',activation:'review-required'};
 const rows=feats.map((e,index)=>({origin:'homebrew',path,blob,kind:'feat',index,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['homebrew',e.source]),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(e),...(e.source===code?{homebrewReview:binding}:{})}));
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits:{main:mainCommit,homebrew:brewCommit,application:'d'.repeat(40)},bindings:{corpus:'fixture',scope:'fixture'},rows};
 return {main,brew,brewData,body,plan:{...body,fingerprint:digest(body)}};
}
test('converts every eligible feature row and retains partial and unapproved rows',()=>{
 const f=fixture(),before=JSON.stringify(f.brewData),r=collectFunctionalHomebrew(f.main,f.brew,f.plan,[],stageImportV3);
 expect(r.result.counts).toMatchObject({attempted:3,emitted:3,blocked:1});
 expect(r.result.packs).toHaveLength(1);
 expect(r.result.packs[0].items.map((i:any)=>i.name).sort()).toEqual(['Complex','Fixture One','Fixture Two']);
 const result=assembleReviewConversion(f.plan,[r],stageImportV3);
 expect(result.manifest.counts).toMatchObject({selected:4,convertedReview:2,partialReview:1,homebrewPending:1,exportedItems:3,validationBlocked:0});
 expect(result.manifest.ledger.filter((r:any)=>r.status==='homebrewPending').map((r:any)=>r.diagnostics[0])).toEqual(['homebrewReviewRequired']);
 const complex=result.packs[0].items.find((i:any)=>i.name==='Complex');
 expect(complex.payload.prerequisite).toEqual({level:4});
 expect(complex.metadata.homebrewFeatureReview).toMatchObject({activation:'review-required',runtimeEligible:false,prerequisite:{op:'any',children:[{op:'all',children:[{op:'characterLevel',minimum:4}]}]}});
 expect(result.manifest.ledger.find((r:any)=>r.status==='partialReview').diagnostics).toEqual(['homebrewFeaturePrerequisiteReviewPending']);
 expect(result.packs[0].items.every((i:any)=>i.provenance.origin==='homebrew'&&i.metadata.homebrewReview.distribution==='blocked')).toBe(true);
 expect(result.manifest.runtimeEligible).toBe(false);
 expect(JSON.stringify(f.brewData)).toBe(before);
 expect(collectFunctionalHomebrew(f.main,f.brew,f.plan,[],stageImportV3)).toEqual(r);
 const changed=JSON.parse(JSON.stringify(r));changed.result.packs[0].items[0].metadata.homebrewReview.sourceFingerprint='forged';
 expect(()=>assembleReviewConversion(f.plan,[changed],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
});
test('does not bypass file metadata dependencies or allow a forged raw row',()=>{
 const f=fixture();
 f.brewData[path]._meta.dependencies={feat:['Other']};
 const r=collectFunctionalHomebrew(f.main,f.brew,f.plan,[],stageImportV3);
 expect(r.result.packs).toEqual([]);
 expect(r.result.diagnostics.filter((d:any)=>d.code==='homebrewFileDependencyPending')).toHaveLength(3);
 delete f.brewData[path]._meta.dependencies;
 f.brewData[path].feat[0].entries=['Changed'];
 const altered=collectFunctionalHomebrew(f.main,f.brew,f.plan,[],stageImportV3);
 expect(altered.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewInputMismatch'})]));
});

test('retains feature alternatives, grants, unresolved endpoints and optional feature ownership without fabricating links',()=>{
 const f=fixture(),baseRow=f.body.rows[0],e={name:'Fixture Invocation',source:'FIX',featureType:['EI'],entries:['Fixture {@spell Unresolved|PHB}.'],
  prerequisite:[{level:5},{ability:[{cha:13}]}],additionalSpells:[{known:{_:['Unresolved|PHB']}}],skillProficiencies:[{arcana:true}]};
 f.brewData[path].optionalfeature=[e];
 const row={...baseRow,kind:'optionalfeature',index:0,valueFingerprint:digest(e)};
 const body={...f.body,rows:[...f.body.rows,row]},plan={...body,fingerprint:digest(body)};
 const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[r],stageImportV3);
 const i=result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.kind==='feature');
 expect(i.payload.sourceType).toBe('eldritchInvocation');
 expect(i.payload.mechanics.upstreamFeature).toEqual(e);
 expect(i.payload).not.toHaveProperty('prerequisite');
 expect(i.payload).not.toHaveProperty('featureIds');
 expect(i.metadata.homebrewFeatureReview).toMatchObject({runtimeEligible:false,grantFields:['additionalSpells','skillProficiencies'],prerequisite:{op:'any',children:[{op:'all',children:[{op:'characterLevel',minimum:5}]},{op:'all',children:[{op:'any',children:[{op:'all',children:[{op:'abilityMinimum',ability:'CHA',minimum:13}]}]}]}]}});
 expect(i.metadata.homebrewFeatureReview.links).toEqual(expect.arrayContaining([expect.objectContaining({status:'missingUpstreamIdentity',activation:'review-required'})]));
 expect(i.metadata.homebrewFeatureReview.links.every((e:any)=>!e.targetId)).toBe(true);
 const ledger=result.manifest.ledger.find((r:any)=>JSON.parse(r.coordinate)[2]==='optionalfeature');
 expect(ledger.status).toBe('partialReview');
 expect(ledger.diagnostics).toEqual(['homebrewFeatureGrantReviewPending','homebrewFeaturePrerequisiteReviewPending','homebrewFeatureReferencePending','homebrewOptionalFeatureOwnerPending']);
 expect(result.manifest.validation.status).toBe('stagingValid');
});

test('projects concrete equipment, weapon, armor and magic items without inventing a price, applying a grant or changing physical identity',()=>{
 const f=fixture(),baseRow=f.body.rows[0],defs=[{abbreviation:'G',source:'PHB',name:'Gear'},{abbreviation:'M',source:'PHB',name:'Melee Weapon'},{abbreviation:'MA',source:'PHB',name:'Medium Armor'}];
 const prop={abbreviation:'F',source:'PHB',name:'Finesse'};
 f.main.readJson('data/items-base.json').itemType=defs;
 f.main.readJson('data/items-base.json').itemProperty=[prop];
 const raw=[
  {name:'Gear',source:'FIX',rarity:'none',type:'G|PHB',value:150},
  {name:'Blade',source:'FIX',rarity:'none',type:'M',weaponCategory:'martial',dmg1:'1d8',dmgType:'S',property:['F']},
  {name:'Mail',source:'FIX',rarity:'none',type:'MA|PHB',ac:14},
  {name:'Charm',source:'FIX',rarity:'rare',wondrous:true,reqAttune:true,charges:3,recharge:'dawn',attachedSpells:['Missing|PHB']},
  {name:'Unknown Gear',source:'FIX',rarity:'unknown',type:'G|PHB'},
  {name:'Custom Currency',source:'FIX',rarity:'none',type:'G|PHB',currencyConversion:'FIX',value:123},
  {name:'Conflicting',source:'FIX',rarity:'none',wondrous:true,type:'G|PHB'},
  {name:'Undefined Type',source:'FIX',rarity:'none',type:'CUSTOM|FIX'}
 ];
 f.brewData[path].item=raw;
 const mainRows=[...defs.map((e,index)=>({kind:'itemType',index,e})),{kind:'itemProperty',index:0,e:prop}].map(({kind,index,e})=>({origin:'main',path:'data/items-base.json',blob,kind,index,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(e)}));
 const rows=raw.map((e,index)=>({...baseRow,kind:'item',index,valueFingerprint:digest(e)}));
 const body={...f.body,rows:[...f.body.rows,...mainRows,...rows]},plan={...body,fingerprint:digest(body)};
 const before=JSON.stringify(f.brewData),r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[r],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 expect(find('Gear')).toMatchObject({kind:'equipment',payload:{cost:{amount:15,unit:'SP'}}});
 expect(find('Blade')).toMatchObject({kind:'weapon',payload:{damageDie:'1d8',properties:['finesse']}});
 expect(find('Blade').payload).not.toHaveProperty('cost');
 expect(find('Mail')).toMatchObject({kind:'armor',payload:{baseAC:14,dexCap:2}});
 expect(find('Charm')).toMatchObject({kind:'magicItem',payload:{rarity:'rare',attunement:true,mechanics:{upstreamItem:raw[3]}},metadata:{homebrewItemReview:{runtimeEligible:false}}});
 expect(find('Charm').payload).not.toHaveProperty('spellIds');
 expect(find('Unknown Gear').metadata.homebrewItemClassification).toMatchObject({basis:'typedUnknownMundaneReview',kind:'equipment'});
 expect(find('Custom Currency')).toBeUndefined();
 expect(find('Conflicting')).toBeUndefined();
 expect(find('Undefined Type')).toBeUndefined();
 expect(r.result.diagnostics.map((d:any)=>d.code)).toEqual(expect.arrayContaining(['homebrewCurrencyConversionPending','homebrewItemClassificationConflict','homebrewItemTypePending','homebrewItemMechanicsReviewPending','homebrewItemReferencePending']));
 expect(result.manifest.validation.status).toBe('stagingValid');
 expect(JSON.stringify(f.brewData)).toBe(before);
});

test('keeps spell membership qualified by selected class identity and era, retaining alternatives and missing classes as review',()=>{
 const f=fixture(),baseRow=f.body.rows[0],classPath='data/class/class-fixture.json';
 const classes=[{name:'Wizard',source:'PHB'},{name:'Sorcerer',source:'XPHB'},{name:'Hidden',source:'PHB'}];
 f.main.files.set(classPath,blob);
 const read=f.main.readJson;f.main.readJson=(p:string)=>p===classPath?{class:classes}:read(p);
 const {identity}=require('../../scripts/5etools/resolver');
 const mainItems=classes.slice(0,2).map((e,index)=>({id:'fixture-class-'+index,kind:'class',source:{rulesEra:index?'2024':'2014'},provenance:{origin:'5etools',entityKey:identity('class',e),path:classPath,index,blob}}));
 const classRows=classes.map((e,index)=>({origin:'main',path:classPath,blob,kind:'class',index,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main',e.source]),attribution:'explicitRecord',disposition:index===2?'excluded':'included',valueFingerprint:digest(e)}));
 const spell={name:'Fixture Spell',source:'FIX',level:1,school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true,s:true},duration:[{type:'instant'}],entries:['Fixture.'],
  classes:{fromClassList:[{name:'Wizard',source:'PHB'},{name:'Sorcerer',source:'XPHB'},{name:'Hidden',source:'PHB'},{name:'Wizard'},{name:'Hunter',source:'OTHER'}],fromSubclass:[{class:{name:'Wizard',source:'PHB'},subclass:{name:'Fixture',source:'FIX'}}]},feats:[{name:'Fixture',source:'FIX'}]};
 const blocked={...spell,name:'No Class',classes:{fromClassList:[{name:'Hunter',source:'OTHER'}]}};
 f.brewData[path].spell=[spell,blocked];
 const rows=[spell,blocked].map((e,index)=>({...baseRow,kind:'spell',index,valueFingerprint:digest(e)}));
 const body={...f.body,rows:[...f.body.rows,...classRows,...rows]},plan={...body,fingerprint:digest(body)};
 const runs=[{result:{packs:[{items:mainItems}]}}],r=collectFunctionalHomebrew(f.main,f.brew,plan,runs,stageImportV3);
 const i=r.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===spell.name);
 expect(i.payload.classes).toEqual(['Wizard']);
 expect(i.payload.classIds).toEqual(['fixture-class-0']);
 expect(i.payload.mechanics.upstreamSpellRecord).toEqual(spell);
 expect(i.metadata.homebrewSpellAccess).toMatchObject({runtimeEligible:false,alternativeFields:['fromSubclass'],otherAccessFields:['feats']});
 expect(i.metadata.homebrewSpellAccess.direct.map((v:any)=>v.status)).toEqual(['resolvedIdentity','classAccessEditionPending','targetNotEmitted','classAccessQualifierPending','missingUpstreamIdentity']);
 expect(i.metadata.homebrewSpellAccess.direct.filter((v:any)=>v.targetId).map((v:any)=>v.targetId)).toEqual(['fixture-class-0']);
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'spell',index:0,code:'homebrewSpellAccessReviewPending'}),expect.objectContaining({kind:'spell',index:1,code:'homebrewSpellAccessReviewPending'})]));
 const missing=r.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===blocked.name);
 expect(missing.payload.classes).toEqual([]);
 expect(missing.payload.classIds).toEqual([]);
 expect(missing.metadata.homebrewSpellAccess).toMatchObject({policy:'explicitClassIdentityMissing',runtimeEligible:false,direct:[{ordinal:0,raw:{name:'Hunter',source:'OTHER'},status:'missingUpstreamIdentity'}]});
 expect(r.result.packs.flatMap((p:any)=>p.items).filter((v:any)=>v.kind==='spell')).toHaveLength(2);
 const pack=r.result.packs.find((p:any)=>p.items.some((v:any)=>v.id===missing.id));
 const isolated={...pack,items:[missing]};
 const staged=stageImportV3(isolated);
 expect(staged.ok).toBe(true);
 expect(staged).toMatchObject({projectionExcludedIds:[missing.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_MISSING_CLASS_REVIEW_REQUIRED'})])});
 const forged=JSON.parse(JSON.stringify(isolated));
 forged.items[0].metadata.homebrewSpellAccess.direct[0].targetId='forged';
 expect(stageImportV3(forged)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_MISSING_CLASS_EVIDENCE_REQUIRED'})])});
 const unqualified={...blocked,name:'Unqualified',classes:{fromClassList:[{name:'Hunter'}]}};
 const knownExcluded={...blocked,name:'Excluded Class',classes:{fromClassList:[{name:'Hidden',source:'PHB'}]}};
 f.brewData[path].spell=[unqualified,knownExcluded];
 const altered={...body,rows:[...f.body.rows,...classRows,...[unqualified,knownExcluded].map((e,index)=>({...baseRow,kind:'spell',index,valueFingerprint:digest(e)}))]};
 const rejected=collectFunctionalHomebrew(f.main,f.brew,{...altered,fingerprint:digest(altered)},runs,stageImportV3);
 expect(rejected.result.packs.flatMap((p:any)=>p.items).filter((v:any)=>v.kind==='spell')).toHaveLength(0);
});

test('resolves only declared cross-file Brew references after both approved outputs stage, independent of file order',()=>{
 const f=fixture(),targetPath='feat/z-target.json',base=f.body.rows[0],target={name:'Target',source:'TARGET',entries:['Fixture.']},consumer={name:'Consumer',source:'FIX',entries:['Fixture {@feat Target|TARGET}.']};
 f.brewData[path].feat[0]=consumer;
 f.brewData[path]._meta.dependencies={feat:['TARGET']};
 f.brewData['_generated/index-sources.json'].TARGET=targetPath;
 f.brewData[targetPath]={_meta:{sources:[{json:'TARGET',full:'Fixture target'}],edition:'classic'},feat:[target]};
 f.brew.files.set(targetPath,blob);
 const targetRow={...base,path:targetPath,sourceId:JSON.stringify(['homebrew','TARGET']),valueFingerprint:digest(target),homebrewReview:{...base.homebrewReview,sourceId:sourceId('TARGET'),path:targetPath}};
 const rows=[{...base,valueFingerprint:digest(consumer)},...f.body.rows.slice(1),targetRow];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)};return collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);};
 const find=(r:any,name:string)=>r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===name);
 const r=run(rows),item=find(r,'Consumer'),endpoint=find(r,'Target');
 expect(item.metadata.homebrewDependencyReview).toMatchObject({scopeStatus:'scopeReady',materialization:'directEndpointsVerifiedReviewPending',edges:[{status:'homebrewSelectedScope',targetPath,selectedOccurrences:1,endpointEvidence:{status:'verifiedDirectOutputs',counts:{verified:1},runtimeEligible:false}}]});
 expect(item.metadata.homebrewFeatureReview.links).toEqual(expect.arrayContaining([expect.objectContaining({status:'resolvedIdentity',targetId:endpoint.id})]));
 expect(r.result.diagnostics).not.toEqual(expect.arrayContaining([expect.objectContaining({index:0,path,code:'homebrewFeatureReferencePending'})]));
 expect(endpoint).toBeDefined();
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({index:0,path,code:'homebrewDependencyEndpointsReviewPending'})]));
 expect(run([...rows].reverse())).toEqual(r);
 const unapproved=run(rows.map(v=>v.path===targetPath?{...v,homebrewReview:undefined}:v));
 expect(find(unapproved,'Consumer')).toBeUndefined();
 delete f.brewData[path]._meta.dependencies;
 const undeclared=run(rows);
 expect(find(undeclared,'Consumer').metadata.homebrewFeatureReview.links).toEqual(expect.arrayContaining([expect.objectContaining({status:'undeclaredDependencyPending'})]));
 f.brewData[path]._meta.dependencies={feat:['TARGET']};
 f.brewData[targetPath]._meta.dependencies={feat:['FIX']};
 const cycle=run(rows);
 expect(find(cycle,'Consumer')).toBeUndefined();
 expect(find(cycle,'Target')).toBeUndefined();
});

test('materializes qualified Main copies without inheriting generated class access, retains lineage and excludes classless copy from V2',()=>{
 const f=fixture(),baseRow=f.body.rows[0],mainPath='data/spells/spells-fixture.json';
 const parent={name:'Parent',source:'PHB',level:1,school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true,s:true},duration:[{type:'instant'}],entries:['Parent.']};
 const child={name:'Copy',source:'FIX',_copy:{name:'Parent',source:'PHB'},entries:['Child.']};
 f.brewData[path]._meta.dependencies={spell:['PHB']};f.brewData[path].spell=[child];
 f.main.files.set(mainPath,blob);const read=f.main.readJson;f.main.readJson=(p:string)=>p===mainPath?{spell:[parent]}:read(p);
 const {identity}=require('../../scripts/5etools/resolver'),key=identity('spell',parent);
 const mainItem={id:'fixture-parent',kind:'spell',source:{rulesEra:'2014'},provenance:{origin:'5etools',entityKey:key,path:mainPath,index:0,blob}};
 const mainRow={origin:'main',path:mainPath,blob,kind:'spell',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(parent)};
 const childRow={...baseRow,kind:'spell',index:0,valueFingerprint:digest(child)};
 const run=(rows:any[])=>{const body={...f.body,rows},plan={...body,fingerprint:digest(body)};return {plan,r:collectFunctionalHomebrew(f.main,f.brew,plan,[{result:{packs:[{items:[mainItem]}]}}],stageImportV3)};};
 const {plan,r}=run([...f.body.rows,mainRow,childRow]),item=r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Copy');
 expect(item.payload.classes).toEqual([]);
 expect(item.payload.classIds).toEqual([]);
 expect(item.payload.mechanics.upstreamSpellRecord).toEqual({...parent,name:'Copy',source:'FIX',entries:['Child.']});
 expect(item.provenance.lineage).toEqual([JSON.stringify(['main',key])]);
 expect(item.metadata.homebrewCopyReview).toMatchObject({raw:child,chain:[{origin:'main',path:mainPath,key,blob,commit:mainCommit}],runtimeEligible:false});
 const result=assembleReviewConversion(plan,[r],stageImportV3);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const pack={...result.packs[0],items:[item]},staged=stageImportV3(pack);
 expect(staged.ok).toBe(true);
 if(staged.ok)expect(staged.projectionExcludedIds).toEqual([item.id]);
 const tampered=JSON.parse(JSON.stringify(pack));tampered.items[0].metadata.homebrewCopyReview.chain=[];
 expect(stageImportV3(tampered).ok).toBe(false);
 const changed=JSON.parse(JSON.stringify(r));changed.result.packs[0].items.find((i:any)=>i.name==='Copy').metadata.homebrewCopyReview.chain[0].inputFingerprint='forged';
 expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 expect(run([...f.body.rows,{...mainRow,disposition:'excluded'},childRow]).r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name==='Copy')).toBe(false);
 delete f.brewData[path]._meta.dependencies;
 expect(run([...f.body.rows,mainRow,childRow]).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'spell',code:'homebrewCopyDeclarationPending'})]));
});

test('expands a selected qualified mundane or magical template per emitted base with stable IDs and exact evidence',()=>{
 const f=fixture(),baseRow=f.body.rows[0],type={abbreviation:'M',source:'PHB',name:'Melee Weapon'};
 f.main.readJson('data/items-base.json').itemType=[type];
 const bases=[{name:'Base One',source:'FIX',type:'M',rarity:'none',weapon:true,weaponCategory:'martial',dmg1:'1d8',dmgType:'S',value:100},{name:'Base Two',source:'FIX',type:'M',rarity:'none',weapon:true,weaponCategory:'martial',dmg1:'1d6',dmgType:'S',value:200}];
 const templates=[{name:'Template',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'none',namePrefix:'Crafted ',valueExpression:'[[baseItem.value]] * 5',entries:['Fixture.']}},{name:'Magic Template',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'rare',namePrefix:'Magic ',entries:['Fixture.']}}];
 // The ordinary equipment item shares baseitem[0]'s physical file/index,
 // but belongs to a different raw collection. It must not poison the base.
 const ordinary={...bases[0],name:'Ordinary Equipment'};
 f.brewData[path].item=[ordinary];
 f.brewData[path].baseitem=bases;f.brewData[path].magicvariant=templates;
 const typeRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(type)};
 const rows=[...f.body.rows,typeRow,{...baseRow,kind:'item',index:0,valueFingerprint:digest(ordinary)},...bases.map((e,index)=>({...baseRow,kind:'baseitem',index,valueFingerprint:digest(e)})),...templates.map((e,index)=>({...baseRow,kind:'magicvariant',index,valueFingerprint:digest(e)}))];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)};const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {r,plan};};
 const {r,plan}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),variants=items.filter((i:any)=>i.metadata.homebrewVariantReview);
 expect(items.some((i:any)=>i.name==='Ordinary Equipment'&&i.kind==='weapon')).toBe(true);
 expect(variants).toHaveLength(4);
 expect(new Set(variants.map((i:any)=>i.id)).size).toBe(4);
 expect(variants.find((i:any)=>i.name==='Crafted Base One')).toMatchObject({kind:'weapon',payload:{cost:{amount:5,unit:'GP'}}});
 expect(variants.find((i:any)=>i.name==='Magic Base One')).toMatchObject({kind:'magicItem',payload:{rarity:'rare'}});
 expect(result.manifest.ledger.filter((v:any)=>JSON.parse(v.coordinate)[2]==='magicvariant').map((v:any)=>[v.status,v.outputs.length])).toEqual([['partialReview',2],['partialReview',2]]);
 expect(run([...rows].reverse()).r).toEqual(r);
 const tampered=JSON.parse(JSON.stringify(r));tampered.result.packs[0].items.find((i:any)=>i.metadata.homebrewVariantReview).metadata.homebrewVariantReview.base.inputFingerprint='forged';
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 const restricted=run(rows.map(v=>v.kind==='baseitem'&&v.index===1?{...v,disposition:'excluded'}:v));
 expect(restricted.r.result.packs.flatMap((p:any)=>p.items).filter((i:any)=>i.metadata.homebrewVariantReview)).toHaveLength(2);
 expect(restricted.r.result.diagnostics.some((d:any)=>d.code.startsWith('homebrewVariantBlock'))).toBe(false);
 const none=run(rows.map(v=>v.kind==='baseitem'?{...v,disposition:'excluded'}:v)).r.result;
 expect(none.packs.flatMap((p:any)=>p.items).filter((i:any)=>i.metadata.homebrewVariantReview)).toHaveLength(0);
 expect(none.diagnostics.filter((d:any)=>d.code==='homebrewVariantBlockNoSelectedSelectorMatch')).toHaveLength(2);
 expect(none.diagnostics.filter((d:any)=>d.code==='homebrewVariantNoMaterializedBase')).toHaveLength(2);
 const unbound=run(rows.map(v=>v.kind==='baseitem'?{...v,homebrewReview:undefined}:v)).r.result;
 expect(unbound.diagnostics.filter((d:any)=>d.code==='homebrewVariantBlockBaseReviewMissing')).toHaveLength(2);
 expect(unbound.diagnostics.filter((d:any)=>d.code==='homebrewVariantNoMaterializedBase')).toHaveLength(2);
});

test('builds a closed qualified class graph before spell projection and blocks incomplete owner progression',()=>{
 const f=fixture(),baseRow=f.body.rows[0],code='FIX';
 const cls={name:'Fixture Class',source:code,hd:{number:1,faces:8},proficiency:['str','wis'],classFeatures:['First|Fixture Class|FIX|1']};
 const feat={name:'First',source:code,className:cls.name,classSource:code,level:1,entries:['Fixture.']};
 const sub={name:'Fixture Subclass',shortName:'Sub',source:code,className:cls.name,classSource:code,subclassFeatures:['Sub First|Fixture Class|FIX|Sub|FIX|3']};
 const subfeat={name:'Sub First',source:code,className:cls.name,classSource:code,subclassShortName:'Sub',subclassSource:code,level:3,entries:['Fixture.']};
 const spell={name:'Fixture Class Spell',source:code,level:1,school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true},duration:[{type:'instant'}],entries:['Fixture.'],classes:{fromClassList:[{name:cls.name,source:code}]}};
 const specs=[{kind:'class',e:cls},{kind:'classFeature',e:feat},{kind:'subclass',e:sub},{kind:'subclassFeature',e:subfeat},{kind:'spell',e:spell}];
 for(const {kind,e} of specs)f.brewData[path][kind]=[e];
 const added=specs.map(({kind,e})=>({...baseRow,kind,index:0,valueFingerprint:digest(e)}));
 const rows=[...f.body.rows,...added];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 expect(result.manifest.validation.status).toBe('stagingValid');
 // Verify the smaller per-node context against the previous full context,
 // using the real validator and graph fixture rather than a stub.
 const external=items.map((i:any)=>({id:i.id,kind:i.kind}));
 let graphChecks=0;
 const parityValidator=(pack:any,options:any)=>{
  const node=pack.items?.[0];
  if(pack.items?.length===1&&node?.payload?.mechanics?.upstreamClassRecord){
   graphChecks++;
   const actual=stageImportV3(pack,options);
   const previous=stageImportV3(pack,{externalItems:external.filter((i:any)=>i.id!==node.id)});
   expect(actual.ok).toBe(previous.ok);
   expect(actual.issues).toEqual(previous.issues);
   expect(options.externalItems.length).toBeLessThan(external.length);
   return actual;
  }
  return stageImportV3(pack,options);
 };
 expect(collectFunctionalHomebrew(f.main,f.brew,plan,[],parityValidator)).toEqual(r);
 expect(graphChecks).toBe(4);
 const c=find(cls.name),first=find(feat.name),s=find(sub.name),sf=find(subfeat.name);
 expect(c.payload).toMatchObject({hitDie:8,savingThrowProficiencies:['STR','WIS'],featureIds:[first.id],progression:[{level:1,featureIds:[first.id]}]});
 expect(first.payload).toMatchObject({classId:c.id,sourceType:'classFeature',levelGained:1});
 expect(s.payload).toMatchObject({classId:c.id,featureIds:[sf.id],progression:[{level:3,featureIds:[sf.id]}]});
 expect(sf.payload).toMatchObject({classId:c.id,subclassId:s.id,sourceType:'subclassFeature'});
 expect(find(spell.name).payload.classIds).toEqual([c.id]);
 expect(c.metadata.homebrewClassGraphReview.runtimeEligible).toBe(false);
 expect(run([...rows].reverse()).r).toEqual(r);
 const incomplete=run(rows.map(v=>v.kind==='classFeature'?{...v,disposition:'excluded'}:v)).r;
 const remaining=incomplete.result.packs.flatMap((p:any)=>p.items);
 expect(remaining.some((i:any)=>['class','subclass','spell'].includes(i.kind))).toBe(false);
 expect(incomplete.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'class',code:'homebrewClassEndpointPending'})]));
 const directCause=incomplete.result.diagnostics.find((d:any)=>d.kind==='class'&&d.code.startsWith('homebrewClassEndpointCauseClassFeature'));
 expect(directCause).toBeDefined();
 expect(incomplete.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'subclass',code:directCause.code}),expect.objectContaining({kind:'subclass',code:'homebrewClassGraphNotClosed'})]));
 const original=cls.classFeatures;
 cls.classFeatures=['Malformed'];
 try{
  const malformed=run(rows.map(v=>v.kind==='class'?{...v,valueFingerprint:digest(cls)}:v)).r;
  expect(malformed.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'class',code:'invalidFeatureUid'}),expect.objectContaining({kind:'class',code:'homebrewClassBlockShapeUidSegmentCount'}),expect.objectContaining({kind:'subclass',code:'homebrewClassBlockShapeUidSegmentCount'}),expect.objectContaining({kind:'subclass',code:'homebrewClassClosureRootInvalidFeatureUid'}),expect.objectContaining({kind:'subclass',code:'homebrewClassGraphNotClosed'})]));
  expect(malformed.result.packs.flatMap((p:any)=>p.items).some((i:any)=>['class','subclass','spell'].includes(i.kind))).toBe(false);
 }finally{cls.classFeatures=original;}
});

test('binds explicit optional feature owner contexts without granting them or interpreting prose and selectors',()=>{
 const f=fixture(),base=f.body.rows[0],code='FIX';
 const cls={name:'Fixture Owner',source:code,hd:{number:1,faces:8},proficiency:['str','wis'],classFeatures:['First|Fixture Owner|FIX|1']};
 const feat={name:'First',source:code,className:cls.name,classSource:code,level:1,entries:[{type:'refOptionalfeature',optionalfeature:'Direct|FIX'},{type:'options',count:1,entries:[{type:'refOptionalfeature',optionalfeature:'Choice|FIX'},{type:'refOptionalfeature',optionalfeature:'Default'}]},'See {@optfeature Prose|FIX}.']};
 const opts=['Direct','Choice','Default','Prose'].map(name=>({name,source:code,featureType:['EI'],entries:['Fixture.']}));
 f.brewData[path].class=[cls];f.brewData[path].classFeature=[feat];f.brewData[path].optionalfeature=opts;
 const specs=[{kind:'class',e:cls,index:0},{kind:'classFeature',e:feat,index:0},...opts.map((e,index)=>({kind:'optionalfeature',e,index}))];
 const rows=[...f.body.rows,...specs.map(({kind,e,index})=>({...base,kind,index,valueFingerprint:digest(e)}))];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const direct=find('Direct'),choice=find('Choice'),owner=find(cls.name),grantor=find(feat.name);
 expect(direct.metadata.homebrewOptionalFeatureOwnerReview).toMatchObject({status:'explicitOwnerContextReview',runtimeEligible:false,links:[{classId:owner.id,grantorId:grantor.id,level:1,uid:'Direct|FIX',context:'structuredReference',path:'/entries/0/optionalfeature'}]});
 expect(choice.metadata.homebrewOptionalFeatureOwnerReview.links[0]).toMatchObject({context:'choiceReference',path:'/entries/1/entries/0/optionalfeature'});
 expect(find('Default').metadata.homebrewOptionalFeatureOwnerReview).toBeUndefined();
 expect(find('Prose').metadata.homebrewOptionalFeatureOwnerReview).toBeUndefined();
 expect(direct.payload).not.toHaveProperty('classId');
 expect(owner.payload.featureIds).toEqual([grantor.id]);
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'optionalfeature',index:0,code:'homebrewOptionalFeatureOwnerContextReviewPending'}),expect.objectContaining({kind:'optionalfeature',index:2,code:'homebrewOptionalFeatureOwnerPending'})]));
 expect(run([...rows].reverse()).r).toEqual(r);
 const rejected=run(rows.map(v=>v.kind==='classFeature'?{...v,disposition:'excluded'}:v)).r;
 expect(rejected.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Direct').metadata.homebrewOptionalFeatureOwnerReview).toBeUndefined();
 const tampered=JSON.parse(JSON.stringify(r));
 tampered.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===direct.id).metadata.homebrewOptionalFeatureOwnerReview.links[0].level=2;
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOptionalOwnerEvidenceMismatch');
});

test('preserves local optional feature selector candidates with structured schedules but no automatic selection',()=>{
 const f=fixture(),base=f.body.rows[0],code='FIX';
 const cls={name:'Selector Owner',source:code,hd:{number:1,faces:8},proficiency:['str','wis'],classFeatures:['First|Selector Owner|FIX|1'],optionalfeatureProgression:[{name:'Choices',featureType:['LOCAL'],progression:{'1':1,'3':2}},{name:'Ambiguous',featureType:['MULTI','OTHER'],progression:{'1':1}},{name:'Decreasing',featureType:['BAD'],progression:{'1':2,'3':1}},{name:'Zero',featureType:['ZERO'],progression:{'1':0}},{name:'Both',featureType:['LOCAL','OTHER'],progression:{'1':1}},{name:'Wildcard',featureType:['BAD','*'],progression:{'1':1}},{name:'Duplicate',featureType:['ZERO','ZERO'],progression:{'1':1}}]};
 const feat={name:'First',source:code,className:cls.name,classSource:code,level:1,entries:['Fixture.']};
 const opts=[['Eligible',['LOCAL']],['Multi',['MULTI']],['Bad',['BAD']],['Zero',['ZERO']],['Multiple categories',['LOCAL','OTHER']]].map(([name,featureType])=>({name,featureType,source:code,entries:['Fixture.']}));
 f.brewData[path].class=[cls];f.brewData[path].classFeature=[feat];f.brewData[path].optionalfeature=opts;
 const specs=[{kind:'class',e:cls,index:0},{kind:'classFeature',e:feat,index:0},...opts.map((e,index)=>({kind:'optionalfeature',e,index}))];
 const rows=[...f.body.rows,...specs.map(({kind,e,index})=>({...base,kind,index,valueFingerprint:digest(e)}))];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const target=find('Eligible'),owner=find(cls.name);
 expect(target.metadata.homebrewOptionalFeatureOwnerReview).toMatchObject({status:'selectorCandidateReview',runtimeEligible:false,links:[
  {grantorId:owner.id,classId:owner.id,context:'selectorCandidate',path:'/optionalfeatureProgression/0',selector:{field:'featureType',code:'LOCAL'},schedule:{status:'structured',scope:'level',entries:[{level:1,count:1},{level:3,count:2}]}},
  {grantorId:owner.id,classId:owner.id,context:'selectorCandidate',path:'/optionalfeatureProgression/4',selector:{field:'featureType',declaredCodes:['LOCAL','OTHER'],targetCodes:['LOCAL'],matchedCodes:['LOCAL'],matchBasis:'literalCategoryOverlap',selectionSemantics:'notEstablished'},schedule:{status:'structured',scope:'level',entries:[{level:1,count:1}]}}
 ]});
 for(const name of ['Bad','Zero'])expect(find(name).metadata.homebrewOptionalFeatureOwnerReview).toBeUndefined();
 expect(find('Multi').metadata.homebrewOptionalFeatureOwnerReview.links).toEqual([expect.objectContaining({path:'/optionalfeatureProgression/1',selector:{field:'featureType',declaredCodes:['MULTI','OTHER'],targetCodes:['MULTI'],matchedCodes:['MULTI'],matchBasis:'literalCategoryOverlap',selectionSemantics:'notEstablished'}})]);
 expect(find('Multiple categories').metadata.homebrewOptionalFeatureOwnerReview.links).toEqual([
  expect.objectContaining({path:'/optionalfeatureProgression/0',selector:expect.objectContaining({matchedCodes:['LOCAL'],selectionSemantics:'notEstablished'})}),
  expect.objectContaining({path:'/optionalfeatureProgression/1',selector:expect.objectContaining({matchedCodes:['OTHER'],selectionSemantics:'notEstablished'})}),
  expect.objectContaining({path:'/optionalfeatureProgression/4',selector:expect.objectContaining({matchedCodes:['LOCAL','OTHER'],selectionSemantics:'notEstablished'})})
 ]);
 expect(find('Multi').payload).not.toHaveProperty('classId');
 expect(target.payload).not.toHaveProperty('classId');
 expect(owner.payload.featureIds).not.toContain(target.id);
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'optionalfeature',index:0,code:'homebrewOptionalFeatureSelectorCandidatePending'})]));
 expect(run([...rows].reverse()).r).toEqual(r);
 const tampered=JSON.parse(JSON.stringify(r));
 tampered.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===target.id).metadata.homebrewOptionalFeatureOwnerReview.links[0].schedule.entries[0].count=9;
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOptionalOwnerEvidenceMismatch');
});

test('projects origins with exact parent evidence and isolates custom conditions from official aliases',()=>{
 const f=fixture(),base=f.body.rows[0],race={name:'Fixture Species',source:'FIX',size:['M'],speed:30,ability:[{dex:2}],languageProficiencies:[{common:true}],entries:[{type:'entries',name:'Parent Trait',entries:['Fixture.']}]};
 const subrace={name:'Branch',source:'FIX',raceName:race.name,raceSource:'FIX',ability:[{wis:1}],entries:[{type:'entries',name:'Child Trait',entries:['Fixture.']}]};
 const bg={name:'Fixture Background',source:'FIX',skillProficiencies:[{arcana:true}],entries:['Fixture.']},condition={name:'Poisoned',source:'FIX',entries:['Fixture.']};
 const specs=[{kind:'race',e:race},{kind:'subrace',e:subrace},{kind:'background',e:bg},{kind:'condition',e:condition}];
 for(const {kind,e} of specs)f.brewData[path][kind]=[e];
 const rows=[...f.body.rows,...specs.map(({kind,e})=>({...base,kind,index:0,valueFingerprint:digest(e)}))];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const p=find(race.name),child=find('Fixture Species (Branch)'),c=find('Poisoned');
 expect(p.payload).toMatchObject({size:'Medium',speed:30});
 expect(child.payload.mechanics.upstreamOrigin.ability).toEqual([{dex:2,wis:1}]);
 expect(child.payload.mechanics.upstreamOrigin.entries).toEqual([...race.entries,...subrace.entries]);
 expect(child.metadata.homebrewOriginParent).toMatchObject({endpointId:p.id,inputFingerprint:digest(race),runtimeEligible:false});
 expect(find(bg.name).payload.skillProficiencies).toEqual(['Arcana']);
 expect(c.payload.conditionId).toBe(c.id);
 expect(c.payload).not.toHaveProperty('officialCondition');
 expect(c.payload.mechanics).not.toHaveProperty('runtimeConditionCandidate');
 expect(run([...rows].reverse()).r).toEqual(r);
 const restricted=run(rows.map(v=>v.kind==='race'?{...v,disposition:'excluded'}:v)).r;
 expect(restricted.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name===child.name)).toBe(false);
 const tampered=JSON.parse(JSON.stringify(r));tampered.result.packs[0].items.find((i:any)=>i.id===child.id).metadata.homebrewOriginParent.inputFingerprint='forged';
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
});

test('projects creature stat blocks with exact legendary-group evidence and preserves undeclared stats',()=>{
 const f=fixture(),base=f.body.rows[0],group={name:'Fixture Lair',source:'FIX',lairActions:['Fixture.']};
 const monster={name:'Fixture Creature',source:'FIX',size:['M'],type:'beast',alignment:['U'],ac:[13],hp:{average:11,formula:'2d8 + 2'},speed:{walk:30},str:12,dex:14,con:12,int:3,wis:10,cha:5,cr:'1/4',action:[{name:'Bite',entries:['{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}5 ({@damage 1d6 + 2}) piercing damage.']}],legendaryGroup:{name:group.name,source:'FIX'}};
 const partial={name:'Fixture Partial',source:'FIX',size:'M',type:'beast'};
 const bad={...monster,name:'Invalid Creature',ac:[]};
 f.brewData[path].monster=[monster,partial,bad];f.brewData[path].legendaryGroup=[group];
 const rows=[...f.body.rows,...[monster,partial,bad].map((e,index)=>({...base,kind:'monster',index,valueFingerprint:digest(e)})),{...base,kind:'legendaryGroup',index:0,valueFingerprint:digest(group)}];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const i=find(monster.name),p=find(partial.name);
 expect(i.kind).toBe('creatureStatBlock');
 expect(i.payload).toMatchObject({armorClass:13,hitPoints:{average:11,formula:'2d8 + 2'},speed:{walk:30},actions:[{name:'Bite',type:'attack',attackBonus:4,damageType:'piercing'}]});
 expect(i.payload.mechanics.upstreamCreature).toEqual(monster);
 expect(i.metadata.homebrewCreatureReview).toMatchObject({runtimeEligible:false,legendaryGroup:{status:'selectedDefinitionReview',definition:{kind:'legendaryGroup',inputFingerprint:digest(group)}}});
 expect(p.payload).toMatchObject({armorClass:{status:'notDeclared'},hitPoints:{status:'notDeclared'},speed:{}});
 expect(p.payload).not.toHaveProperty('abilityScores');
 expect(find(bad.name)).toBeUndefined();
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'monster',index:2,code:'invalidAC',projectionDiagnostic:{field:'ac',category:'emptyArray'}})]));
 expect(run([...rows].reverse()).r).toEqual(r);
 const restricted=run(rows.map(v=>v.kind==='legendaryGroup'?{...v,disposition:'excluded'}:v)).r;
 expect(restricted.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===monster.name).metadata.homebrewCreatureReview.legendaryGroup.status).toBe('legendaryGroupSourcePending');
 const changed=JSON.parse(JSON.stringify(r));changed.result.packs[0].items.find((v:any)=>v.name===monster.name).metadata.homebrewCreatureReview.legendaryGroup.definition.inputFingerprint='forged';
 expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
});

test('retains creature publication annotations without inferring aliases, precedence or versions',()=>{
 const f=fixture(),base=f.body.rows[0];
 const creature={name:'Fixture Annotated Creature',source:'FIX',size:['M'],type:'beast',alignment:['U'],ac:[13],hp:{average:11,formula:'2d8 + 2'},speed:{walk:30},str:12,dex:14,con:12,int:3,wis:10,cha:5,cr:'1/4',reprintedAs:['Other Creature|OTHER'],additionalSources:[{source:'OTHER',page:1}],otherSources:[{source:'OTHER',page:2}]};
 const versioned={...creature,name:'Fixture Versioned Creature',_versions:[{name:'Variant'}]};
 const malformed={...creature,name:'Fixture Malformed Publication',otherSources:'OTHER'};
 const values=[creature,versioned,malformed];
 f.brewData[path].monster=values;
 const rows=[...f.body.rows,...values.map((e,index)=>({...base,kind:'monster',index,valueFingerprint:digest(e)}))];
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
 const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 const result=assembleReviewConversion(plan,[r],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items);
 const item=items.find((i:any)=>i.name===creature.name);
 expect(item.payload.mechanics.upstreamCreature).toEqual(creature);
 expect(item.metadata.homebrewCreaturePublicationReview).toEqual({status:'publicationRelationshipPending',activation:'review-required',runtimeEligible:false,observed:{reprintedAs:creature.reprintedAs,additionalSources:creature.additionalSources,otherSources:creature.otherSources}});
 expect(item.precedence).toMatchObject({relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[]});
 expect(result.manifest.ledger.find((v:any)=>v.coordinate===JSON.stringify(['homebrew',path,'monster',0]))).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewCreaturePublicationRelationshipPending'])});
 expect(items.some((i:any)=>i.name===versioned.name||i.name===malformed.name)).toBe(false);
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'monster',index:1,code:'homebrewCreatureStructurePending'}),expect.objectContaining({kind:'monster',index:2,code:'homebrewCreaturePublicationStructurePending'})]));
 const tampered=JSON.parse(JSON.stringify(r));
 tampered.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id).metadata.homebrewCreaturePublicationReview.observed.otherSources=[];
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
});

test('projects recovered unindexed roots without modifying the historical lane or upstream index',()=>{
 const f=fixture(),raw=f.brewData[path].feat.slice(0,3);
 f.brewData['_generated/index-sources.json']={};
 f.brewData[path]._meta.sources=[{json:'FIX',full:'Fixture'}];
 f.brewData[path].feat=raw;
 const rows=f.body.rows.slice(0,3).map(row=>({...row,lane:'unscannedEntity',homebrewReview:{...row.homebrewReview,identityBasis:'unindexedPhysicalDeclaration'}}));
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
 const before=JSON.stringify(f.brewData),run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 expect(run.result.counts).toMatchObject({attempted:3,emitted:3,blocked:0});
 const {buildReferencePacks}=require('../../scripts/5etools/functional-reference-pack');
 const references=buildReferencePacks(plan,rows.map((descriptor,index)=>({descriptor,value:raw[index]})));
 expect(references).toEqual([]);
 const result=assembleReviewConversion(plan,[run],stageImportV3,references);
 expect(result.manifest.counts).toMatchObject({selected:3,exportedItems:3,referenceRecords:0,validationBlocked:0});
 expect(result.manifest.ledger.every((l:any)=>l.lane==='unscannedEntity')).toBe(true);
 expect(result.packs[0].items.every((i:any)=>i.metadata.homebrewReview.identityBasis==='unindexedPhysicalDeclaration')).toBe(true);
 expect(JSON.stringify(f.brewData)).toBe(before);
 const duplicate='feat/duplicate.json';
 f.brewData[duplicate]={_meta:{sources:[{json:'OTHER'}]},feat:[raw[0]]};
 f.brew.files.set(duplicate,'e'.repeat(40));
 const blocked=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 expect(blocked.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({index:0,code:'homebrewIdentityPending'})]));
});

test('preserves blocked recovered canonical roots as pending private references without hiding conversion failure',()=>{
 const f=fixture(),raw=f.brewData[path].feat.slice(0,3);
 f.brewData['_generated/index-sources.json']={};
 f.brewData[path]._meta.sources=[{json:'FIX',full:'Fixture'}];
 f.brewData[path].feat=raw;
 f.brewData[path]._meta.includes={feat:['OTHER']};
 const rows=f.body.rows.slice(0,3).map(row=>({...row,lane:'unscannedEntity',homebrewReview:{...row.homebrewReview,identityBasis:'unindexedPhysicalDeclaration'}}));
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 expect(run.result.packs).toEqual([]);
 expect(run.result.diagnostics.filter((d:any)=>d.code==='homebrewFileDependencyPending')).toHaveLength(3);
 const {physicalFallbackCoordinates}=require('../../scripts/5etools/functional-homebrew-physical-route');
 const {buildReferencePacks,createReferenceIndex}=require('../../scripts/5etools/functional-reference-pack');
 const {writePrivateReviewConversion}=require('../../scripts/5etools/functional-convert');
 const {verifyReviewDirectory}=require('../../scripts/5etools/functional-review-readback');
 const fallbackCoordinates=physicalFallbackCoordinates(plan,new Set());
 const inputs=rows.map((descriptor,index)=>({descriptor,value:raw[index]}));
 const references=buildReferencePacks(plan,inputs,{fallbackCoordinates});
 const result=assembleReviewConversion(plan,[run],stageImportV3,references,{preservePhysicalFallback:true});
 expect(result.manifest).toMatchObject({physicalFallback:'inputBound',counts:{homebrewPending:3,mechanicalReferencePending:0,referenceRecords:3,exportedItems:0},runtimeEligible:false});
 expect(result.manifest.ledger.every((l:any)=>l.status==='homebrewPending'&&l.referenceOutput.usage==='mechanicalReferencePending'&&!l.outputs.length)).toBe(true);
 const index=createReferenceIndex(plan,references,{fallbackCoordinates});
 const found=index.search({usage:'mechanicalReferencePending'});
 expect(found.total).toBe(3);
 expect(index.get(found.results[0].id)).toMatchObject({mechanicallyExecutable:false,provenance:{physicalConversionFallback:true}});
 expect(()=>assembleReviewConversion(plan,[run],stageImportV3,[],{preservePhysicalFallback:true})).toThrow('functionalReferenceCoverageMismatch');
 const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),dir=fs.mkdtempSync(p.join(os.tmpdir(),'dnd-physical-fallback-'));
 try{
  const out=p.join(dir,'review');
  writePrivateReviewConversion(result,out,process.cwd());
  const readback=verifyReviewDirectory(out,plan);
  expect(readback.summary).toMatchObject({items:0,references:3,pending:{pendingRows:3,unpreservedRows:0}});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 // Once the blocking declaration is removed, canonical output replaces
 // fallback evidence rather than creating duplicate mechanical records.
 delete f.brewData[path]._meta.includes;
 const ready=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 expect(ready.result.counts.emitted).toBe(3);
 expect(()=>assembleReviewConversion(plan,[ready],stageImportV3,references,{preservePhysicalFallback:true})).toThrow('functionalReferenceRecordInvalid');
});

test('includes bind complete selected collections without authorizing copies or otherSources aliases',()=>{
 const {buildDependencyScope,createQualifiedReviewIndex}=require('../../scripts/5etools/functional-homebrew-dependencies');
 const {identity}=require('../../scripts/5etools/resolver');
 const code='FIX',target='TARGET',targetPath='feat/target.json';
 const makeRecord=(name:string,source:string,path:string,index:number)=>{
  const entity={name,source,entries:['Fixture.']},key=identity('feat',entity);
  return {origin:'homebrew',kind:'feat',path,index,blob,key,id:JSON.stringify(['homebrew',key]),entity};
 };
 const a=makeRecord('Consumer',code,path,0),b=makeRecord('Target',target,targetPath,0),c=makeRecord('Second',target,targetPath,1);
 const row=(v:any): {origin:string;kind:string;path:string;index:number;blob:string;lane:string;rootArray:boolean;sourceId:string;disposition:string;homebrewReview:{path:string;blob:string;rulesEra:string;identityBasis?:'unindexedPhysicalDeclaration'}}=>({origin:v.origin,kind:v.kind,path:v.path,index:v.index,blob:v.blob,lane:'resolverEntity',rootArray:true,sourceId:JSON.stringify(['homebrew',v.entity.source]),disposition:'included',homebrewReview:{path:v.path,blob:v.blob,rulesEra:'2014'}});
 const coordinate=(v:any)=>JSON.stringify([v.origin,v.path,v.kind,v.index]);
 const records=[a,b,c],rows=new Map(records.map(v=>[coordinate(v),row(v)]));
 const declaration=(source:string)=>({code:source,index:0}),file=(p:string,source:string,dependencies:any[]=[])=>({path:p,blob,indexCodes:[source],declarations:[declaration(source)],metaIssues:[] as string[],dependencies});
 const consumer=file(path,code,[{field:'includes',kind:'feat',code:target}]),provider=file(targetPath,target);
 const manifest={indexed:new Map([[code.toLowerCase(),[{code,path}]],[target.toLowerCase(),[{code:target,path:targetPath}]]]),files:new Map([[path,consumer],[targetPath,provider]])};
 const run=()=>buildDependencyScope(manifest,records,rows);
 const scope=run();
 expect(scope.nodes.get(path)).toMatchObject({status:'scopeReady',edges:[{field:'includes',status:'homebrewIncludeScope',targetPath,selectedOccurrences:2}]});
 const item={id:'target-id',source:{rulesEra:'2014'},provenance:{origin:'homebrew',entityKey:b.key,path:targetPath,index:0,blob}};
 const index={byId:new Map([[item.id,item]]),lookup:()=>({status:'resolvedIdentity',targetId:item.id})};
 expect(createQualifiedReviewIndex(records,[item],scope,path,'2014',index).lookup('homebrew',['feat'],{name:'Target',source:target})).toMatchObject({status:'resolvedIdentity'});
 expect(createQualifiedReviewIndex(records,[item],scope,path,'2024',index).lookup('homebrew',['feat'],{name:'Target',source:target})).toMatchObject({status:'dependencyEditionPending'});
 rows.set(coordinate(c),{...row(c),disposition:'excluded'});
 expect(run().nodes.get(path)).toMatchObject({status:'scopePending',reasons:['homebrewIncludeCoveragePending']});
 rows.set(coordinate(c),row(c));
 consumer.dependencies=[{field:'otherSources',kind:'feat',code:target,findWith:'OTHER'}];
 expect(run().nodes.get(path)).toMatchObject({status:'scopePending',reasons:['homebrewMetadataMergePending'],edges:[{field:'otherSources',findWith:'OTHER',status:'scopePending'}]});
 consumer.dependencies=[{field:'dependencies',kind:'feat',code:target}];
 manifest.indexed.delete(target.toLowerCase());
 provider.indexCodes=[];
 for(const v of [b,c])rows.set(coordinate(v),{...row(v),homebrewReview:{...row(v).homebrewReview,identityBasis:'unindexedPhysicalDeclaration'}});
 expect(run().nodes.get(path)).toMatchObject({status:'scopeReady',edges:[{status:'homebrewSelectedScope',targetPath}]});
 provider.metaIssues.push('invalid');
 expect(run().nodes.get(path)).toMatchObject({status:'scopePending'});
});

test('dependency evidence distinguishes direct output, missing, ambiguous, edition and includes without granting semantics',()=>{
 const {createDependencyMaterializationReview}=require('../../scripts/5etools/functional-homebrew-dependencies');
 const source='TARGET',targetPath='feat/dependency.json',coordinate=JSON.stringify(['homebrew',targetPath,'feat',0]),key=JSON.stringify(['feat','target','target']);
 const record={origin:'homebrew',path:targetPath,kind:'feat',index:0,blob,key,entity:{name:'Target',source}};
 const row={blob,sourceId:JSON.stringify(['homebrew',source]),disposition:'included',homebrewReview:{sourceId:'source:target'}};
 const rows=new Map([[coordinate,row]]);
 const edge={field:'dependencies',kind:'feat',source,origin:'homebrew',targetPath,selectedOccurrences:1,status:'homebrewSelectedScope'};
 const node={path:'feat/consumer.json',status:'scopeReady',edges:[edge]};
 const item={id:'id',source:{id:'source:target',rulesEra:'2014'},provenance:{origin:'homebrew',entityKey:key,path:targetPath,index:0,blob}};
 const run=(items:any[],era='2014',e:any=edge)=>createDependencyMaterializationReview({edgeOccurrences:new Map([[e,[record]]])},items,rows)({...node,edges:[e]},era);
 expect(run([item])).toMatchObject({materialization:'directEndpointsVerifiedReviewPending',runtimeEligible:false,edges:[{endpointEvidence:{status:'verifiedDirectOutputs',counts:{verified:1},semanticClosure:'notEstablished'}}]});
 expect(run([])).toMatchObject({materialization:'pending',edges:[{endpointEvidence:{counts:{missingOutput:1}}}]});
 expect(run([item,{...item,id:'other'}])).toMatchObject({materialization:'pending',edges:[{endpointEvidence:{counts:{ambiguousOutput:1}}}]});
 expect(run([item],'2024')).toMatchObject({materialization:'pending',edges:[{endpointEvidence:{counts:{editionPending:1}}}]});
 expect(run([{...item,provenance:{...item.provenance,blob:'wrong'}}])).toMatchObject({materialization:'pending',edges:[{endpointEvidence:{counts:{identityMismatch:1}}}]});
 expect(run([{...item,metadata:{variantTemplateKey:'variant'}}])).toMatchObject({materialization:'pending',edges:[{endpointEvidence:{counts:{missingOutput:1}}}]});
 expect(run([item],'2014',{...edge,field:'includes',status:'homebrewIncludeScope'})).toMatchObject({materialization:'pending',edges:[{endpointEvidence:{status:'verifiedDirectOutputs'}}]});
});


test('retains direct reviewed optional features with unqualified type evidence without assigning a family',()=>{
 const f=fixture(),base=f.body.rows[0];
 const common={source:'FIX',entries:['Fixture.']};
 const raw=[{...common,name:'Missing type'},{...common,name:'Empty type',featureType:[]},{...common,name:'Scalar type',featureType:'EI'},{...common,name:'Malformed type',featureType:{code:'EI'}},{...common,name:'Mixed type',featureType:['EI',1]},{...common,name:'No entries',entries:null},{...common,name:'Known type',featureType:['EI']}];
 f.brewData[path].optionalfeature=raw;
 const rows=raw.map((e,index)=>({...base,kind:'optionalfeature',index,valueFingerprint:digest(e)}));
 const body={...f.body,rows:[...f.body.rows,...rows]},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[run],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 for(const [index,reason] of ['missing','empty','scalar'].entries()){
  const item=find(raw[index].name);
  expect(item).toMatchObject({kind:'feature',payload:{sourceType:'optionalFeature',mechanics:{upstreamFeature:raw[index],featureFamilies:[]}},metadata:{homebrewOptionalFeatureTypeReview:{reason,inputFingerprint:rows[index].valueFingerprint,classification:'notEstablished',activation:'review-required',runtimeEligible:false}}});
  expect(item.metadata.reviewCodes).toContain('homebrewOptionalFeatureTypeReviewPending');
  expect(item.payload).not.toHaveProperty('classId');
  expect(item.payload).not.toHaveProperty('featureIds');
 }
 expect(find('Malformed type')).toBeUndefined();
 expect(find('Mixed type')).toBeUndefined();
 expect(find('No entries')).toBeUndefined();
 expect(find('Known type').payload.sourceType).toBe('eldritchInvocation');
 expect(result.manifest.validation.status).toBe('stagingValid');
 const changed=JSON.parse(JSON.stringify(run));
 const target=changed.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Scalar type');
 target.metadata.homebrewOptionalFeatureTypeReview.reason='missing';
 expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewOptionalFeatureTypeEvidenceMismatch');
 const feature=require('../../scripts/5etools/feature-converter');
 expect(()=>feature.convert({kind:'optionalfeature'},{entity:raw[0]}, {rulesEra:'2014'},brewCommit)).toThrow('invalidFeatureType');
});


test('retains direct optional feature publication observations without aliasing or granting precedence',()=>{
 const f=fixture(),base=f.body.rows[0],common={source:'FIX',featureType:['EI'],entries:['Fixture.']};
 const raw=[
  {...common,name:'Reprinted',reprintedAs:['Different|PHB']},
  {...common,name:'Additional',additionalSources:[{source:'PHB',page:10}]},
  {...common,name:'Other',otherSources:[{source:'XPHB',page:20}]},
  {...common,name:'All',reprintedAs:['Different|PHB'],additionalSources:[{source:'PHB'}],otherSources:[{source:'XPHB'}]},
  {...common,name:'Malformed',reprintedAs:'Different|PHB'}
 ];
 f.brewData[path].optionalfeature=raw;
 const rows=raw.map((e,index)=>({...base,kind:'optionalfeature',index,valueFingerprint:digest(e)}));
 const body={...f.body,rows:[...f.body.rows,...rows]},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[run],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 for(const [index,e] of raw.slice(0,4).entries()){
  const i=find(e.name),observed=Object.fromEntries(Object.entries(e).filter(([k])=>['reprintedAs','additionalSources','otherSources'].includes(k)));
  expect(i).toMatchObject({kind:'feature',payload:{sourceType:'eldritchInvocation',mechanics:{upstreamFeature:e}},precedence:{relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[]},metadata:{homebrewFeaturePublicationReview:{status:'publicationRelationshipPending',observed,inputFingerprint:rows[index].valueFingerprint,activation:'review-required',runtimeEligible:false}}});
  expect(i.metadata.reviewCodes).toContain('homebrewFeaturePublicationRelationshipPending');
  expect(i.payload).not.toHaveProperty('classId');
  expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='optionalfeature'&&JSON.parse(l.coordinate)[3]===index)).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewFeaturePublicationRelationshipPending'])});
 }
 expect(find('Malformed')).toBeUndefined();
 expect(run.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewFeaturePublicationStructurePending',index:4})]));
 expect(result.manifest.validation.status).toBe('stagingValid');
 const altered=JSON.parse(JSON.stringify(run));
 const i=altered.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name==='All');
 i.metadata.homebrewFeaturePublicationReview.observed.reprintedAs=['Invented|PHB'];
 expect(()=>assembleReviewConversion(plan,[altered],stageImportV3)).toThrow('functionalHomebrewFeaturePublicationEvidenceMismatch');
 const missing=JSON.parse(JSON.stringify(run));
 delete missing.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name==='All').metadata.homebrewFeaturePublicationReview;
 expect(()=>assembleReviewConversion(plan,[missing],stageImportV3)).toThrow('functionalHomebrewFeaturePublicationEvidenceMismatch');
 expect(collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3)).toEqual(run);
});


test('qualifies a declared definition dependency only after exact reference pack validation',()=>{
 const f=fixture(),base=f.body.rows[0],definition=f.main.readJson('data/items-base.json').itemType[0];
 f.brewData[path]._meta.dependencies={itemType:['PHB']};
 const row={...base,origin:'main',path:'data/items-base.json',kind:'itemType',index:0,sourceId:JSON.stringify(['main','PHB']),valueFingerprint:digest(definition),homebrewReview:undefined};
 const body={...f.body,rows:[...f.body.rows,row]},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 const {buildReferencePacks}=require('../../scripts/5etools/functional-reference-pack');
 const references=buildReferencePacks(plan,body.rows.map(r=>({descriptor:r,value:r.origin==='main'?definition:f.brewData[r.path][r.kind][r.index]})));
 const before=JSON.stringify(run);
 const result=assembleReviewConversion(plan,[run],stageImportV3,references),items=result.packs.flatMap((p:any)=>p.items);
 expect(items).toHaveLength(3);
 expect(items.every((i:any)=>i.metadata.homebrewDependencyDefinitionReview?.status==='definitionEndpointsVerifiedReviewPending')).toBe(true);
 expect(items[0].metadata.homebrewDependencyDefinitionReview).toMatchObject({edges:[{kind:'itemType',origin:'main',source:'PHB',verifiedDefinitions:1,witnessFingerprint:expect.any(String)}],semanticClosure:'notEstablished',runtimeEligible:false});
 expect(result.manifest.counts).toMatchObject({exportedItems:3,definitionSupportReview:1,validationBlocked:0});
 expect(result.manifest.ledger.filter((l:any)=>l.outputs.length).every((l:any)=>l.diagnostics.includes('homebrewDependencyDefinitionReviewPending')&&!l.diagnostics.includes('homebrewDependencyMaterializationPending'))).toBe(true);
 expect(JSON.stringify(run)).toBe(before);
 const without=assembleReviewConversion(plan,[run],stageImportV3);
 expect(without.packs[0].items[0].metadata.homebrewDependencyDefinitionReview).toBeUndefined();
 const changed=JSON.parse(JSON.stringify(references));changed[0].records[0].content.name='Changed';
 expect(()=>assembleReviewConversion(plan,[run],stageImportV3,changed)).toThrow();
 delete f.brewData[path]._meta.dependencies;
 f.brewData[path]._meta.includes={itemType:['PHB']};
 const include=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 const includeResult=assembleReviewConversion(plan,[include],stageImportV3,references);
 expect(includeResult.packs[0].items[0].metadata.homebrewDependencyDefinitionReview).toBeUndefined();
});


test('qualifies complete includes collections without copying or merging identities',()=>{
 const f=fixture(),base=f.body.rows[0],targetPath='feat/provider.json';
 const values=[{name:'Provider One',source:'PROVIDER',entries:['Fixture.']},{name:'Provider Two',source:'PROVIDER',entries:['Fixture.']}];
 f.brewData['_generated/index-sources.json'].PROVIDER=targetPath;
 f.brewData[targetPath]={_meta:{sources:[{json:'PROVIDER',full:'Provider'}],edition:'classic'},feat:values};
 f.brew.files.set(targetPath,blob);
 f.brewData[path]._meta.includes={feat:['PROVIDER']};
 const rows=values.map((e,index)=>({...base,path:targetPath,index,sourceId:JSON.stringify(['homebrew','PROVIDER']),valueFingerprint:digest(e),homebrewReview:{...base.homebrewReview,sourceId:sourceId('PROVIDER'),path:targetPath}}));
 const body={...f.body,rows:[...f.body.rows,...rows]},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),before=JSON.stringify(run);
 const result=assembleReviewConversion(plan,[run],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items),consumers=items.filter((i:any)=>i.provenance.path===path);
 expect(items).toHaveLength(5);
 expect(new Set(items.map((i:any)=>i.id)).size).toBe(5);
 expect(consumers).toHaveLength(3);
 for(const i of consumers)expect(i.metadata.homebrewIncludeCollectionReview).toMatchObject({status:'includeCollectionVerifiedReviewPending',collections:[{kind:'feat',origin:'homebrew',source:'PROVIDER',verifiedOccurrences:2,witnessFingerprint:expect.any(String)}],mergeSemantics:'notEstablished',runtimeEligible:false});
 expect(result.manifest.ledger.filter((l:any)=>l.outputs.length&&JSON.parse(l.coordinate)[1]===path).every((l:any)=>l.diagnostics.includes('homebrewIncludeCollectionReviewPending')&&!l.diagnostics.includes('homebrewDependencyMaterializationPending'))).toBe(true);
 expect(JSON.stringify(run)).toBe(before);
 const {createIncludeCollectionReview}=require('../../scripts/5etools/functional-homebrew-include-collections');
 const qualify=createIncludeCollectionReview(plan,items);
 expect(qualify(consumers[0])).toEqual(consumers[0].metadata.homebrewIncludeCollectionReview);
 expect(createIncludeCollectionReview(plan,items.filter((i:any)=>i.name!=='Provider Two'))(consumers[0])).toBeNull();
 expect(createIncludeCollectionReview(plan,items.map((i:any)=>i.name==='Provider Two'?{...i,source:{...i.source,rulesEra:'2024'}}:i))(consumers[0])).toBeNull();
 const restricted={...plan,rows:plan.rows.map(r=>r.path===targetPath&&r.index===1?{...r,disposition:'excluded'}:r)};
 expect(createIncludeCollectionReview(restricted,items)(consumers[0])).toBeNull();
 const forged=JSON.parse(JSON.stringify(run));
 forged.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.provenance.path===path).metadata.homebrewIncludeCollectionReview={status:'forged'};
 expect(()=>assembleReviewConversion(plan,[forged],stageImportV3)).toThrow('functionalHomebrewIncludeCollectionEvidenceMismatch');
});


test('preserves direct feat, spell and equipment editorial relationships without applying publication identity',()=>{
 const f=fixture(),base=f.body.rows[0],definition=f.main.readJson('data/items-base.json').itemType[0];
 const observations={reprintedAs:['Other|PHB'],additionalSources:[{source:'PHB',page:1}],otherSources:[{source:'XPHB',page:2}]};
 const annotated={...f.brewData[path].feat[0],...observations};
 f.brewData[path].feat[0]=annotated;
 const spell={name:'Editorial Spell',source:'FIX',level:1,school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true},duration:[{type:'instant'}],entries:['Fixture.'],classes:{fromClassList:[{name:'Absent',source:'OTHER'}]},...observations};
 const equipment={name:'Editorial Gear',source:'FIX',rarity:'none',type:'G|PHB',value:150,...observations};
 const malformed={...equipment,name:'Malformed Gear',otherSources:'PHB'};
 f.brewData[path].spell=[spell];f.brewData[path].item=[equipment,malformed];
 const rows=[{...base,valueFingerprint:digest(annotated)},...f.body.rows.slice(1),{...base,origin:'main',path:'data/items-base.json',kind:'itemType',sourceId:JSON.stringify(['main','PHB']),homebrewReview:undefined,valueFingerprint:digest(definition)},{...base,kind:'spell',valueFingerprint:digest(spell)},{...base,kind:'item',valueFingerprint:digest(equipment)},{...base,kind:'item',index:1,valueFingerprint:digest(malformed)}];
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[run],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items);
 expect(result.manifest.validation.status).toBe('stagingValid');
 for(const [e,field,meta,code] of [[annotated,'upstreamFeature','homebrewFeaturePublicationReview','homebrewFeaturePublicationRelationshipPending'],[spell,'upstreamSpellRecord','homebrewSpellPublicationReview','homebrewSpellPublicationRelationshipPending'],[equipment,'upstreamItem','homebrewItemPublicationReview','homebrewItemPublicationRelationshipPending']] as const){
  const i=items.find((v:any)=>v.name===e.name);
  expect(i.payload.mechanics[field]).toEqual(e);
  expect(i.metadata[meta]).toEqual({status:'publicationRelationshipPending',observed:observations,activation:'review-required',runtimeEligible:false,inputFingerprint:digest(e)});
  expect(i.metadata.reviewCodes).toContain(code);
  expect(i.precedence).toMatchObject({relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[]});
  const altered=JSON.parse(JSON.stringify(run));
  delete altered.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===e.name).metadata[meta];
  expect(()=>assembleReviewConversion(plan,[altered],stageImportV3)).toThrow(/functionalHomebrew(?:Feature)?PublicationEvidenceMismatch/);
 }
 expect(items.find((i:any)=>i.name===malformed.name)).toBeUndefined();
 expect(run.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewItemPublicationStructurePending'})]));
});


test('retains class graph editorial annotations without bypassing owner or progression closure',()=>{
 const f=fixture(),base=f.body.rows[0],code='FIX',publication={reprintedAs:['Other|PHB'],additionalSources:[{source:'PHB',page:1}],otherSources:[{source:'XPHB',page:2}]};
 const cls={name:'Editorial Class',source:code,hd:{number:1,faces:8},proficiency:['str','wis'],classFeatures:['First|Editorial Class|FIX|1'],...publication};
 const feat={name:'First',source:code,className:cls.name,classSource:code,level:1,entries:['Fixture.'],...publication};
 const sub={name:'Editorial Subclass',shortName:'Sub',source:code,className:cls.name,classSource:code,subclassFeatures:['Sub First|Editorial Class|FIX|Sub|FIX|3'],...publication};
 const subfeat={name:'Sub First',source:code,className:cls.name,classSource:code,subclassShortName:'Sub',subclassSource:code,level:3,entries:['Fixture.'],...publication};
 const specs=[{kind:'class',e:cls},{kind:'classFeature',e:feat},{kind:'subclass',e:sub},{kind:'subclassFeature',e:subfeat}];
 for(const {kind,e} of specs)f.brewData[path][kind]=[e];
 const rows=[...f.body.rows,...specs.map(({kind,e})=>({...base,kind,index:0,valueFingerprint:digest(e)}))];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const graph=result.packs.flatMap((p:any)=>p.items).filter((i:any)=>i.payload.mechanics?.upstreamClassRecord);
 expect(graph).toHaveLength(4);
 for(const {e} of specs){
  const i=graph.find((v:any)=>v.name===e.name);
  expect(i.metadata.homebrewClassPublicationReview).toEqual({status:'publicationRelationshipPending',observed:publication,inputFingerprint:digest(e),activation:'review-required',runtimeEligible:false});
  expect(i.precedence).toMatchObject({relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[]});
 }
 const changed=JSON.parse(JSON.stringify(r));
 delete changed.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===cls.name).metadata.homebrewClassPublicationReview;
 expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewClassPublicationEvidenceMismatch');
 const incomplete=run(rows.map(v=>v.kind==='classFeature'?{...v,disposition:'excluded'}:v));
 expect(incomplete.r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.kind==='class')).toBe(false);
 const invalid={...feat,otherSources:'PHB'};
 f.brewData[path].classFeature=[invalid];
 const malformed=run(rows.map(v=>v.kind==='classFeature'?{...v,valueFingerprint:digest(invalid)}:v));
 expect(malformed.r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'classFeature',code:'homebrewClassPublicationStructurePending'})]));
 expect(malformed.r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.kind==='class')).toBe(false);
});


test('preserves origin publication observations independently of parent identity and condition aliases',()=>{
 const f=fixture(),base=f.body.rows[0],publication={reprintedAs:['Other|PHB'],additionalSources:[{source:'PHB',page:1}],otherSources:[{source:'XPHB',page:2}]};
 const race={name:'Editorial Species',source:'FIX',size:['M'],speed:30,ability:[{dex:2}],entries:['Fixture.'],...publication};
 const subrace={name:'Branch',source:'FIX',raceName:race.name,raceSource:'FIX',ability:[{wis:1}],entries:['Child.'],otherSources:[{source:'PHB'}]};
 const background={name:'Editorial Background',source:'FIX',skillProficiencies:[{arcana:true}],entries:['Fixture.'],...publication};
 const condition={name:'Poisoned',source:'FIX',entries:['Fixture.'],...publication};
 const invalid={...background,name:'Malformed Background',otherSources:'PHB'};
 const specs=[{kind:'race',e:race,index:0},{kind:'subrace',e:subrace,index:0},{kind:'background',e:background,index:0},{kind:'background',e:invalid,index:1},{kind:'condition',e:condition,index:0}];
 f.brewData[path].race=[race];f.brewData[path].subrace=[subrace];f.brewData[path].background=[background,invalid];f.brewData[path].condition=[condition];
 const rows=[...f.body.rows,...specs.map(({kind,e,index})=>({...base,kind,index,valueFingerprint:digest(e)}))];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};};
 const {plan,r}=run(rows),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),find=(n:string)=>items.find((i:any)=>i.name===n);
 expect(result.manifest.validation.status).toBe('stagingValid');
 for(const [e,name,observed] of [[race,race.name,publication],[subrace,'Editorial Species (Branch)',{otherSources:subrace.otherSources}],[background,background.name,publication],[condition,condition.name,publication]] as const){
  const i=find(name);
  expect(i.metadata.homebrewOriginPublicationReview).toEqual({status:'publicationRelationshipPending',observed,inputFingerprint:digest(e),activation:'review-required',runtimeEligible:false});
  expect(i.metadata.reviewCodes).toContain('homebrewOriginPublicationRelationshipPending');
  expect(i.precedence).toMatchObject({relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[]});
  const tampered=JSON.parse(JSON.stringify(r));
  delete tampered.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===name).metadata.homebrewOriginPublicationReview;
  expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 }
 expect(find('Editorial Species (Branch)').metadata.homebrewOriginParent.endpointId).toBe(find(race.name).id);
 expect(find(condition.name).payload.conditionId).toBe(find(condition.name).id);
 expect(find(condition.name).payload).not.toHaveProperty('officialCondition');
 expect(find(invalid.name)).toBeUndefined();
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'background',index:1,code:'homebrewOriginPublicationStructurePending'})]));
 expect(run(rows.map(v=>v.kind==='race'?{...v,disposition:'excluded'}:v)).r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name==='Editorial Species (Branch)')).toBe(false);
});

test('distinguishes unresolved item type definition and malformed UID without defaulting a type',()=>{
 const f=fixture(),base=f.body.rows[0];
 const values=[{name:'Unknown Definition',source:'FIX',rarity:'none',type:'CUSTOM|FIX'},{name:'Malformed Type',source:'FIX',rarity:'none',type:'G|PHB|EXTRA'}];
 f.brewData[path].item=values;
 const body={...f.body,rows:[...f.body.rows,...values.map((e,index)=>({...base,kind:'item',index,valueFingerprint:digest(e)}))]},plan={...body,fingerprint:digest(body)};
 const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 expect(r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>values.some(e=>e.name===i.name))).toBe(false);
 expect(r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'item',index:0,code:'homebrewItemTypePending'}),expect.objectContaining({kind:'item',index:0,code:'homebrewItemTypeDefinitionPending'}),expect.objectContaining({kind:'item',index:1,code:'homebrewItemTypeUidPending'})]));
});


test('uses a qualified local item type only as a generic equipment category and preserves its reference',()=>{
 const f=fixture(),base=f.body.rows[0],definition={name:'Custom Category',abbreviation:'CUSTOM',source:'FIX',entries:['Fixture.']};
 const gear={name:'Custom Gear',source:'FIX',rarity:'none',type:'CUSTOM|FIX',value:150};
 const weapon={...gear,name:'Custom Weapon',weapon:true};
 const unknown={...gear,name:'Unknown Custom Gear',rarity:'unknown'};
 const rejected=[{mundane:false},{wondrous:true},{weapon:true},{armor:true},{type:'CUSTOM'},{type:'UNBOUND|FIX'},{baseItem:'Unknown|FIX'},{ac:12},{reqAttune:'fixture'}].map((e,index)=>({...unknown,...e,name:'Rejected Unknown '+index}));
 const baseUnknown={...unknown,name:'Unknown Physical Base'};
 const values=[gear,weapon,unknown,...rejected];
 f.brewData[path].itemType=[definition];f.brewData[path].item=values;f.brewData[path].baseitem=[baseUnknown];
 const rows=[...f.body.rows,{...base,kind:'itemType',valueFingerprint:digest(definition)},...values.map((e,index)=>({...base,kind:'item',index,valueFingerprint:digest(e)})),{...base,kind:'baseitem',index:0,valueFingerprint:digest(baseUnknown)}];
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
 const {buildReferencePacks}=require('../../scripts/5etools/functional-reference-pack');
 const refs=buildReferencePacks(plan,rows.map(r=>({descriptor:r,value:f.brewData[r.path][r.kind][r.index]})));
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[run],stageImportV3,refs);
 const items=result.packs.flatMap((p:any)=>p.items),i=items.find((v:any)=>v.name===gear.name);
 expect(result.manifest.validation.status).toBe('stagingValid');
 expect(i).toMatchObject({kind:'equipment',payload:{equipmentCategory:definition.name,mechanics:{upstreamItem:gear,typeReference:{uid:gear.type,resolved:true}}},metadata:{homebrewCustomItemTypeReview:{status:'customDefinitionCategoryReview',definition:{inputFingerprint:digest(definition),value:definition},classification:'genericEquipmentOnly',runtimeEligible:false}}});
 expect(i.metadata.reviewCodes).toContain('homebrewCustomItemTypeReviewPending');
 expect(items.some((v:any)=>v.name===weapon.name)).toBe(false);
 const u=items.find((v:any)=>v.name===unknown.name);
 expect(u).toMatchObject({kind:'equipment',payload:{equipmentCategory:definition.name,mechanics:{upstreamItem:unknown,typeReference:{uid:unknown.type,resolved:true}}},metadata:{homebrewCustomItemTypeReview:{rarityBasis:'literalUnknownWithBoundCustomType',runtimeEligible:false},homebrewItemClassification:{basis:'typedUnknownMundaneReview'},reviewCodes:expect.arrayContaining(['unknownItemRarityPending','homebrewCustomItemTypeReviewPending'])}});
 expect(items.some((v:any)=>[...rejected,baseUnknown].some(e=>e.name===v.name))).toBe(false);
 expect(result.manifest.ledger.find((v:any)=>JSON.parse(v.coordinate)[2]==='item'&&JSON.parse(v.coordinate)[3]===2)).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewCustomItemTypeReviewPending','homebrewItemMechanicsReviewPending'])});
 for(const mutate of [(v:any)=>delete v.metadata.homebrewCustomItemTypeReview.rarityBasis,(v:any)=>v.metadata.homebrewItemClassification.basis='explicitMundane',(v:any)=>v.metadata.reviewCodes=v.metadata.reviewCodes.filter((c:string)=>c!=='unknownItemRarityPending')]){
  const forged=JSON.parse(JSON.stringify(run)),target=forged.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===unknown.name);
  mutate(target);
  expect(()=>assembleReviewConversion(plan,[forged],stageImportV3,refs)).toThrow('functionalHomebrewCustomItemTypeEvidenceMismatch');
 }
 expect(result.manifest.ledger.find((v:any)=>JSON.parse(v.coordinate)[2]==='itemType')).toMatchObject({status:'definitionSupportReview',referenceOutput:{usage:'definitionSupport'}});
 const tampered=JSON.parse(JSON.stringify(run));
 delete tampered.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===gear.name).metadata.homebrewCustomItemTypeReview;
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3,refs)).toThrow('functionalHomebrewCustomItemTypeEvidenceMismatch');
 const excludedBody={...body,rows:rows.map(r=>r.kind==='itemType'?{...r,disposition:'excluded'}:r)};
 const excluded=collectFunctionalHomebrew(f.main,f.brew,{...excludedBody,fingerprint:digest(excludedBody)},[],stageImportV3);
 expect(excluded.result.packs.flatMap((p:any)=>p.items).some((v:any)=>v.name===gear.name||v.name===unknown.name)).toBe(false);
});


test('retains direct spells without observed class lists only in V3 review',()=>{
 const f=fixture(),base=f.body.rows[0];
 const common={source:'FIX',level:1,school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true},duration:[{type:'instant'}],entries:['Fixture.']};
 const spells=[{...common,name:'No Classes'},{...common,name:'Alternative Only',classes:{fromSubclass:[{class:{name:'Wizard',source:'PHB'},subclass:{name:'Fixture',source:'FIX'}}]}},{...common,name:'Empty Direct',classes:{fromClassList:[]}},{...common,name:'Malformed Direct',classes:{fromClassList:null}},{...common,name:'Unqualified Direct',classes:{fromClassList:[{name:'Wizard'}]}},{...common,name:'Unknown School',school:'CUSTOM'}];
 f.brewData[path].spell=spells;
 const body={...f.body,rows:[...f.body.rows,...spells.map((e,index)=>({...base,kind:'spell',index,valueFingerprint:digest(e)}))]},plan={...body,fingerprint:digest(body)};
 const run=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[run],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items),find=(n:string)=>items.find((i:any)=>i.name===n);
 expect(result.manifest.validation.status).toBe('stagingValid');
 for(const [index,observation] of ['classesAbsent','directListAbsent','directListEmpty'].entries()){
  const item=find(spells[index].name);
  expect(item.payload.classes).toEqual([]);
  expect(item.payload.classIds).toEqual([]);
  expect(item.metadata.homebrewSpellAccess).toMatchObject({policy:'directClassListNotObserved',listObservation:observation,direct:[],runtimeEligible:false});
  const pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.id===item.id));
  const staged=stageImportV3({...pack,items:[item]});
  expect(staged).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_UNLISTED_CLASS_REVIEW_REQUIRED'})])});
  const forged=JSON.parse(JSON.stringify({...pack,items:[item]}));
  forged.items[0].metadata.homebrewSpellAccess.listObservation='forged';
  expect(stageImportV3(forged)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_UNLISTED_CLASS_EVIDENCE_REQUIRED'})])});
 }
 expect(spells.slice(3).every(e=>!find(e.name))).toBe(true);
 expect(run.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'spell',index:4,code:'homebrewSpellAccessBlocked_classAccessQualifierPending'}),expect.objectContaining({kind:'spell',index:5,code:'homebrewSpellSchoolCustomCodePending'})]));
});

test('variant base index distinguishes raw collection, namespace, versions and duplicate physical endpoints',()=>{
 const {createVariantBaseIndex}=require('../../scripts/5etools/functional-homebrew-variants');
 const record={origin:'homebrew',path:'fixture.json',kind:'baseitem',index:0};
 const item=(kind:string,origin='homebrew',metadata={})=>({kind:'weapon',provenance:{origin,path:record.path,index:0,entityKey:JSON.stringify([kind,'fixture','FIX'])},metadata});
 const base=item('baseitem'),ordinary=item('item'),version=item('baseitem','homebrew',{versionOrigin:{index:0}}),variant=item('baseitem','homebrew',{variantTemplateKey:'template'}),mainBase=item('baseitem','5etools');
 const index=createVariantBaseIndex([record,{...record,kind:'item'}],[ordinary,base,version,variant,mainBase]);
 const coord=JSON.stringify(['homebrew',record.path,'baseitem',0]);
 expect(index.bases).toEqual([record]);
 expect(index.endpoints.get(coord)).toBe(base);
 expect(index.endpoints.get(JSON.stringify(['main',record.path,'baseitem',0]))).toBe(mainBase);
 expect(createVariantBaseIndex([record],[base,{...base}]).endpoints.get(coord)).toBeNull();
});

test('qualifies explicit cross-file optional feature owner only with exact preserved metadata and all endpoints',()=>{
 const f=fixture(),base=f.body.rows[0],targetPath='feat/z-optional.json',code='TARGET';
 const cls={name:'Cross File Owner',source:'FIX',hd:{number:1,faces:8},proficiency:['str','wis'],classFeatures:['First|Cross File Owner|FIX|1']};
 const feat={name:'First',source:'FIX',className:cls.name,classSource:'FIX',level:1,entries:[{type:'refOptionalfeature',optionalfeature:'Remote|TARGET'},{type:'refOptionalfeature',optionalfeature:'Remote'}]};
 const remote={name:'Remote',source:code,featureType:['LOCAL'],entries:['Fixture.']};
 const meta={sources:[{json:'FIX',full:'Fixture'}],edition:'classic',dependencies:{optionalfeature:[code]}};
 f.brewData[path]={_meta:meta,feat:f.brewData[path].feat.slice(0,3),class:[cls],classFeature:[feat]};
 f.brewData['_generated/index-sources.json']={FIX:path,TARGET:targetPath};
 f.brewData[targetPath]={_meta:{sources:[{json:code,full:'Target'}],edition:'classic'},optionalfeature:[remote]};
 f.brew.files.set(targetPath,blob);
 const binding={...base.homebrewReview,fileMetadataFingerprint:digest(meta)};
 const targetBinding={...base.homebrewReview,sourceId:sourceId(code),path:targetPath};
 const metaRow={...base,homebrewReview:binding,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',attribution:'uniqueIndexedFile',valueFingerprint:digest(meta)};
 const rows=[...f.body.rows.slice(0,3).map(v=>({...v,homebrewReview:binding})),{...base,homebrewReview:binding,kind:'class',index:0,valueFingerprint:digest(cls)},{...base,homebrewReview:binding,kind:'classFeature',index:0,valueFingerprint:digest(feat)},{...base,path:targetPath,kind:'optionalfeature',index:0,sourceId:JSON.stringify(['homebrew',code]),homebrewReview:targetBinding,valueFingerprint:digest(remote)},metaRow];
 const {buildReferencePacks}=require('../../scripts/5etools/functional-reference-pack');
 const run=(rs:any[],preserve=true)=>{
  const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)};
  const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
  const refs=buildReferencePacks(plan,rs.filter(v=>v.disposition==='included').map(descriptor=>({descriptor,value:descriptor.index===null?f.brewData[descriptor.path][descriptor.kind]:f.brewData[descriptor.path][descriptor.kind][descriptor.index]})));
  return {r,plan,result:assembleReviewConversion(plan,[r],stageImportV3,preserve?refs:null)};
 };
 const find=(v:any)=>v.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Remote');
 const full=run(rows),target=find(full);
 expect(target.metadata.homebrewOptionalFeatureOwnerReview).toMatchObject({status:'explicitOwnerContextReview',links:[{uid:'Remote|TARGET',context:'structuredReference',dependencyWitness:{scope:'explicitCrossFileDependency',targetPath,dependencySource:'TARGET',verifiedOccurrences:1,semanticClosure:'notEstablished',runtimeEligible:false}}]});
 expect(target.payload).not.toHaveProperty('classId');
 expect(full.result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[1]===targetPath).diagnostics).toContain('homebrewOptionalFeatureOwnerContextReviewPending');
 expect(find(run(rows,false)).metadata.homebrewOptionalFeatureOwnerReview).toBeUndefined();
 expect(find(run(rows.map(v=>v.kind==='_meta'?{...v,disposition:'sharedSupportPending'}:v))).metadata.homebrewOptionalFeatureOwnerReview).toBeUndefined();
 expect(run([...rows].reverse()).result.manifest.counts).toEqual(full.result.manifest.counts);
});


// Missing value is a retained unresolved operand, never a free item.
test('retains a selected variant with an absent base price and verifies the pending expression',()=>{
 const f=fixture(),baseRow=f.body.rows[0],type={abbreviation:'M',source:'PHB',name:'Melee Weapon'};
 f.main.readJson('data/items-base.json').itemType=[type];
 const base={name:'Priceless Base',source:'FIX',type:'M',rarity:'none',weapon:true,weaponCategory:'martial',dmg1:'1d8',dmgType:'S'};
 const template={name:'Price Template',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'none',namePrefix:'Crafted ',valueExpression:'[[baseItem.value]] * 5',entries:['Fixture.']}};
 const typeRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(type)};
 const run=(b:any,t:any)=>{
  f.brewData[path].baseitem=[b];f.brewData[path].magicvariant=[t];
  const rows=[...f.body.rows,typeRow,{...baseRow,kind:'baseitem',index:0,valueFingerprint:digest(b)},{...baseRow,kind:'magicvariant',index:0,valueFingerprint:digest(t)}];
  const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
  const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {r,plan};
 };
 const {r,plan}=run(base,template),result=assembleReviewConversion(plan,[r],stageImportV3);
 const item=result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Crafted Priceless Base');
 expect(item).toBeDefined();
 expect(item.payload.cost).toBeUndefined();
 expect(item.payload.mechanics.upstreamItem.value).toBeUndefined();
 expect(item.metadata.homebrewVariantReview.pendingExpressions).toEqual([{field:'value',expression:template.inherits.valueExpression,missingOperand:'baseItem.value',status:'review-required'}]);
 expect(item.metadata.reviewCodes).toContain('homebrewVariantBaseValueMissingPending');
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='magicvariant')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewVariantBaseValueMissingPending'])});
 const tampered=JSON.parse(JSON.stringify(r));
 delete tampered.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name).metadata.homebrewVariantReview.pendingExpressions;
 expect(()=>assembleReviewConversion(plan,[tampered],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 const known=run({...base,value:100},template).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name);
 expect(known.id).toBe(item.id);expect(known.payload.cost).toEqual({amount:5,unit:'GP'});
 expect(known.metadata.homebrewVariantReview.pendingExpressions).toBeUndefined();
 for(const b of [{...base,value:null},{...base,value:'varies'}]){
  expect(run(b,template).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unsupportedVariantTransform'})]));
 }
 const unsupported={...template,inherits:{...template.inherits,valueExpression:'[[baseItem.value]] / 2'}};
 const blocked=run(base,unsupported).r.result;
 expect(blocked.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unsupportedVariantTransform'})]));
 expect(blocked.variantTransformDiagnostics).toEqual({valueExpressionUnsupported:1});
 expect(blocked.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'magicvariant',code:'homebrewVariantBlockTransformPending'}),expect.objectContaining({kind:'magicvariant',code:'homebrewVariantNoMaterializedBase'})]));
 const both={...template,inherits:{...template.inherits,weightExpression:'[[baseItem.weight]] * 1.5'}};
 const dual=run(base,both),dualResult=assembleReviewConversion(dual.plan,[dual.r],stageImportV3);
 const dualItem=dualResult.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name);
 expect(dualItem.id).toBe(item.id);
 expect(dualItem.payload.cost).toBeUndefined();expect(dualItem.payload.weight).toBeUndefined();
 expect(dualItem.metadata.homebrewVariantReview.pendingExpressions).toEqual([
  {field:'value',expression:template.inherits.valueExpression,missingOperand:'baseItem.value',status:'review-required'},
  {field:'weight',expression:both.inherits.weightExpression,missingOperand:'baseItem.weight',status:'review-required'}
 ]);
 expect(dualResult.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='magicvariant').diagnostics).toEqual(expect.arrayContaining(['homebrewVariantBaseValueMissingPending','homebrewVariantBaseWeightMissingPending']));
 const mixed=run({...base,value:100},both).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name);
 expect(mixed.payload.cost).toEqual({amount:5,unit:'GP'});expect(mixed.payload.weight).toBeUndefined();
 expect(mixed.metadata.homebrewVariantReview.pendingExpressions).toHaveLength(1);
 const complete=run({...base,value:100,weight:2},both).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name);
 expect(complete.id).toBe(item.id);expect(complete.payload.weight).toBe(3);
 expect(complete.metadata.homebrewVariantReview.pendingExpressions).toBeUndefined();
 const invalidWeight=run({...base,value:100,weight:null},both).r.result;
 expect(invalidWeight.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unsupportedVariantTransform'})]));
 expect(invalidWeight.variantTransformDiagnostics).toEqual({weightOperandInvalid:1});
 const fake=JSON.parse(JSON.stringify(dual.r));
 fake.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name).payload.weight=0;
 expect(()=>assembleReviewConversion(dual.plan,[fake],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 // Constants do not require the absent base operand.
 const fixed={...template,inherits:{...template.inherits,valueExpression:'125',weightExpression:'1.5'}};
 const fixedRun=run(base,fixed),fixedResult=assembleReviewConversion(fixedRun.plan,[fixedRun.r],stageImportV3);
 const fixedItem=fixedResult.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name);
 expect(fixedItem.id).toBe(item.id);
 expect(fixedItem.payload.cost).toEqual({amount:125,unit:'CP'});
 expect(fixedItem.payload.weight).toBe(1.5);
 expect(fixedItem.metadata.homebrewVariantReview.pendingExpressions).toBeUndefined();
 const fixedKnown=run({...base,value:400,weight:12},fixed).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name);
 expect(fixedKnown.payload.cost).toEqual(fixedItem.payload.cost);
 expect(fixedKnown.payload.weight).toBe(fixedItem.payload.weight);
 const forged=JSON.parse(JSON.stringify(fixedRun.r));
 forged.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===item.name).payload.cost={amount:0,unit:'GP'};
 expect(()=>assembleReviewConversion(fixedRun.plan,[forged],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 for(const valueExpression of ['-1','1d6','1+2','1e3','1.5','9007199254740992']){
  const bad={...template,inherits:{...template.inherits,valueExpression}};
  expect(run(base,bad).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unsupportedVariantTransform'})]));
 }
 const conflict={...fixed,inherits:{...fixed.inherits,value:10}};
 expect(run(base,conflict).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unsupportedVariantTransform'})]));
});

test('retains an independently declared spell without components in V3 only',()=>{
 const f=fixture(),baseRow=f.body.rows[0];
 const spell={name:'Fixture Undeclared Components',source:'FIX',level:1,school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},duration:[{type:'instant'}],entries:['Fixture.']};
 const run=(raw:any)=>{
  f.brewData[path].spell=[raw];
  const body={...f.body,rows:[...f.body.rows,{...baseRow,kind:'spell',index:0,valueFingerprint:digest(raw)}]},plan={...body,fingerprint:digest(body)};
  return {plan,r:collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3)};
 };
 const {plan,r}=run(spell),result=assembleReviewConversion(plan,[r],stageImportV3);
 const pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.name===spell.name)),item=pack.items.find((i:any)=>i.name===spell.name);
 expect(item.payload.components).toBeUndefined();
 expect(item.payload.mechanics.upstreamSpell.components).toBeUndefined();
 expect(item.payload.mechanics.upstreamSpellRecord).toEqual(spell);
 expect(item.metadata.homebrewSpellComponentsReview).toMatchObject({observation:'componentsNotDeclared',inputFingerprint:digest(spell),runtimeEligible:false});
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='spell')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewSpellComponentsReviewPending','homebrewSpellAccessReviewPending'])});
 const staged=stageImportV3({...pack,items:[item]});
 expect(staged).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_COMPONENTS_REVIEW_REQUIRED'}),expect.objectContaining({code:'V3_HOMEBREW_UNLISTED_CLASS_REVIEW_REQUIRED'})])});
 const fake=JSON.parse(JSON.stringify({...pack,items:[item]}));
 fake.items[0].payload.components={verbal:false,somatic:false,material:false};
 expect(stageImportV3(fake)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_COMPONENTS_EVIDENCE_REQUIRED'})])});
 for(const fabricate of [false,true]){
  const stripped=JSON.parse(JSON.stringify({...pack,items:[item]})),i=stripped.items[0];
  delete i.metadata.homebrewSpellComponentsReview;
  i.metadata.reviewCodes=i.metadata.reviewCodes.filter((c:string)=>c!=='homebrewSpellComponentsReviewPending');
  if(fabricate)i.payload.components={verbal:false,somatic:false,material:false};
  expect(stageImportV3(stripped)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_COMPONENTS_EVIDENCE_REQUIRED'})])});
 }
 const stale=JSON.parse(JSON.stringify(r));
 stale.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===spell.name).metadata.homebrewSpellComponentsReview.inputFingerprint='f'.repeat(64);
 expect(()=>assembleReviewConversion(plan,[stale],stageImportV3)).toThrow('functionalHomebrewSpellComponentsEvidenceMismatch');
 for(const components of [null,[],false,'none']){
  expect(run({...spell,components}).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'invalidComponents'})]));
 }
 const explicit=run({...spell,components:{}}).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===spell.name);
 expect(explicit.id).toBe(item.id);expect(explicit.payload.components).toEqual({verbal:false,somatic:false,material:false});
 expect(explicit.metadata.homebrewSpellComponentsReview).toBeUndefined();
});

test('retains exact exceptional creature scores and variable size without gameplay defaults',()=>{
 const f=fixture(),base=f.body.rows[0];
 const monster={name:'Fixture Exceptional Creature',source:'FIX',size:['M'],type:'beast',ac:[13],hp:{average:11,formula:'2d8 + 2'},speed:{walk:30},str:12,dex:14,con:12,int:3,wis:10,cha:5};
 const run=(raw:any)=>{
  f.brewData[path].monster=[raw];
  const body={...f.body,rows:[...f.body.rows,{...base,kind:'monster',index:0,valueFingerprint:digest(raw)}]},plan={...body,fingerprint:digest(body)};
  const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
  return {plan,r};
 };
 const raw={...monster,size:['M','V'],str:35,cha:null},first=run(raw),result=assembleReviewConversion(first.plan,[first.r],stageImportV3);
 const pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.name===monster.name)),item=pack.items.find((i:any)=>i.name===monster.name);
 expect(item.payload.size).toEqual(['Medium','Varies']);
 expect(item.payload.abilityScores).toBeUndefined();
 expect(item.payload.mechanics.upstreamCreature).toEqual(raw);
 expect(item.metadata.homebrewCreatureExceptionalStatsReview).toEqual({abilityScores:[{field:'str',reason:'outsideSupportedScoreDomain'},{field:'cha',reason:'explicitNull'}],variableSize:true,activation:'review-required',runtimeEligible:false,inputFingerprint:digest(raw)});
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='monster')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewCreatureAbilityScoreReviewPending','homebrewCreatureVariableSizeReviewPending','homebrewCreatureSemanticsReviewPending'])});
 const staged=stageImportV3({...pack,items:[item]});
 expect(staged).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CREATURE_STATS_REVIEW_REQUIRED'})])});
 for(const mutate of [(i:any)=>{i.payload.abilityScores={STR:30};},(i:any)=>{i.payload.size='Medium';},(i:any)=>{delete i.metadata.homebrewCreatureExceptionalStatsReview;}]){
  const fake=JSON.parse(JSON.stringify({...pack,items:[item]}));mutate(fake.items[0]);
  expect(stageImportV3(fake)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CREATURE_STATS_EVIDENCE_REQUIRED'})])});
 }
 const stale=JSON.parse(JSON.stringify(first.r));
 stale.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id).metadata.homebrewCreatureExceptionalStatsReview.inputFingerprint='f'.repeat(64);
 expect(()=>assembleReviewConversion(first.plan,[stale],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 const scoresOnly=run({...monster,str:0}).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===monster.name);
 expect(scoresOnly.id).toBe(item.id);expect(scoresOnly.payload.size).toBe('Medium');expect(scoresOnly.payload.abilityScores).toBeUndefined();
 const sizeOnly=run({...monster,size:['V']}).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===monster.name);
 expect(sizeOnly.payload.size).toBe('Varies');expect(sizeOnly.payload.abilityScores.STR).toBe(12);
 const normal=run(monster).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===monster.name);
 expect(normal.id).toBe(item.id);expect(normal.metadata.homebrewCreatureExceptionalStatsReview).toBeUndefined();
 for(const malformed of [{...monster,size:['V','X']},{...monster,str:'35'},{...monster,str:35,dex:[]}]){
  const blocked=run(malformed).r.result;
  expect(blocked.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name===monster.name)).toBe(false);
 }
});

test('retains direct mundane weapons with unresolved damage without inventing a damage formula',()=>{
 const f=fixture(),baseRow=f.body.rows[0],type={abbreviation:'M',source:'PHB',name:'Melee Weapon'};
 f.main.readJson('data/items-base.json').itemType=[type];
 const typeRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(type)};
 const base={name:'Fixture Weapon',source:'FIX',type:'M',rarity:'none',weapon:true,weaponCategory:'martial'};
 const template={name:'Fixture Treatment',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'none',namePrefix:'Treated ',entries:['Fixture.']}};
 const run=(raw:any,withVariant=false)=>{
  f.brewData[path].baseitem=[raw];f.brewData[path].magicvariant=withVariant?[template]:[];
  const rows=[...f.body.rows,typeRow,{...baseRow,kind:'baseitem',index:0,valueFingerprint:digest(raw)},...(withVariant?[{...baseRow,kind:'magicvariant',index:0,valueFingerprint:digest(template)}]:[])];
  const body={...f.body,rows},plan={...body,fingerprint:digest(body)};
  const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};
 };
 const first=run(base,true),result=assembleReviewConversion(first.plan,[first.r],stageImportV3),pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.name===base.name)),item=pack.items.find((i:any)=>i.name===base.name);
 expect(item.payload.damageMode).toBe('unresolved');
 expect(item.payload.damageFormula).toBeUndefined();expect(item.payload.damageType).toBeUndefined();
 expect(item.payload.mechanics.upstreamItem).toEqual(base);
 expect(item.metadata.homebrewWeaponDamageReview).toEqual({issues:[{field:'dmg1',reason:'notDeclared'},{field:'dmgType',reason:'notDeclared'}],inputFingerprint:digest(base),activation:'review-required',runtimeEligible:false});
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='baseitem')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewWeaponDamageReviewPending'])});
 expect(result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name==='Treated Fixture Weapon')).toBe(false);
 expect(stageImportV3({...pack,items:[item]})).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_WEAPON_DAMAGE_REVIEW_REQUIRED'})])});
 const forged=JSON.parse(JSON.stringify({...pack,items:[item]}));forged.items[0].metadata.homebrewWeaponDamageReview.issues=[];
 expect(stageImportV3(forged)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_WEAPON_DAMAGE_EVIDENCE_REQUIRED'})])});
 const stale=JSON.parse(JSON.stringify(first.r));stale.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===base.name).metadata.homebrewWeaponDamageReview.inputFingerprint='f'.repeat(64);
 expect(()=>assembleReviewConversion(first.plan,[stale],stageImportV3)).toThrow('functionalHomebrewWeaponDamageEvidenceMismatch');
 for(const raw of [{...base,dmg1:'2d6+1',dmgType:'S'},{...base,dmg1:'1d8',dmgType:'Custom'},{...base,dmg1:0,dmgType:null}]){
  const i=run(raw).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===base.name);
  expect(i.id).toBe(item.id);expect(i.payload.damageMode).toBe('unresolved');expect(i.payload.damageFormula).toBeUndefined();
 }
 const normal=run({...base,dmg1:'1d8',dmgType:'S'}).r.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===base.name);
 expect(normal.id).toBe(item.id);expect(normal.payload.damageFormula).toBe('1d8 + STR');expect(normal.metadata.homebrewWeaponDamageReview).toBeUndefined();
 expect(run({...base,dmg1:{special:'Fixture'},dmgType:'S'}).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'weaponDamageUnresolved'})]));
});

test('qualifies a unique same-file legacy item type without load-order aliases',()=>{
 const f=fixture(),base=f.body.rows[0],definition={name:'Legacy Custom Category',abbreviation:'LEGACY',source:'FIX',entries:['Fixture.']};
 const gear={name:'Legacy Gear',source:'FIX',rarity:'none',type:'LEGACY',value:150};
 f.brewData[path].itemType=[definition];f.brewData[path].item=[gear];
 const rows=[...f.body.rows,{...base,kind:'itemType',valueFingerprint:digest(definition)},{...base,kind:'item',valueFingerprint:digest(gear)}];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)};return {plan,r:collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3)};};
 const first=run(rows),result=assembleReviewConversion(first.plan,[first.r],stageImportV3),item=result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name===gear.name);
 expect(item.payload).toMatchObject({equipmentCategory:definition.name,mechanics:{upstreamItem:gear,typeReference:{uid:'LEGACY',resolved:true}}});
 expect(item.metadata.homebrewCustomItemTypeReview).toMatchObject({uid:'LEGACY',uidBasis:'uniqueSameFileLegacyAbbreviation',definition:{value:definition},runtimeEligible:false});
 const {indexLegacyTypeDefinitions,verifyCustomItemTypeOutput}=require('../../scripts/5etools/functional-homebrew-custom-item-types');
 const coord=(r:any)=>JSON.stringify([r.origin,r.path,r.kind,r.index]),index=(rs:any[])=>new Map(rs.map(r=>[coord(r),r]));
 const bound=index(rows);
 expect(verifyCustomItemTypeOutput(rows.at(-1),item,bound,null,indexLegacyTypeDefinitions(bound,{main:f.main,homebrew:f.brew}))).toBe(true);
 const forged=JSON.parse(JSON.stringify(first.r));delete forged.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id).metadata.homebrewCustomItemTypeReview.uidBasis;
 expect(()=>assembleReviewConversion(first.plan,[forged],stageImportV3)).toThrow('functionalHomebrewCustomItemTypeEvidenceMismatch');
 const rejected=(rs:any[])=>expect(run(rs).r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name===gear.name)).toBe(false);
 rejected(rows.map(r=>r.kind==='itemType'?{...r,disposition:'excluded'}:r));
 const duplicate={...definition,source:'NO',name:'Competing Category'};
 f.brewData[path].itemType.push(duplicate);
 const collision=[...rows,{...base,kind:'itemType',index:1,sourceId:JSON.stringify(['homebrew','NO']),disposition:'excluded',valueFingerprint:digest(duplicate),homebrewReview:undefined}];
 rejected(collision);
 const collided=index(collision);
 expect(verifyCustomItemTypeOutput(rows.at(-1),item,collided,null,indexLegacyTypeDefinitions(collided,{main:f.main,homebrew:f.brew}))).toBe(false);
});

test('retains a locally declared custom spell school without mapping it to an official school',()=>{
 const f=fixture(),definition={full:'Fixture School',short:'Fix.'},meta={sources:[{json:'FIX',full:'Fixture'}],edition:'classic',spellSchools:{FIXS:definition}};
 f.brewData[path]._meta=meta;
 const binding={...f.body.rows[0].homebrewReview,fileMetadataFingerprint:digest(meta)};
 const spell={name:'Fixture Custom School Spell',source:'FIX',level:1,school:'FIXS',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true},duration:[{type:'instant'}],entries:['Fixture.']};
 f.brewData[path].spell=[spell];
 const row={...f.body.rows[0],kind:'spell',valueFingerprint:digest(spell),homebrewReview:binding};
 const metadataRow={...row,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',attribution:'uniqueIndexedFile',valueFingerprint:digest(meta)};
 const rows=[...f.body.rows.map(r=>r.homebrewReview?{...r,homebrewReview:binding}:r),row,metadataRow];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)};return {plan,r:collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3)};};
 const first=run(rows),result=assembleReviewConversion(first.plan,[first.r],stageImportV3),pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.name===spell.name)),item=pack.items.find((i:any)=>i.name===spell.name);
 expect(item.payload.school).toBeUndefined();
 expect(item.payload.mechanics.upstreamSpellRecord).toEqual(spell);
 expect(item.metadata.homebrewSpellCustomSchoolReview).toMatchObject({code:'FIXS',definition,inputFingerprint:digest(spell),metadata:{inputFingerprint:digest(meta)},runtimeEligible:false});
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='spell')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewSpellCustomSchoolReviewPending'])});
 expect(stageImportV3({...pack,items:[item]})).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CUSTOM_SCHOOL_REVIEW_REQUIRED'})])});
 const forged=JSON.parse(JSON.stringify({...pack,items:[item]}));forged.items[0].payload.school='Evocation';
 expect(stageImportV3(forged)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CUSTOM_SCHOOL_EVIDENCE_REQUIRED'})])});
 for(const fabricate of [false,true]){
  const stripped=JSON.parse(JSON.stringify({...pack,items:[item]})),i=stripped.items[0];
  delete i.metadata.homebrewSpellCustomSchoolReview;
  i.metadata.reviewCodes=i.metadata.reviewCodes.filter((c:string)=>c!=='homebrewSpellCustomSchoolReviewPending');
  if(fabricate)i.payload.school='Evocation';
  expect(stageImportV3(stripped)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CUSTOM_SCHOOL_EVIDENCE_REQUIRED'})])});
 }
 const stale=JSON.parse(JSON.stringify(first.r));stale.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id).metadata.homebrewSpellCustomSchoolReview.definition.full='Forged';
 expect(()=>assembleReviewConversion(first.plan,[stale],stageImportV3)).toThrow('functionalHomebrewCustomSchoolEvidenceMismatch');
 expect(run(rows.map(r=>r.kind==='_meta'?{...r,disposition:'excluded'}:r)).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unknownSchool'}),expect.objectContaining({code:'homebrewSpellSchoolMetadataBindingPending'})]));
 const {inspectSchoolDeclaration,schoolEvidence}=require('../../scripts/5etools/functional-homebrew-custom-spell-school');
 const index=new Map(rows.map(r=>[JSON.stringify([r.origin,r.path,r.kind,r.index]),r]));
 expect(inspectSchoolDeclaration(spell,row,meta,index)).toEqual({evidence:schoolEvidence(spell,row,meta,index)});
 expect(inspectSchoolDeclaration({...spell,school:'!'},row,meta,index).reason).toBe('homebrewSpellSchoolCodeShapePending');
 expect(inspectSchoolDeclaration(spell,{...row,valueFingerprint:'stale'},meta,index).reason).toBe('homebrewSpellSchoolDirectBindingPending');
 expect(inspectSchoolDeclaration(spell,row,{...meta,sources:[]},index).reason).toBe('homebrewSpellSchoolMetadataScopePending');
 expect(inspectSchoolDeclaration(spell,row,{...meta,spellSchools:{}},index).reason).toBe('homebrewSpellSchoolLocalDefinitionPending');
 expect(inspectSchoolDeclaration(spell,row,{...meta,spellSchools:{FIXS:{full:'Fixture'}}},index).reason).toBe('homebrewSpellSchoolDefinitionShapePending');
 expect(inspectSchoolDeclaration(spell,row,meta,new Map()).reason).toBe('homebrewSpellSchoolMetadataBindingPending');
});

test('retains locally bound custom currency as V3 evidence without official coin prices',()=>{
 const f=fixture(),table=[{coin:'fixtureToken',mult:1},{coin:'fixtureCredit',mult:0.01,isFallback:true}],meta={sources:[{json:'FIX',full:'Fixture'}],edition:'classic',currencyConversions:{FIXC:table}};
 f.brewData[path]._meta=meta;
 const binding={...f.body.rows[0].homebrewReview,fileMetadataFingerprint:digest(meta)},raw={name:'Fixture Currency Gear',source:'FIX',rarity:'none',type:'G',value:125,currencyConversion:'FIXC',entries:['Fixture.']};
 f.brewData[path].item=[raw];
 const row={...f.body.rows[0],kind:'item',valueFingerprint:digest(raw),homebrewReview:binding};
 const metadataRow={...row,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',attribution:'uniqueIndexedFile',valueFingerprint:digest(meta)};
 // The converter consumes only Main definitions explicitly included in the plan.
 const definition=f.main.readJson('data/items-base.json').itemType[0];
 const typeRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(definition)};
 const rows=[...f.body.rows.map(r=>r.homebrewReview?{...r,homebrewReview:binding}:r),typeRow,row,metadataRow];
 const run=(rs:any[])=>{const body={...f.body,rows:rs},plan={...body,fingerprint:digest(body)};return {plan,r:collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3)};};
 const first=run(rows);
 expect(first.r.result.diagnostics.filter((d:any)=>d.kind==='item'&&d.index===0).map((d:any)=>d.code)).toContain('homebrewCustomCurrencyReviewPending');
 expect(first.r.result.packs.flatMap((p:any)=>p.items).map((i:any)=>i.name)).toContain(raw.name);
 const result=assembleReviewConversion(first.plan,[first.r],stageImportV3),pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.name===raw.name));
 expect(pack).toBeDefined();
 const item=pack.items.find((i:any)=>i.name===raw.name);
 expect(item.payload.cost).toBeUndefined();
 expect(item.payload.mechanics.upstreamItem).toEqual(raw);
 expect(item.metadata.homebrewCustomCurrencyReview).toMatchObject({currencyId:'FIXC',table,inputFingerprint:digest(raw),costConversionAuthorized:false,runtimeEligible:false});
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='item')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewCustomCurrencyReviewPending'])});
 expect(stageImportV3({...pack,items:[item]})).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CURRENCY_REVIEW_REQUIRED'})])});
 for(const fabricate of [false,true]){
  const stripped=JSON.parse(JSON.stringify({...pack,items:[item]})),i=stripped.items[0];
  delete i.metadata.homebrewCustomCurrencyReview;i.metadata.reviewCodes=i.metadata.reviewCodes.filter((c:string)=>c!=='homebrewCustomCurrencyReviewPending');
  if(fabricate)i.payload.cost={amount:125,unit:'CP'};
  expect(stageImportV3(stripped)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CURRENCY_EVIDENCE_REQUIRED'})])});
 }
 const stale=JSON.parse(JSON.stringify(first.r));stale.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id).metadata.homebrewCustomCurrencyReview.table[0].mult=10;
 expect(()=>assembleReviewConversion(first.plan,[stale],stageImportV3)).toThrow('functionalHomebrewCurrencyEvidenceMismatch');
 const excluded=run(rows.map(r=>r.kind==='_meta'?{...r,disposition:'excluded'}:r));
 expect(excluded.r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewCurrencyConversionPending'}),expect.objectContaining({code:'homebrewCurrencyMetadataBindingPending'})]));
 expect(excluded.r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name===raw.name)).toBe(false);
 const {inspectCurrencyDeclaration,currencyEvidence}=require('../../scripts/5etools/functional-homebrew-custom-currency');
 const index=new Map(rows.map(r=>[JSON.stringify([r.origin,r.path,r.kind,r.index]),r]));
 expect(inspectCurrencyDeclaration(raw,row,meta,index)).toEqual({evidence:currencyEvidence(raw,row,meta,index)});
 const check=(e:any,m:any,reason:string,boundRow:any={...row,valueFingerprint:digest(e)},boundRows=index)=>{
  expect(inspectCurrencyDeclaration(e,boundRow,m,boundRows)).toEqual({reason});
  expect(currencyEvidence(e,boundRow,m,boundRows)).toBeNull();
 };
 check({...raw,currencyConversion:' '},meta,'homebrewCurrencyKeyShapePending');
 check(raw,meta,'homebrewCurrencyDirectBindingPending',{...row,valueFingerprint:'stale'});
 check({...raw,weapon:true},meta,'homebrewCurrencyEquipmentKindPending');
 check(raw,{...meta,sources:[]},'homebrewCurrencyMetadataScopePending');
 check(raw,{...meta,currencyConversions:{}},'homebrewCurrencyLocalDefinitionPending');
 check(raw,{...meta,currencyConversions:{FIXC:[{coin:'PRIVATE_COIN',mult:0}]}},'homebrewCurrencyTableShapePending');
 check(raw,{...meta,currencyConversions:{FIXC:[{coin:'PRIVATE_COIN',mult:1},{coin:'private_coin',mult:2}]}},'homebrewCurrencyDuplicateCoinPending');
 check(raw,{...meta,currencyConversions:{FIXC:[{coin:'first',mult:1,isFallback:true},{coin:'second',mult:2,isFallback:true}]}},'homebrewCurrencyFallbackAmbiguousPending');
 check(raw,meta,'homebrewCurrencyMetadataBindingPending',row,new Map());
 // An ordinary undeclared currency remains blocked, never a CP cost.
 const blockedRaw={...raw,currencyConversion:'PRIVATE_CURRENCY'};
 f.brewData[path].item=[blockedRaw];
 const blocked=run(rows.map(r=>r===row?{...r,valueFingerprint:digest(blockedRaw)}:r));
 expect(blocked.r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'item',code:'homebrewCurrencyConversionPending'}),expect.objectContaining({kind:'item',code:'homebrewCurrencyLocalDefinitionPending'})]));
 expect(JSON.stringify(blocked.r.result.diagnostics)).not.toContain('PRIVATE_CURRENCY');
 expect(blocked.r.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name===raw.name)).toBe(false);
});

test('retains a bound custom school code without inventing a missing local definition',()=>{
 const f=fixture(),spell={name:'Fixture Unbound School',source:'FIX',level:1,school:'UNBOUND',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true},duration:[{type:'instant'}],entries:['Fixture.']};
 f.brewData[path].spell=[spell];
 const run=(meta:any,excludeMeta=false)=>{
  f.brewData[path]._meta=meta;
  const binding={...f.body.rows[0].homebrewReview,fileMetadataFingerprint:digest(meta)};
  const row={...f.body.rows[0],kind:'spell',valueFingerprint:digest(spell),homebrewReview:binding};
  const metadataRow={...row,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',attribution:'uniqueIndexedFile',valueFingerprint:digest(meta),disposition:excludeMeta?'excluded':'included'};
  const body={...f.body,rows:[...f.body.rows.map(r=>r.homebrewReview?{...r,homebrewReview:binding}:r),row,metadataRow]},plan={...body,fingerprint:digest(body)};
  return {plan,r:collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3)};
 };
 const meta={sources:[{json:'FIX',full:'Fixture'}],edition:'classic'};
 const first=run(meta);
 expect(first.r.result.packs.flatMap((p:any)=>p.items).map((i:any)=>i.name)).toContain(spell.name);
 const result=assembleReviewConversion(first.plan,[first.r],stageImportV3),pack=result.packs.find((p:any)=>p.items.some((i:any)=>i.name===spell.name));
 expect(pack).toBeDefined();
 const item=pack.items.find((i:any)=>i.name===spell.name);
 expect(item.payload.school).toBeUndefined();
 expect(item.payload.mechanics.upstreamSpellRecord).toEqual(spell);
 expect(item.metadata.homebrewSpellCustomSchoolReview).toMatchObject({status:'localCustomSchoolDefinitionNotObserved',code:'UNBOUND',definitionScope:'localFileOnly',schoolIdentityEstablished:false,inputFingerprint:digest(spell),metadata:{inputFingerprint:digest(meta)},runtimeEligible:false});
 expect(item.metadata.homebrewSpellCustomSchoolReview.definition).toBeUndefined();
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='spell')).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining(['homebrewSpellCustomSchoolReviewPending','homebrewSpellSchoolDefinitionNotObservedReviewPending'])});
 expect(stageImportV3({...pack,items:[item]})).toMatchObject({ok:true,projectionExcludedIds:[item.id],issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CUSTOM_SCHOOL_REVIEW_REQUIRED'})])});
 for(const mutate of [
  (i:any)=>{delete i.metadata.homebrewSpellCustomSchoolReview;i.metadata.reviewCodes=i.metadata.reviewCodes.filter((c:string)=>c!=='homebrewSpellCustomSchoolReviewPending');i.payload.school='Evocation';},
  (i:any)=>{i.metadata.homebrewSpellCustomSchoolReview.definition={full:'Invented',short:'I'};},
  (i:any)=>{i.metadata.homebrewSpellCustomSchoolReview.schoolIdentityEstablished=true;},
  (i:any)=>{i.metadata.homebrewSpellCustomSchoolReview.metadata.value.spellSchools={UNBOUND:{full:'Invented',short:'I'}};}
 ]){
  const forged=JSON.parse(JSON.stringify({...pack,items:[item]}));mutate(forged.items[0]);
  expect(stageImportV3(forged)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'V3_HOMEBREW_CUSTOM_SCHOOL_EVIDENCE_REQUIRED'})])});
 }
 const stale=JSON.parse(JSON.stringify(first.r));stale.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id).metadata.homebrewSpellCustomSchoolReview.metadata.inputFingerprint='f'.repeat(64);
 expect(()=>assembleReviewConversion(first.plan,[stale],stageImportV3)).toThrow('functionalHomebrewCustomSchoolEvidenceMismatch');
 expect(run(meta,true).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewSpellSchoolMetadataBindingPending'})]));
 expect(run({...meta,spellSchools:null}).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'unknownSchool'})]));
 expect(run({...meta,spellSchools:{UNBOUND:{full:'Malformed'}}}).r.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewSpellSchoolDefinitionShapePending'})]));
});

test('reports bounded item block shapes without changing conversion or blocked accounting',()=>{
 const f=fixture(),base=f.body.rows[0];
 const cases:[Record<string,any>,string,string][]=[
  [{rarity:'none'},'homebrewItemTypePending','homebrewItemTypeShapeMissing'],
  [{rarity:'none',type:42},'homebrewItemTypePending','homebrewItemTypeShapeNonString'],
  [{rarity:'none',type:'  '},'homebrewItemTypePending','homebrewItemTypeShapeBlank'],
  [{rarity:'none',type:'G|PHB|EXTRA'},'homebrewItemTypePending','homebrewItemTypeShapeExtraSegments'],
  [{rarity:'none',type:'G| '},'homebrewItemTypePending','homebrewItemTypeShapeBlankSegment'],
  [{rarity:'none',type:'CUSTOM'},'homebrewItemTypePending','homebrewItemTypeShapeUnqualified'],
  [{rarity:'none',type:'CUSTOM|FIX'},'homebrewItemTypePending','homebrewItemTypeShapeQualified'],
  [{type:'G'},'homebrewItemClassificationPending','homebrewItemClassificationShapeRarityMissing'],
  [{rarity:42,type:'G'},'homebrewItemClassificationPending','homebrewItemClassificationShapeRarityNonString'],
  [{rarity:' ',type:'G'},'homebrewItemClassificationPending','homebrewItemClassificationShapeRarityBlank'],
  [{rarity:'unknown',type:'CUSTOM'},'homebrewItemClassificationPending','homebrewItemClassificationShapeUnknownTypeUnresolved'],
  [{rarity:'unknown',type:'G',wondrous:true},'homebrewItemClassificationPending','homebrewItemClassificationShapeUnknownMagicEvidence'],
  [{rarity:'unknown',type:'G',mundane:false},'homebrewItemClassificationPending','homebrewItemClassificationShapeUnknownExplicitNonMundane'],
  [{rarity:'PRIVATE_UNKNOWN_LABEL',type:'G'},'homebrewItemClassificationPending','homebrewItemClassificationShapeOtherRarity'],
  [{rarity:'none',weapon:true,dmg1:'1d8'},'homebrewItemTypePending','homebrewItemTypeShapeMissing'],
  [{rarity:'none',armor:true,ac:14},'homebrewItemTypePending','homebrewItemTypeShapeMissing'],
  [{rarity:'unknown',type:'PRIVATE_CUSTOM|FIX',baseItem:'PRIVATE_BASE'},'homebrewItemClassificationPending','homebrewItemClassificationShapeUnknownTypeUnresolved'],
  [{rarity:'unknown',weaponCategory:'simple'},'homebrewItemClassificationPending','homebrewItemClassificationShapeUnknownTypeUnresolved']
 ];
 const values=cases.map(([e],index)=>({...e,name:'Blocked '+index,source:'FIX'}));
 const accepted={name:'Accepted Equipment',source:'FIX',rarity:'none',type:'G|PHB',value:150};
 f.brewData[path].item=[...values,accepted];
 // The converter only consumes definitions explicitly selected by the plan.
 const definition=f.main.readJson('data/items-base.json').itemType[0];
 const mainRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main',definition.source]),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(definition)};
 const body={...f.body,rows:[...f.body.rows,mainRow,...f.brewData[path].item.map((e:any,index:number)=>({...base,kind:'item',index,valueFingerprint:digest(e)}))]},plan={...body,fingerprint:digest(body)};
 const before=JSON.stringify(f.brewData),r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);
 for(const [index,[,primary,shape]] of cases.entries()){
  const codes=r.result.diagnostics.filter((d:any)=>d.kind==='item'&&d.index===index).map((d:any)=>d.code);
  expect(codes).toContain(primary);
  expect(codes.filter((code:string)=>/^homebrewItem(?:Type|Classification)Shape/.test(code))).toEqual([shape]);
 }
 const context=(index:number)=>r.result.diagnostics.filter((d:any)=>d.kind==='item'&&d.index===index&&/^homebrewItem(?:MissingTypeEvidence|UnknownType(?:Context|Evidence))/.test(d.code)).map((d:any)=>d.code).sort();
 expect(context(0)).toEqual(['homebrewItemMissingTypeEvidenceNoTruePhysicalFlag']);
 expect(context(1)).toEqual([]);
 expect(context(10)).toEqual(['homebrewItemUnknownTypeContextUnqualified','homebrewItemUnknownTypeEvidenceNoTruePhysicalFlag']);
 expect(context(14)).toEqual(['homebrewItemMissingTypeEvidenceWeaponFields','homebrewItemMissingTypeEvidenceWeaponFlag']);
 expect(context(15)).toEqual(['homebrewItemMissingTypeEvidenceACField','homebrewItemMissingTypeEvidenceArmorFlag']);
 expect(context(16)).toEqual(['homebrewItemUnknownTypeContextQualified','homebrewItemUnknownTypeEvidenceBaseItemField','homebrewItemUnknownTypeEvidenceNoTruePhysicalFlag']);
 expect(context(17)).toEqual(['homebrewItemUnknownTypeContextMissing','homebrewItemUnknownTypeEvidenceNoTruePhysicalFlag','homebrewItemUnknownTypeEvidenceWeaponFields']);
 expect(JSON.stringify(r.result.diagnostics)).not.toContain('PRIVATE_CUSTOM');
 expect(JSON.stringify(r.result.diagnostics)).not.toContain('PRIVATE_BASE');
 const items=r.result.packs.flatMap((p:any)=>p.items);
 expect(items.filter((i:any)=>i.kind==='equipment').map((i:any)=>i.name)).toEqual([accepted.name]);
 expect(items.some((i:any)=>values.some(e=>e.name===i.name))).toBe(false);
 expect(r.result.counts.blocked).toBe(cases.length+1); // pre-existing unapproved feat
 expect(JSON.stringify(r.result.diagnostics)).not.toContain('PRIVATE_UNKNOWN_LABEL');
 expect(assembleReviewConversion(plan,[r],stageImportV3).manifest.counts.validationBlocked).toBe(0);
 expect(JSON.stringify(f.brewData)).toBe(before);
 const {itemClassificationShape}=require('../../scripts/5etools/functional-homebrew-item-block-shapes');
 expect(itemClassificationShape({rarity:'rare'},{kind:'baseitem',knownType:false,magicEvidence:false,magical:true})).toBe('homebrewItemClassificationShapeMagicalNonItem');
});

test('retains explicit magical baseitem identity without establishing mundane variant eligibility',()=>{
 const f=fixture(),base=f.body.rows[0];
 const type={abbreviation:'M',source:'PHB',name:'Melee Weapon'};
 f.main.readJson('data/items-base.json').itemType=[type];
 const common={source:'FIX',type:'M',weapon:true,weaponCategory:'martial',dmg1:'1d8',dmgType:'S',value:100};
 const values=[{...common,name:'Rare Physical Base',rarity:'rare'},{...common,name:'Mundane Physical Base',rarity:'none'},
  {...common,name:'Basic Category',rarity:'rare',_category:'Basic'},{...common,name:'Conflicting Mundane',rarity:'rare',mundane:true},
  {...common,name:'Implicit Magic',wondrous:true},{...common,name:'Explicit Nonmagic',rarity:'rare',magic:false}];
 const template={name:'Fixture Variant',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'rare',namePrefix:'Enhanced ',entries:['Fixture.']}};
 f.brewData[path].baseitem=values;f.brewData[path].magicvariant=[template];
 const ordinary={...common,name:'Ordinary Magic',rarity:'rare'};f.brewData[path].item=[ordinary];
 const typeRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(type)};
 const rows=[...f.body.rows,typeRow,...values.map((e,index)=>({...base,kind:'baseitem',index,valueFingerprint:digest(e)})),{...base,kind:'item',index:0,valueFingerprint:digest(ordinary)},{...base,kind:'magicvariant',index:0,valueFingerprint:digest(template)}];
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)},before=JSON.stringify(f.brewData);
 const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[r],stageImportV3);
 const items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name),i=find(values[0].name);
 const {identity}=require('../../scripts/5etools/resolver'),{physicalCandidateId}=require('../../scripts/5etools/homebrew-policy');
 const {verifyMagicalBaseItem,marker}=require('../../scripts/5etools/functional-homebrew-magical-baseitem');
 const row=rows.find(v=>v.kind==='baseitem'&&v.index===0);
 expect(i).toMatchObject({id:physicalCandidateId({kind:'baseitem',key:identity('baseitem',values[0])}),kind:'magicItem',payload:{rarity:'rare',mechanics:{upstreamItem:values[0]}},metadata:{homebrewMagicalBaseItemReview:{basis:'explicitMagicalRarityInPhysicalBaseItem',physicalKind:'baseitem',inputFingerprint:digest(values[0]),rarity:'rare',variantBaseEligibility:'notEstablished',activation:'review-required',runtimeEligible:false}}});
 expect(verifyMagicalBaseItem(row,i)).toBe(true);
 expect(find(ordinary.name).metadata.homebrewMagicalBaseItemReview).toBeUndefined();
 expect(find(values[1].name).kind).toBe('weapon');
 for(const e of values.slice(2))expect(find(e.name)).toBeUndefined();
 expect(items.filter((v:any)=>v.metadata.homebrewVariantReview).map((v:any)=>v.name)).toEqual(['Enhanced Mundane Physical Base']);
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='baseitem'&&JSON.parse(l.coordinate)[3]===0)).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining([marker])});
 for(const alter of [(v:any)=>delete v.metadata.homebrewMagicalBaseItemReview,(v:any)=>v.metadata.homebrewMagicalBaseItemReview.rarity='legendary',(v:any)=>v.payload.mechanics.upstreamItem.rarity='legendary',(v:any)=>v.metadata.reviewCodes=v.metadata.reviewCodes.filter((c:string)=>c!==marker)]){
  const changed=JSON.parse(JSON.stringify(r)),target=changed.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.id===i.id);alter(target);
  expect(verifyMagicalBaseItem(row,target)).toBe(false);
  expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewMagicalBaseItemEvidenceMismatch');
 }
 expect(result.manifest.runtimeEligible).toBe(false);
 expect(JSON.stringify(f.brewData)).toBe(before);
});

test('reports bounded scalar shapes for already blocked armor and spells without coercion',()=>{
 const f=fixture(),base=f.body.rows[0],type={abbreviation:'MA',source:'PHB',name:'Medium Armor'};
 f.main.readJson('data/items-base.json').itemType=[type];
 const armorCases:[Record<string,any>,string][]=[
  [{},'Missing'],[{ac:null},'Null'],[{ac:0},'Zero'],[{ac:-1},'Negative'],[{ac:'PRIVATE_AC'},'String'],[{ac:{special:'PRIVATE_AC'}},'Object'],[{ac:[14]},'Array']
 ];
 const spellCases:[Record<string,any>,string][]=[
  [{},'Missing'],[{level:null},'Null'],[{level:'PRIVATE_LEVEL'},'String'],[{level:-1},'Negative'],[{level:10},'AboveMaximum'],[{level:1.5},'Fractional'],[{level:{special:'PRIVATE_LEVEL'}},'Object']
 ];
 const armor=armorCases.map(([fields],index)=>({name:'Blocked Armor '+index,source:'FIX',type:'MA|PHB',rarity:'none',...fields}));
 const spells=spellCases.map(([fields],index)=>({name:'Blocked Spell '+index,source:'FIX',school:'V',time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:30}},components:{v:true},duration:[{type:'instant'}],entries:['Fixture.'],...fields}));
 const validArmor={name:'Valid Armor',source:'FIX',type:'MA|PHB',rarity:'none',ac:14};
 const validSpell={...spells[0],name:'Valid Cantrip',level:0};
 f.brewData[path].item=[...armor,validArmor];f.brewData[path].spell=[...spells,validSpell];
 const typeRow={origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(type)};
 const rows=[...f.body.rows,typeRow,...f.brewData[path].item.map((e:any,index:number)=>({...base,kind:'item',index,valueFingerprint:digest(e)})),...f.brewData[path].spell.map((e:any,index:number)=>({...base,kind:'spell',index,valueFingerprint:digest(e)}))];
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)},before=JSON.stringify(f.brewData);
 const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[r],stageImportV3);
 for(const [kind,cases,primary,prefix] of [['item',armorCases,'armorACUnresolved','homebrewArmorACShape'],['spell',spellCases,'invalidSpellLevel','homebrewSpellLevelShape']] as const){
  for(const [index,[,shape]] of cases.entries()){
   const codes=r.result.diagnostics.filter((d:any)=>d.kind===kind&&d.index===index).map((d:any)=>d.code);
   expect(codes).toContain(primary);
   expect(codes.filter((code:string)=>code.startsWith(prefix))).toEqual([prefix+shape]);
  }
 }
 const items=result.packs.flatMap((p:any)=>p.items);
 expect(items.find((i:any)=>i.name===validArmor.name)).toMatchObject({kind:'armor',payload:{baseAC:14}});
 expect(items.find((i:any)=>i.name===validSpell.name)).toMatchObject({kind:'spell',payload:{level:0}});
 expect(items.some((i:any)=>[...armor,...spells].some(e=>e.name===i.name))).toBe(false);
 expect(r.result.counts.blocked).toBe(armorCases.length+spellCases.length+1);
 expect(result.manifest.counts.validationBlocked).toBe(0);
 expect(JSON.stringify(r.result.diagnostics)).not.toContain('PRIVATE_AC');
 expect(JSON.stringify(r.result.diagnostics)).not.toContain('PRIVATE_LEVEL');
 expect(JSON.stringify(f.brewData)).toBe(before);
});

test('projects only explicitly declared direct untyped poison without inventing a type or applying effects',()=>{
 const f=fixture(),base=f.body.rows[0],raw={name:'Fixture Poison',source:'FIX',rarity:'none',poison:true,poisonTypes:['ingested','injury'],entries:['Fixture.'],value:125};
 const rejected=[{poison:false},{poisonTypes:[]},{poisonTypes:['unknown']},{poisonTypes:['injury','injury']},{poisonTypes:'injury'},{type:null},{mundane:false},{weapon:true},{armor:true},{baseItem:'Unknown|FIX'},{magic:true},{currencyConversion:'Unknown'}].map((e,index)=>({...raw,...e,name:'Blocked Poison '+index}));
 const physicalBase={...raw,name:'Physical Base Poison'};
 f.brewData[path].item=[raw,...rejected];f.brewData[path].baseitem=[physicalBase];
 const rows=[...f.body.rows,...f.brewData[path].item.map((e:any,index:number)=>({...base,kind:'item',index,valueFingerprint:digest(e)})),{...base,kind:'baseitem',index:0,valueFingerprint:digest(physicalBase)}];
 const body={...f.body,rows},plan={...body,fingerprint:digest(body)},before=JSON.stringify(f.brewData);
 const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3),result=assembleReviewConversion(plan,[r],stageImportV3),items=result.packs.flatMap((p:any)=>p.items),item=items.find((i:any)=>i.name===raw.name);
 const {verifyUntypedPoisonOutput,marker}=require('../../scripts/5etools/functional-homebrew-untyped-poison'),{identity}=require('../../scripts/5etools/resolver'),{physicalCandidateId}=require('../../scripts/5etools/homebrew-policy');
 const row=rows.find(v=>v.kind==='item'&&v.index===0);
 expect(item).toMatchObject({id:physicalCandidateId({kind:'item',key:identity('item',raw)}),kind:'equipment',payload:{equipmentCategory:'Poison',cost:{amount:125,unit:'CP'},mechanics:{upstreamItem:raw,classificationEvidence:{field:'poison',status:'review-required',poisonTypes:raw.poisonTypes}}},metadata:{homebrewUntypedPoisonReview:{basis:'explicitPoisonDeclarationWithoutType',inputFingerprint:digest(raw),activation:'review-required',runtimeEligible:false}}});
 expect(item.payload.mechanics.typeReference).toBeUndefined();
 expect(verifyUntypedPoisonOutput(row,item)).toBe(true);
 expect(items.some((i:any)=>[...rejected,physicalBase].some(e=>e.name===i.name))).toBe(false);
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='item'&&JSON.parse(l.coordinate)[3]===0)).toMatchObject({status:'partialReview',diagnostics:expect.arrayContaining([marker])});
 expect(result.manifest.counts.validationBlocked).toBe(0);
 for(const mutate of [(i:any)=>delete i.metadata.homebrewUntypedPoisonReview,(i:any)=>i.payload.mechanics.classificationEvidence.poisonTypes=['contact'],(i:any)=>i.payload.mechanics.upstreamItem.poisonTypes=['contact'],(i:any)=>i.payload.mechanics.typeReference={uid:'Invented',resolved:true},(i:any)=>i.metadata.reviewCodes=i.metadata.reviewCodes.filter((c:string)=>c!==marker)]){
  const changed=JSON.parse(JSON.stringify(r)),target=changed.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id);
  mutate(target);
  expect(verifyUntypedPoisonOutput(row,target)).toBe(false);
  expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewUntypedPoisonEvidenceMismatch');
 }
 expect(result.manifest.runtimeEligible).toBe(false);
 expect(JSON.stringify(f.brewData)).toBe(before);
});

test('retains qualified same-class Homebrew subclass feature reuse without changing the original owner or granting progression',()=>{
 const f=fixture(),base=f.body.rows[0],code='FIX';
 const cls={name:'Shared Class',source:code,hd:{number:1,faces:8},proficiency:['str','wis'],classFeatures:[]};
 const uid='Shared Feature|Shared Class|FIX|Original|FIX|3|FIX';
 const original={name:'Z Original',shortName:'Original',source:code,className:cls.name,classSource:code,subclassFeatures:[uid]};
 const recipient={name:'A Recipient',shortName:'Recipient',source:code,className:cls.name,classSource:code,subclassFeatures:[uid]};
 const feature={name:'Shared Feature',source:code,className:cls.name,classSource:code,subclassShortName:'Original',subclassSource:code,level:3,entries:['Fixture.']};
 const subclassFeatures: Array<typeof feature>=[feature];
 const specs=[{kind:'class',values:[cls]},{kind:'subclass',values:[recipient,original]},{kind:'subclassFeature',values:subclassFeatures}];
 const run=()=>{
  for(const {kind,values} of specs)f.brewData[path][kind]=values;
  const body={...f.body,rows:[...f.body.rows,...specs.flatMap(({kind,values})=>values.map((e,index)=>({...base,kind,index,valueFingerprint:digest(e)})))]},plan={...body,fingerprint:digest(body)};
  const r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r};
 };
 const {plan,r}=run(),result=assembleReviewConversion(plan,[r],stageImportV3);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const items=result.packs.flatMap((p:any)=>p.items),find=(name:string)=>items.find((i:any)=>i.name===name);
 const o=find(original.name),rec=find(recipient.name),feat=find(feature.name);
 expect(o.payload.featureIds).toEqual([feat.id]);
 expect(feat.payload.subclassId).toBe(o.id);
 expect(rec.payload.featureIds).toEqual([]);
 expect(rec.payload.progression).toEqual([]);
 const grant=rec.payload.mechanics.explicitCrossOwnerFeatureGrantReferences[0];
 expect(grant).toMatchObject({ownerId:o.id,featureId:feat.id,declaringOwnerId:rec.id,basis:'explicitHomebrewSameClassReference',status:'explicitCrossOwnerGrantReviewPending',uid,level:3,raw:uid});
 expect(rec.metadata.reviewCodes).toContain('explicitCrossOwnerGrantPending');
 const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
 const typed=buildTypedDependencyReport(result.manifest,result.packs);
 expect(typed.crossOwnerGrantContract.records).toEqual([expect.objectContaining({recipientId:rec.id,ownerId:o.id,featureId:feat.id,status:'structureVerified',runtimeEligible:false,semanticClosure:'notEstablished'})]);
 const {buildClassChoiceContext}=require('../../scripts/5etools/functional-class-choice-context');
 const context=(p:any,result:any,t:any)=>buildClassChoiceContext(p,result.manifest,result.packs,{main:f.main,homebrew:f.brew},t,new Map());
 const choices=context(plan,result,typed);
 const pending=choices.prepared.owners.find((x:any)=>x.ownerId===rec.id).fields[0];
 expect(pending).toMatchObject({path:'/subclassFeatures/0',kind:'classProgression',rawFingerprint:digest(uid),status:'fieldPending',grantAuthorized:false});
 expect(pending.projection).toBeUndefined();
 const q={schemaVersion:'dnd-upstream-class-choice-request.v1',contextFingerprint:choices.prepared.fingerprint,ownerId:rec.id,path:pending.path,rulesEra:'2014',operation:'lookup'};
 expect(choices.evaluate(q)).toMatchObject({status:'contextPending',reason:'fieldEvidencePending',grantAuthorized:false,selectionAuthorized:false,writeAuthorized:false});
 const noContract={...typed,crossOwnerGrantContract:{...typed.crossOwnerGrantContract,records:[]}};
 expect(()=>context(plan,result,noContract)).toThrow('functionalClassChoiceBindingMismatch');
 const alteredContract={...typed,crossOwnerGrantContract:{...typed.crossOwnerGrantContract,records:typed.crossOwnerGrantContract.records.map((g:any)=>({...g,grantFingerprint:'stale'}))}};
 expect(()=>context(plan,result,alteredContract)).toThrow('functionalClassChoiceBindingMismatch');
 for(const alter of [
  (i:any)=>{delete i.payload.mechanics.explicitCrossOwnerFeatureGrantReferences;i.metadata.reviewCodes=i.metadata.reviewCodes.filter((c:string)=>c!=='explicitCrossOwnerGrantPending');},
  (i:any)=>{i.payload.mechanics.explicitCrossOwnerFeatureGrantReferences[0].ownerId=i.id;},
  (i:any)=>{i.payload.featureIds=[feat.id];}
 ]){
  const forged=JSON.parse(JSON.stringify(r)),i=forged.result.packs.flatMap((p:any)=>p.items).find((v:any)=>v.name===recipient.name);alter(i);
  expect(()=>assembleReviewConversion(plan,[forged],stageImportV3)).toThrow('functionalHomebrewCrossOwnerGrantEvidenceMismatch');
 }
 // Mixed declarations retain original physical order in class-choice readback.
 const ownUid='Own Feature|Shared Class|FIX|Recipient|FIX|4|FIX';
 const ownFeature={...feature,name:'Own Feature',subclassShortName:'Recipient',level:4};
 subclassFeatures.push(ownFeature);
 recipient.subclassFeatures=[uid,ownUid,uid];
 const mixed=run(),mixedResult=assembleReviewConversion(mixed.plan,[mixed.r],stageImportV3);
 const mixedTyped=buildTypedDependencyReport(mixedResult.manifest,mixedResult.packs);
 const mixedChoices=context(mixed.plan,mixedResult,mixedTyped);
 const mixedOwner=mixedChoices.prepared.owners.find((x:any)=>x.ownerId===rec.id);
 expect(mixedOwner.fields.map((x:any)=>[x.path,x.status,x.rawFingerprint])).toEqual([
  ['/subclassFeatures/0','fieldPending',digest(uid)],
  ['/subclassFeatures/1','literalVerified',digest(ownUid)],
  ['/subclassFeatures/2','fieldPending',digest(uid)]
 ]);
 expect(mixedOwner.fields[1].projection).toMatchObject({kind:'declaredProgression',level:4});
 original.subclassFeatures=[];
 const invalid=run().r;
 expect(invalid.result.packs.flatMap((p:any)=>p.items).some((i:any)=>i.name===recipient.name)).toBe(false);
 expect(invalid.result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({kind:'subclass',code:'homebrewClassFeatureOwnerMismatch'}),expect.objectContaining({kind:'subclass',code:'homebrewClassBlockShapeOriginalDeclarationOrBindingPending'})]));
});

test('retains literal template publication declarations on generated variants without assigning editorial identity',()=>{
 const f=fixture(),baseRow=f.body.rows[0],type={abbreviation:'M',source:'PHB',name:'Melee Weapon'};
 f.main.readJson('data/items-base.json').itemType=[type];
 const base={name:'Publication Base',source:'FIX',type:'M',rarity:'none',weapon:true,weaponCategory:'martial',dmg1:'1d8',dmgType:'S',otherSources:[{source:'BASE',page:1}]};
 const observed={reprintedAs:['Other|FIX'],additionalSources:[{source:'FIX',page:7}]};
 const template={name:'Publication Template',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'rare',namePrefix:'Magic ',entries:['Fixture.'],...observed}};
 const run=(t:any)=>{
  f.brewData[path].baseitem=[base];f.brewData[path].magicvariant=[t];
  const rows=[...f.body.rows,{origin:'main',path:'data/items-base.json',blob,kind:'itemType',index:0,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','PHB']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(type)},{...baseRow,kind:'baseitem',index:0,valueFingerprint:digest(base)},{...baseRow,kind:'magicvariant',index:0,valueFingerprint:digest(t)}];
  const body={...f.body,rows},plan={...body,fingerprint:digest(body)},r=collectFunctionalHomebrew(f.main,f.brew,plan,[],stageImportV3);return {plan,r,rows};
 };
 const {plan,r,rows}=run(template),result=assembleReviewConversion(plan,[r],stageImportV3);
 expect(result.manifest.validation.status).toBe('stagingValid');
 const items=result.packs.flatMap((p:any)=>p.items),item=items.find((i:any)=>i.metadata.homebrewVariantReview);
 expect(item).toBeDefined();
 expect(item.payload.mechanics.upstreamItem.otherSources).toBeUndefined();
 expect(item.metadata.homebrewItemPublicationReview).toEqual({status:'publicationRelationshipPending',observed,basis:'literalVariantInheritance',inputFingerprint:digest(template),expandedFingerprint:item.metadata.homebrewVariantReview.expandedFingerprint,activation:'review-required',runtimeEligible:false});
 expect(item.precedence).toMatchObject({relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[]});
 expect(item.metadata.reviewCodes).toContain('homebrewItemPublicationRelationshipPending');
 const {verifyVariantPublicationOutput}=require('../../scripts/5etools/functional-homebrew-variants');
 const row=rows.find(v=>v.kind==='magicvariant');
 expect(verifyVariantPublicationOutput(row,item)).toBe(true);
 for(const mutate of [(i:any)=>delete i.metadata.homebrewItemPublicationReview,(i:any)=>i.metadata.homebrewItemPublicationReview.observed.additionalSources[0].page=99,(i:any)=>i.metadata.homebrewItemPublicationReview.expandedFingerprint='stale']){
  const changed=JSON.parse(JSON.stringify(r)),target=changed.result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.id===item.id);mutate(target);
  expect(verifyVariantPublicationOutput(row,target)).toBe(false);
  expect(()=>assembleReviewConversion(plan,[changed],stageImportV3)).toThrow('functionalHomebrewOutputBindingMismatch');
 }
 const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
 const {buildPublicationAccessContext}=require('../../scripts/5etools/functional-publication-access-context');
 const context=buildPublicationAccessContext(plan,result.manifest,items,{main:f.main,homebrew:f.brew},buildTypedDependencyReport(result.manifest,result.packs));
 const entry=context.prepared.records.find((v:any)=>v.ownerId===item.id&&v.action==='publicationRelationship');
 expect(entry.fields.map((v:any)=>[v.path,v.status])).toEqual([[['inherits','reprintedAs',0],'contextPending'],[['inherits','additionalSources',0],'contextPending']]);
 const invalid=run({...template,inherits:{...template.inherits,reprintedAs:'invalid'}}).r.result;
 expect(invalid.packs.flatMap((p:any)=>p.items).some((i:any)=>i.metadata.homebrewVariantReview)).toBe(false);
 expect(invalid.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'homebrewVariantPublicationBindingPending'})]));
});
