import {stageImportV3} from '../compendium/importV3Staging';
const {buildPilot,physicalId,projectSpellcasting}=require('../../scripts/5etools/class-converter');
const {openSnapshot}=require('../../scripts/5etools/inventory');
const cls=(source='XPHB',extra:Record<string,unknown>={})=>({name:'Fixture',source,hd:{number:1,faces:8},proficiency:['con','int'],classFeatures:['Feature|Fixture|'+source+'|1'],...extra});
const cf=(source='XPHB',extra:Record<string,unknown>={})=>({name:'Feature',source,className:'Fixture',classSource:source,level:1,entries:['Synthetic'],...extra});
const sub=(source='XPHB',extra:Record<string,unknown>={})=>({name:'Path',shortName:'Path',source,className:'Fixture',classSource:source,subclassFeatures:['Choice|Fixture|'+source+'|Path|'+source+'|3'],...extra});
const sf=(source='XPHB',extra:Record<string,unknown>={})=>({name:'Choice',source,className:'Fixture',classSource:source,subclassShortName:'Path',subclassSource:source,level:3,entries:['Synthetic'],...extra});
function fixture(collections:Record<string,unknown>){
  const data:Record<string,unknown>={'data/books.json':{book:['PHB','XPHB','TCE','XGE','EFA'].map(source=>({source,name:'Fixture '+source,published:'2024-01-01'}))},'data/class/class-fixture.json':collections};
  return {commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,'b'.repeat(40)])),readJson:(p:string)=>data[p]};
}
function combined(r:any){
  return stageImportV3({...r.packs[0],id:'class-graph-test',items:r.packs.flatMap((p:any)=>p.items)});
}
describe('5etools class and progression pilot',()=>{
  test('builds exact bidirectional owners, grouped levels and keeps choice annotations',()=>{
    const c=cls('XPHB',{classFeatures:[{classFeature:'Feature|Fixture|XPHB|1',gainSubclassFeature:true}],primaryAbility:[{int:true}],startingProficiencies:{skills:[{choose:{from:['arcana','history'],count:1}}],weapons:['simple'],armor:['light']}});
    const r=buildPilot(fixture({class:[c],classFeature:[cf()],subclass:[sub()],subclassFeature:[sf()]}),['XPHB']);
    const items=r.packs[0].items;
    expect(items).toHaveLength(4);
    const cl=items.find((i:any)=>i.kind==='class'),sc=items.find((i:any)=>i.kind==='subclass'),f=items.find((i:any)=>i.payload.sourceType==='classFeature'),s=items.find((i:any)=>i.payload.sourceType==='subclassFeature');
    expect(cl.payload).toMatchObject({hitDie:8,primaryAbilities:['INT'],savingThrowProficiencies:['CON','INT'],skillChoiceCount:1,featureIds:[f.id],progression:[{level:1,featureIds:[f.id]}],mechanics:{featureGrantReferences:[{raw:{gainSubclassFeature:true}}]}});
    expect(sc.payload).toMatchObject({classId:cl.id,progression:[{level:3,featureIds:[s.id]}]});
    expect(f.payload.classId).toBe(cl.id);expect(s.payload).toMatchObject({classId:cl.id,subclassId:sc.id,levelGained:3});
    expect(combined(r).ok).toBe(true);
  });
  test('preserves different physical identities for editions, owner and level',()=>{
    expect(physicalId('class',cls('PHB'))).not.toBe(physicalId('class',cls()));
    expect(physicalId('classFeature',cf())).not.toBe(physicalId('classFeature',cf('XPHB',{level:2})));
    expect(physicalId('subclass',sub())).not.toBe(physicalId('subclass',sub('XPHB',{classSource:'PHB'})));
    expect(physicalId('classFeature',cf())).not.toBe(physicalId('subclassFeature',sf()));
  });
  test('resolves source-qualified feature from another publication in a closed graph',()=>{
    const c=cls('PHB',{classFeatures:['Feature|Fixture||1|TCE']});
    const f=cf('TCE',{classSource:'PHB'});
    const r=buildPilot(fixture({class:[c],classFeature:[f]}),['PHB','TCE']);
    expect(r.packs.flatMap((p:any)=>p.items)).toHaveLength(2);expect(combined(r).ok).toBe(true);
    expect(r.packs[0].items[0].payload.featureIds).toEqual([r.packs[1].items[0].id]);
  });
  test('blocks a cross-edition owner mismatch and propagates missing dependencies',()=>{
    const old=cls('PHB'),modern=cls('XPHB');
    const legacy=sub('PHB',{classSource:'XPHB',subclassFeatures:['Choice|Fixture||Path||3']});
    const r=buildPilot(fixture({class:[old,modern],classFeature:[cf('PHB'),cf()],subclass:[sub('PHB'),legacy],subclassFeature:[sf('PHB')]}),['PHB','XPHB']);
    expect(r.counts.PHB.subclass).toEqual({total:2,converted:1,blocked:1});
    expect(r.counts.PHB.blockCodes.crossOwnerFeatureReference).toBe(1);
    expect(combined(r).ok).toBe(true);
    const missing=buildPilot(fixture({class:[modern],classFeature:[cf('XPHB',{name:'Orphan'})],subclass:[sub()],subclassFeature:[sf()]}),['XPHB']);
    expect(missing.packs[0].items).toHaveLength(0);expect(missing.counts.XPHB.blockCodes.dependencyNotEmitted).toBe(3);
  });
  test('rejects duplicate identities and does not emit a partial feature list',()=>{
    const r=buildPilot(fixture({class:[cls()],classFeature:[cf(),cf()]}),['XPHB']);
    expect(r.packs[0].items).toHaveLength(0);
    expect(r.counts.XPHB.classFeature.blocked).toBe(2);expect(r.counts.XPHB.class.blocked).toBe(1);
  });
  test('projects explicit numeric spell tables and pact tables, leaves ambiguous or formula tables raw',()=>{
    const notes=new Set<string>();
    const full=projectSpellcasting({spellcastingAbility:'int',casterProgression:'full',cantripProgression:Array(20).fill(2),preparedSpells:'formula',classTableGroups:[{colLabels:['{@filter 1st|spells|level=1|class=Fixture}'],rowsSpellProgression:Array.from({length:20},()=>[2])}]},notes);
    expect(full).toMatchObject({ability:'INT',cantripsKnownByLevel:Array(20).fill(2),slotsByLevel:{'1':{'1':2},'20':{'1':2}}});
    expect(full.preparedSpellsByLevel).toBeUndefined();expect(notes.has('spellPreparationPolicyPending')).toBe(true);
    const pact=projectSpellcasting({spellcastingAbility:'cha',casterProgression:'pact',classTableGroups:[{colLabels:['Spell Slots','Slot Level'],rows:Array.from({length:20},()=>[2,'{@filter 2nd|spells|level=2|class=Fixture}'])}]},new Set());
    expect(pact.pactSlotsByLevel).toEqual(Array(20).fill(2));expect(pact.pactSlotLevelByLevel).toEqual(Array(20).fill(2));
    const bad=projectSpellcasting({spellcastingAbility:'cha',casterProgression:'pact',classTableGroups:[{colLabels:['Spell Slots','Slot Level'],rows:[[1,1]]}]},new Set());
    expect(bad.pactSlotsByLevel).toBeUndefined();
  });
  test('preserves OR primary abilities and never derives multiclass or resource rules',()=>{
    const multiclassing={requirements:{or:[{str:13},{dex:13}]}};
    const c=cls('XPHB',{primaryAbility:[{str:true},{dex:true}],multiclassing,optionalfeatureProgression:[{name:'Choice'}],classTableGroups:[{colLabels:['Resource'],rows:[[1]]}]});
    const r=buildPilot(fixture({class:[c],classFeature:[cf()]}),['XPHB']);
    const p=r.packs[0].items.find((i:any)=>i.kind==='class').payload;
    expect(p.primaryAbilities).toBeUndefined();expect(p.resources).toBeUndefined();
    expect(p.mechanics.upstreamClassRecord.multiclassing).toEqual(multiclassing);
    expect(combined(r).ok).toBe(true);
  });
});
const snapshotPath=process.env.DND_UPSTREAM_CLASS_SNAPSHOT;
(snapshotPath?test:test.skip)('real class graph pilot validates joint graph and emits aggregate only',()=>{
  if(!snapshotPath)throw Error('missing snapshot');
  const r=buildPilot(openSnapshot(snapshotPath)),v=combined(r);
  const codes:Record<string,number>={};
  for(const issue of v.issues)codes[issue.code]=(codes[issue.code]||0)+1;
  const items=r.packs.flatMap((p:any)=>p.items),ids=new Set(items.map((i:any)=>i.id));
  let missing=0;
  for(const i of items)for(const id of [i.payload.classId,i.payload.subclassId,...(i.payload.featureIds||[])].filter(Boolean))if(!ids.has(id))missing++;
  console.log(JSON.stringify({commit:r.commit,counts:r.counts,validation:{ok:v.ok,items:items.length,codes,missing,unique:ids.size},activation:'review-required'}));
  for(const c of Object.values(r.counts) as any[])for(const k of ['class','subclass','classFeature','subclassFeature'])expect(c[k].total).toBe(c[k].converted+c[k].blocked);
  expect(v.ok).toBe(true);expect(missing).toBe(0);expect(ids.size).toBe(items.length);
  expect(r.counts.XPHB.class.converted).toBeGreaterThan(0);
  expect(r.counts.XPHB.subclass.converted).toBeGreaterThan(0);
  expect(r.counts.XPHB.classFeature.converted).toBeGreaterThan(0);
  expect(r.counts.XPHB.subclassFeature.converted).toBeGreaterThan(0);
},120000);

describe('functional Main classes and progression',()=>{
 const {buildFunctionalClasses}=require('../../scripts/5etools/class-converter');
 const pick=(kind:string,index:number,source:string,path='data/class/class-fixture.json')=>({kind,index,path,sourceId:JSON.stringify(['main',source])});
 test('converts non-pilot class and subclass, with qualified feature grants across publications',()=>{
  const classRecord=cls('NEW',{edition:'one',classFeatures:[{classFeature:'Feature|Fixture|NEW|1|SUP',gainSubclassFeature:true}],spellcastingAbility:'int',casterProgression:'full',cantripProgression:Array(20).fill(2)});
  const feature=cf('SUP',{classSource:'NEW',edition:'one'});
  const subclass=sub('SUP',{classSource:'NEW',edition:'one',subclassFeatures:['Choice|Fixture|NEW|Path|SUP|3']});
  const subFeature=sf('SUP',{classSource:'NEW',edition:'one'});
  const snapshot=fixture({class:[classRecord],classFeature:[feature],subclass:[subclass],subclassFeature:[subFeature]});
  const selection=[pick('class',0,'NEW'),pick('classFeature',0,'SUP'),pick('subclass',0,'SUP'),pick('subclassFeature',0,'SUP')];
  const r=buildFunctionalClasses(snapshot,selection),items=r.packs.flatMap((p:any)=>p.items);
  expect(items).toHaveLength(4);
  const c=items.find((i:any)=>i.kind==='class'),f=items.find((i:any)=>i.payload.sourceType==='classFeature'),sc=items.find((i:any)=>i.kind==='subclass'),convertedSubclassFeature=items.find((i:any)=>i.payload.sourceType==='subclassFeature');
  expect(c.source.rulesEra).toBe('2024');
  expect(c.payload).toMatchObject({featureIds:[f.id],progression:[{level:1,featureIds:[f.id]}],spellcasting:{ability:'INT',cantripsKnownByLevel:Array(20).fill(2)},mechanics:{featureGrantReferences:[{raw:{gainSubclassFeature:true}}]}});
  expect(sc.payload).toMatchObject({classId:c.id,featureIds:[convertedSubclassFeature.id]});
  expect(convertedSubclassFeature.payload).toMatchObject({classId:c.id,subclassId:sc.id,levelGained:3});
  expect(f.metadata.reviewCodes).toContain('crossPublicationOwnerReviewPending');
  expect(combined(r).ok).toBe(true);
  expect(r.counts.NEW.class).toEqual({total:1,converted:1,blocked:0});
  expect(r.counts.SUP.classFeature).toEqual({total:1,converted:1,blocked:0});
  expect(buildFunctionalClasses(snapshot,selection)).toEqual(r);
 });
 test('does not implicitly include a dependency from an unselected source',()=>{
  const s=fixture({class:[cls('NEW',{classFeatures:['Feature|Fixture|NEW|1|SUP']})],classFeature:[cf('SUP',{classSource:'NEW'})],subclass:[sub('NEW')],subclassFeature:[sf('NEW')]});
  const r=buildFunctionalClasses(s,[pick('class',0,'NEW'),pick('subclass',0,'NEW'),pick('subclassFeature',0,'NEW')]);
  expect(r.packs.flatMap((p:any)=>p.items)).toHaveLength(0);
  expect(r.counts.NEW.blockCodes).toMatchObject({dependencySourceNotSelected:1,dependencyNotEmitted:2});
  expect(()=>buildFunctionalClasses(s,[pick('class',0,'SUP')])).toThrow('functionalClassSelectionSourceMismatch');
  expect(()=>buildFunctionalClasses(s,[pick('class',1,'NEW')])).toThrow('functionalClassSelectionCoordinateMissing');
 });
 test('retains an explicit source-qualified class from a root collection and does not infer era from date',()=>{
  const s=fixture({class:[]}),old=s.readJson;
  s.files.set('data/custom-classes.json','c'.repeat(40));
  s.readJson=(p:string)=>p==='data/custom-classes.json'?{class:[cls('NEW',{classFeatures:[]})]}:old(p);
  const r=buildFunctionalClasses(s,[pick('class',0,'NEW','data/custom-classes.json')]);
  expect(r.packs[0].items[0].source.rulesEra).toBe('unknown');
  expect(r.packs[0].items[0].provenance.path).toBe('data/custom-classes.json');
  expect(r.packs[0].items[0].payload.progression).toEqual([]);
  expect(buildFunctionalClasses(s,[]).packs).toEqual([]);
 });
});

test('functional subclass compatibility copy retains inherited grant without changing feature owner or relaxing staging',()=>{
 const {buildFunctionalClasses}=require('../../scripts/5etools/class-converter');
 const oldClass=cls('PHB',{classFeatures:[]}),newClass=cls('XPHB',{classFeatures:[]});
 const oldSubclass=sub('TCE',{classSource:'PHB',subclassFeatures:['Choice|Fixture|PHB|Path|TCE|3']});
 const newSubclass={name:'Path',shortName:'Path',source:'TCE',className:'Fixture',classSource:'XPHB',_copy:{name:'Path',shortName:'Path',source:'TCE',className:'Fixture',classSource:'PHB'}};
 const oldFeature=sf('TCE',{classSource:'PHB'});
 const snapshot=fixture({class:[oldClass,newClass],subclass:[oldSubclass,newSubclass],subclassFeature:[oldFeature]});
 const pick=(kind:string,index:number,source:string)=>({kind,index,path:'data/class/class-fixture.json',sourceId:JSON.stringify(['main',source])});
 const selection=[pick('class',0,'PHB'),pick('class',1,'XPHB'),pick('subclass',0,'TCE'),pick('subclass',1,'TCE'),pick('subclassFeature',0,'TCE')];
 const r=buildFunctionalClasses(snapshot,selection),items=r.packs.flatMap((p:any)=>p.items);
 expect(items).toHaveLength(5);
 const oldId=physicalId('subclass',oldSubclass),newId=physicalId('subclass',newSubclass),featureId=physicalId('subclassFeature',oldFeature);
 const child=items.find((i:any)=>i.id===newId),feature=items.find((i:any)=>i.id===featureId);
 expect(feature.payload.subclassId).toBe(oldId);
 expect(child.payload.featureIds).toEqual([]);
 expect(child.payload.mechanics.inheritedFeatureGrantReferences).toEqual([expect.objectContaining({ownerId:oldId,featureId,level:3,status:'inheritedGrantReviewPending'})]);
 expect(r.diagnostics).toEqual([expect.objectContaining({code:'inheritedCrossOwnerGrantPending',index:1})]);
 expect(combined(r).ok).toBe(true);
 const missing=buildFunctionalClasses(snapshot,selection.filter(x=>!(x.kind==='subclass'&&x.index===0)));
 expect(missing.packs.flatMap((p:any)=>p.items).some((i:any)=>i.id===newId)).toBe(false);
 const forged=fixture({class:[oldClass,newClass],subclass:[oldSubclass,{...newSubclass,_copy:undefined,subclassFeatures:oldSubclass.subclassFeatures}],subclassFeature:[oldFeature]});
 expect(buildFunctionalClasses(forged,selection).counts.TCE.blockCodes.crossOwnerFeatureReference).toBe(1);
});

describe('functional cross-owner reskins and declared subclass references',()=>{
 const {buildFunctionalClasses}=require('../../scripts/5etools/class-converter');
 const pick=(kind:string,index:number,source:string)=>({kind,index,path:'data/class/class-fixture.json',sourceId:JSON.stringify(['main',source])});
 test('preserves renamed class and subclass copy ancestry without rewriting feature owners',()=>{
  const base=cls('XPHB'),reskin=cls('NEW',{name:'Renamed',classFeatures:undefined,_copy:{name:'Fixture',source:'XPHB'}});
  const oldSub=sub('XPHB'),newSub={name:'New Path',shortName:'New Path',source:'NEW',className:'Renamed',classSource:'NEW',_copy:{name:'Path',shortName:'Path',source:'XPHB',className:'Fixture',classSource:'XPHB'}};
  const s=fixture({class:[base,reskin],classFeature:[cf()],subclass:[oldSub,newSub],subclassFeature:[sf()]});
  const selection=[pick('class',0,'XPHB'),pick('class',1,'NEW'),pick('classFeature',0,'XPHB'),pick('subclass',0,'XPHB'),pick('subclass',1,'NEW'),pick('subclassFeature',0,'XPHB')];
  const r=buildFunctionalClasses(s,selection),items=r.packs.flatMap((p:any)=>p.items);
  expect(items).toHaveLength(6);
  for(const [kind,child,original,featureKind,feature] of [['class',reskin,base,'classFeature',cf()],['subclass',newSub,oldSub,'subclassFeature',sf()]] as const){
   const item=items.find((i:any)=>i.id===physicalId(kind,child));
   expect(item.payload.featureIds).toEqual([]);
   expect(item.payload.progression).toEqual([]);
   expect(item.payload.mechanics.inheritedFeatureGrantReferences).toEqual([expect.objectContaining({basis:'copyAncestry',ownerId:physicalId(kind,original),featureId:physicalId(featureKind,feature),status:'inheritedGrantReviewPending'})]);
  }
  expect(items.find((i:any)=>i.id===physicalId('subclassFeature',sf())).payload.subclassId).toBe(physicalId('subclass',oldSub));
  expect(combined(r).ok).toBe(true);
  const missing=buildFunctionalClasses(s,selection.filter(x=>!(x.kind==='class'&&x.index===0)));
  expect(missing.packs.flatMap((p:any)=>p.items)).toHaveLength(0);
 });
 test('preserves direct same-class cross-subclass declarations and their inherited copies, not automatic grants',()=>{
  const old=cls('PHB',{classFeatures:[]}),modern=cls('XPHB',{classFeatures:[]});
  const owner=sub('PHB'),alias=sub('TCE',{name:'Alias',shortName:'Alias',classSource:'PHB',subclassFeatures:['Choice|Fixture||Path||3']});
  const child={name:'Alias',shortName:'Alias',source:'TCE',className:'Fixture',classSource:'XPHB',_copy:{name:'Alias',shortName:'Alias',source:'TCE',className:'Fixture',classSource:'PHB'}};
  const f=sf('PHB'),s=fixture({class:[old,modern],subclass:[owner,alias,child],subclassFeature:[f]});
  const selection=[pick('class',0,'PHB'),pick('class',1,'XPHB'),pick('subclass',0,'PHB'),pick('subclass',1,'TCE'),pick('subclass',2,'TCE'),pick('subclassFeature',0,'PHB')];
  const r=buildFunctionalClasses(s,selection),items=r.packs.flatMap((p:any)=>p.items);
  expect(items).toHaveLength(6);
  for(const [record,basis] of [[alias,'explicitSameClassReference'],[child,'inheritedExplicitSameClassReference']] as const){
   const item=items.find((i:any)=>i.id===physicalId('subclass',record));
   expect(item.payload.featureIds).toEqual([]);
   expect(item.payload.mechanics.explicitCrossOwnerFeatureGrantReferences).toEqual([expect.objectContaining({basis,ownerId:physicalId('subclass',owner),declaringOwnerId:physicalId('subclass',alias),featureId:physicalId('subclassFeature',f),status:'explicitCrossOwnerGrantReviewPending'})]);
  }
  expect(combined(r).ok).toBe(true);
  const noDeclaration=fixture({class:[old,modern],subclass:[{...owner,subclassFeatures:[]},alias,child],subclassFeature:[f]});
  expect(buildFunctionalClasses(noDeclaration,selection).counts.TCE.blockCodes.crossOwnerFeatureReference).toBe(2);
  const unselected=buildFunctionalClasses(s,selection.filter(x=>!(x.kind==='subclass'&&x.index===1)));
  expect(unselected.packs.flatMap((p:any)=>p.items).some((i:any)=>i.id===physicalId('subclass',child))).toBe(false);
  const foreign=fixture({class:[old,modern],subclass:[owner,alias,{...child,_copy:undefined,subclassFeatures:alias.subclassFeatures}],subclassFeature:[f]});
  expect(buildFunctionalClasses(foreign,selection).counts.TCE.blockCodes.crossOwnerFeatureReference).toBe(1);
 });
});

describe('functional class table label reskins',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const {buildFunctionalClasses}=require('../../scripts/5etools/class-converter');
 const mod={mode:'replaceTxt',replace:'\\bclass=Fixture\\b',with:'class=Renamed Class',flags:'i',tagInsensitive:true,props:['colLabels']};
 const tables=[{colLabels:['Resource','{@filter Prepared|spells|level=!0|class=fixture}','{@filter 1|spells|level=1|class=FixtureExtra}'],rows:[[1,'class=Fixture',3]],title:'class=Fixture'},{colLabels:['{@filter 1|spells|level=1|class=FIXTURE}'],rowsSpellProgression:Array.from({length:20},()=>[1])}];
 test('changes only the requested labels including tagged filters, retains closed feature ownership',()=>{
  const base=cls('XPHB',{classTableGroups:tables,spellcastingAbility:'int',casterProgression:'half'});
  const child=cls('TCE',{name:'Renamed Class',classFeatures:undefined,_copy:{name:'Fixture',source:'XPHB',_mod:{classTableGroups:mod}}});
  const feature=cf(),ownFeature=cf('TCE',{name:'Child Feature',className:'Renamed Class',classSource:'TCE'});
  const s=fixture({class:[base,child],classFeature:[feature,ownFeature]});
  const pick=(kind:string,index:number,source:string)=>({kind,index,path:'data/class/class-fixture.json',sourceId:JSON.stringify(['main',source])});
  const selection=[pick('class',0,'XPHB'),pick('class',1,'TCE'),pick('classFeature',0,'XPHB'),pick('classFeature',1,'TCE')];
  const before=JSON.stringify(tables),r=buildFunctionalClasses(s,selection),items=r.packs.flatMap((p:any)=>p.items);
  expect(items).toHaveLength(4);
  const item=items.find((i:any)=>i.id===physicalId('class',child));
  const converted=item.payload.mechanics.upstreamClassRecord.classTableGroups;
  expect(converted[0].colLabels).toEqual(['Resource','{@filter Prepared|spells|level=!0|class=Renamed Class}','{@filter 1|spells|level=1|class=FixtureExtra}']);
  expect(converted[0].rows).toEqual(tables[0].rows);
  expect(converted[0].title).toBe('class=Fixture');
  expect(converted[1].colLabels).toEqual(['{@filter 1|spells|level=1|class=Renamed Class}']);
  expect(item.payload.spellcasting.slotsByLevel['1']).toEqual({'1':1});
  expect(item.payload.featureIds).toEqual([]);
  expect(item.payload.mechanics.inheritedFeatureGrantReferences[0].ownerId).toBe(physicalId('class',base));
  expect(items.find((i:any)=>i.id===physicalId('classFeature',ownFeature)).payload.classId).toBe(item.id);
  expect(combined(r).ok).toBe(true);
  expect(JSON.stringify(tables)).toBe(before);
  const legacy=buildPilot(s,['XPHB','TCE']);
  expect(legacy.counts.TCE.blockCodes.unsupportedTextReplacement).toBe(1);
  expect(legacy.counts.TCE.blockCodes.dependencyNotEmitted).toBe(1);
 });
 test('rejects arbitrary regex, replacement expansion, unsupported scopes and invalid table shapes',()=>{
  for(const bad of [{replace:'\\bclass=(Fixture|Other)\\b'},{replace:'\\bclass=Fixture.*\\b'},{with:'class=$1'},{flags:'im'},{tagInsensitive:false},{props:['rows']},{props:['colLabels','rows']},{extra:true}]){
   expect(()=>applyMods({classTableGroups:JSON.parse(JSON.stringify(tables))},{classTableGroups:{...mod,...bad}},{functional:true})).toThrow();
  }
  expect(()=>applyMods({entries:['class=Fixture']},{entries:mod},{functional:true})).toThrow();
  expect(()=>applyMods({classTableGroups:[{colLabels:[42]}]},{classTableGroups:mod},{functional:true})).toThrow();
  expect(()=>applyMods({classTableGroups:JSON.parse(JSON.stringify(tables))},{classTableGroups:mod})).toThrow();
 });
});
