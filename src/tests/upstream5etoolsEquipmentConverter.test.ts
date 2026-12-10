import {stageImportV3} from '../compendium/importV3Staging';
const {buildPilot,physicalId}=require('../../scripts/5etools/equipment-converter');
const {openSnapshot}=require('../../scripts/5etools/inventory');

const weapon=(overrides:Record<string,unknown>={})=>({
  name:'Fixture Blade',source:'XPHB',page:1,edition:'one',type:'M|XPHB',rarity:'none',
  weaponCategory:'simple',dmg1:'1d4',dmgType:'P',property:['F|XPHB','T|XPHB','L|XPHB'],
  range:'20/60',value:200,weight:1,mastery:['Nick|XPHB'],...overrides
});
function fixture(base:Record<string,unknown>[],items:Record<string,unknown>[]=[]){
  const data:Record<string,unknown>={
    'data/books.json':{book:[{source:'XPHB',name:'Fixture Book',published:'2024-09-17'}]},
    'data/items-base.json':{baseitem:base,itemProperty:['F','T','L','2H','V','S','A','AF','LD','BF','RLD'].map(abbreviation=>({abbreviation,source:'XPHB'})),
      itemMastery:[{name:'Nick',source:'XPHB'}],itemType:[{name:'Adventuring Gear',abbreviation:'G',source:'XPHB'}]},
    'data/items.json':{item:items}
  };
  return {commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,'b'.repeat(40)])),readJson:(p:string)=>data[p]};
}
describe('5etools equipment pilot',()=>{
  test('maps finesse, thrown range, mastery and cost without discarding UIDs',()=>{
    const r=buildPilot(fixture([weapon()]),['XPHB']);
    expect(r.counts.XPHB).toMatchObject({observed:1,eligible:1,converted:1,blocked:0,kinds:{weapon:1,armor:0,equipment:0}});
    expect(r.packs[0].items[0].payload).toMatchObject({weaponType:'finesse',weaponCategory:'simple',
      attackAbility:{kind:'choice',options:['STR','DEX']},damageFormula:'1d4 + STR_OR_DEX',damageType:'piercing',
      properties:['finesse','thrown','light'],range:{normal:20,long:60,unit:'ft'},mastery:'Nick',cost:{amount:2,unit:'GP'}});
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
  });
  test('preserves conditional properties and maps versatile damage without assuming mastery',()=>{
    const s=weapon({property:['V|XPHB',{uid:'2H|XPHB',note:'unless mounted'}],mastery:['Unknown|XPHB'],dmg1:'1d8',dmg2:'1d10'});
    const i=buildPilot(fixture([s]),['XPHB']).packs[0].items[0];
    expect(i.payload.properties).toEqual(['versatile']);
    expect(i.payload.damageFormula).toBe('1d8 + STR');
    expect(i.payload.versatileDamageFormula).toBe('1d10 + STR');
    expect(i.payload.mastery).toBeUndefined();
    expect(i.metadata.reviewCodes).toEqual(expect.arrayContaining(['conditionalWeaponProperty','masteryReferencePending']));
  });
  test('maps only uniquely resolved qualified standard ammunition, keeping consumption pending',()=>{
    const arrow={name:'Arrow',source:'XPHB',type:'A|XPHB',rarity:'none'};
    const bow=weapon({name:'Fixture Bow',type:'R|XPHB',property:['A|XPHB','2H|XPHB'],ammoType:'arrow|xphb',mastery:undefined});
    const r=buildPilot(fixture([arrow,bow]),['XPHB']);
    const w=r.packs[0].items.find((i:any)=>i.kind==='weapon');
    expect(w.payload).toMatchObject({ammunitionType:'arrow',mechanics:{ammunitionReference:{
      uid:'arrow|xphb',targetName:'Arrow',targetSource:'XPHB',status:'qualifiedTypeCandidate'}}});
    expect(w.metadata.reviewCodes).toContain('ammunitionConsumptionSemanticsPending');
    expect(w.metadata.reviewCodes).not.toContain('ammunitionReferencePending');
    expect(w.source.status).toBe('needsReview');
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
    const variants=[
      {ammoType:'arrow'}, {ammoType:'arrow|phb'}, {ammoType:'energy cell|xdmg'},
      {property:[{uid:'A|XPHB',note:'conditional'}]}, {property:['AF|XPHB']}, {property:['A|XPHB','AF|XPHB']},
      {property:['A|XPHB','BF|XPHB']}, {property:['A|XPHB','RLD|XPHB']},
      {property:['A|XPHB','Unknown|XPHB']}, {reload:2}
    ];
    for(const extra of variants){
      const blocked=buildPilot(fixture([arrow,{...bow,...extra}]),['XPHB']).packs[0].items.find((i:any)=>i.kind==='weapon');
      expect(blocked.payload.ammunitionType).toBeUndefined();
      expect(blocked.metadata.reviewCodes).toContain('ammunitionReferencePending');
    }
    for(const records of [[bow],[arrow,bow,{...arrow}],[{...arrow,rarity:'rare'},bow]]){
      const blocked=buildPilot(fixture(records),['XPHB']).packs[0].items.find((i:any)=>i.kind==='weapon');
      expect(blocked.payload.ammunitionType).toBeUndefined();
    }
  });
  test('maps shields as additive AC and armor dexterity caps',()=>{
    const a=(name:string,type:string,ac:number,extra:Record<string,unknown>={})=>({name,type,ac,source:'XPHB',rarity:'none',value:1000,...extra});
    const r=buildPilot(fixture([a('Fixture Shield','S|XPHB',2),a('Fixture Heavy','HA|XPHB',16,{strength:'13',stealth:true}),
      a('Fixture Medium','MA|XPHB',14),a('Fixture Light','LA|XPHB',11)]),['XPHB']);
    const byName=new Map(r.packs[0].items.map((i:any)=>[i.name,i.payload]));
    expect(byName.get('Fixture Shield')).toMatchObject({armorCategory:'shield',baseAC:0,acBonus:2,stacksWithArmor:true});
    expect(byName.get('Fixture Heavy')).toMatchObject({armorCategory:'heavy',baseAC:16,dexCap:0,strengthRequirement:13,stealthDisadvantage:true});
    expect(byName.get('Fixture Medium')).toMatchObject({dexCap:2});
    expect(byName.get('Fixture Light')).toMatchObject({dexCap:null});
    expect(byName.get('Fixture Heavy')).toMatchObject({mechanics:{armorClassCandidate:{dexterity:'ignoreModifier',baseAC:16,status:'review-required'}}});
    expect(byName.get('Fixture Medium')).toMatchObject({mechanics:{armorClassCandidate:{dexterity:'capAtTwo'}}});
    expect(byName.get('Fixture Light')).toMatchObject({mechanics:{armorClassCandidate:{dexterity:'fullModifier'}}});
    expect(byName.get('Fixture Shield')).toMatchObject({mechanics:{armorClassCandidate:{dexterity:'additiveShield',acBonus:2}}});
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
  });
  test('preserves equipment bundles, exact CP value and excludes magical records',()=>{
    const g={name:'Fixture Pack',type:'G|XPHB',source:'XPHB',rarity:'none',value:125,weight:3,packContents:['Fixture']};
    const r=buildPilot(fixture([],[g,{...g,name:'Fixture Magic',rarity:'rare'}]),['XPHB']);
    expect(r.counts.XPHB).toMatchObject({observed:2,eligible:1,excludedMagicOrUnclassified:1,converted:1});
    expect(r.packs[0].items[0].payload).toMatchObject({equipmentCategory:'Adventuring Gear',cost:{amount:125,unit:'CP'},mechanics:{upstreamItem:{packContents:['Fixture']}}});
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
  });
  test('blocks no-damage weapons and duplicate physical identities across item files',()=>{
    const w=weapon();
    const r=buildPilot(fixture([w,weapon({name:'Fixture Net',dmg1:undefined})],[w]),['XPHB']);
    expect(r.counts.XPHB).toMatchObject({eligible:3,converted:0,blocked:3,blockCodes:{weaponDamageUnresolved:1,duplicatePhysicalId:2}});
  });
  test('physical IDs distinguish source and kind',()=>{
    expect(physicalId('XPHB','weapon','Fixture')).toBe(physicalId('xphb','weapon','fixture'));
    expect(physicalId('PHB','weapon','Fixture')).not.toBe(physicalId('XPHB','weapon','Fixture'));
    expect(physicalId('XPHB','weapon','Fixture')).not.toBe(physicalId('XPHB','equipment','Fixture'));
  });
});
const snapshotPath=process.env.DND_UPSTREAM_EQUIPMENT_SNAPSHOT;
(snapshotPath?test:test.skip)('real equipment pilot reports aggregate validation only',()=>{
  if(!snapshotPath)throw Error('missing snapshot');
  const r=buildPilot(openSnapshot(snapshotPath));
  const validated:Record<string,{schemaAndSemanticValid:number;blocked:number;issueCodes:Record<string,number>}>={};
  for(const p of r.packs){
    const code=p.source.id.split(':').at(-1);
    const stats={schemaAndSemanticValid:0,blocked:0,issueCodes:{} as Record<string,number>};
    for(const item of p.items){
      const v=stageImportV3({...p,items:[item]});
      if(v.ok)stats.schemaAndSemanticValid++;else stats.blocked++;
      for(const issue of v.issues)stats.issueCodes[issue.code]=(stats.issueCodes[issue.code]||0)+1;
    }
    validated[code]=stats;
  }
  const weapons=r.packs.flatMap((p:any)=>p.items).filter((i:any)=>i.kind==='weapon');
  const ammo={qualified:0,pending:0,absent:0};
  for(const w of weapons){
    if(w.payload.ammunitionType){
      ammo.qualified++;
      expect(w.payload.mechanics.ammunitionReference.status).toBe('qualifiedTypeCandidate');
      expect(w.metadata.reviewCodes).toContain('ammunitionConsumptionSemanticsPending');
    }else if(w.payload.mechanics.upstreamItem.ammoType!==undefined)ammo.pending++;
    else ammo.absent++;
  }
  expect(ammo.qualified).toBeGreaterThan(0);
  expect(ammo.qualified+ammo.pending+ammo.absent).toBe(weapons.length);
  console.log(JSON.stringify({commit:r.commit,counts:r.counts,validated,ammo,activation:'review-required'}));
  for(const code of Object.keys(r.counts)){
    const c=r.counts[code];
    expect(c.observed).toBe(c.eligible+c.excludedMagicOrUnclassified);
    expect(c.eligible).toBe(c.converted+c.blocked);
    expect(validated[code].blocked).toBe(0);
  }
  expect(r.counts.PHB.converted).toBeGreaterThan(0);
  expect(r.counts.XPHB.converted).toBeGreaterThan(0);
},120000);

describe('functional Main item conversion',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 test('converts selected non-pilot mundane and magic items without misclassifying unresolved records',()=>{
  const s=fixture([weapon({source:'NEW',name:'New Blade'}),{name:'Unselected',source:'OTHER',rarity:'none',type:'G'}],[{name:'New Shield',source:'NEW',rarity:'none',edition:'one',type:'S|XPHB',ac:2},{name:'New Charm',source:'NEW',rarity:'rare',charges:3},{name:'Unclassified',source:'NEW',type:'G'}]);
  const oldRead=s.readJson;s.files.set('data/magicvariants.json','b'.repeat(40));
  s.readJson=(p:string)=>p==='data/magicvariants.json'?{magicvariant:[]}:oldRead(p);
  const pick=(path:string,kind:string,index:number)=>({path,kind,index,sourceId:JSON.stringify(['main','NEW'])});
  const r=buildFunctionalItems(s,[pick('data/items-base.json','baseitem',0),...Array.from({length:3},(_,i)=>pick('data/items.json','item',i))]);
  expect(r.equipment.counts.NEW).toMatchObject({inputs:3,convertedRows:2,blockedRows:1,outputs:2,blockCodes:{itemClassificationPending:1}});
  expect(r.magic.counts.NEW).toMatchObject({inputs:1,convertedRows:1,outputs:1});
  const eq=r.equipment.packs[0],mi=r.magic.packs[0];
  expect(eq.items.map((i:any)=>i.kind).sort()).toEqual(['armor','weapon']);
  expect(mi.items[0].payload.mechanics.upstreamItem.charges).toBe(3);
  expect(stageImportV3(eq).ok).toBe(true);expect(stageImportV3(mi).ok).toBe(true);
 });
});

describe('functional mundane poison without type UID',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const {convertItem}=require('../../scripts/5etools/equipment-converter');
 const poison={name:'Fixture Poison',source:'NEW',rarity:'none',poison:true,poisonTypes:['ingested','injury'],entries:['Fixture effect'],value:125};
 const project=(rows:Record<string,unknown>[])=>{
  const s=fixture([],rows),read=s.readJson;
  s.files.set('data/magicvariants.json','b'.repeat(40));
  s.readJson=(p:string)=>p==='data/magicvariants.json'?{magicvariant:[]}:read(p);
  return buildFunctionalItems(s,rows.map((_,index)=>({path:'data/items.json',kind:'item',index,sourceId:JSON.stringify(['main','NEW'])})));
 };
 test('classifies explicitly declared poison for review without creating a type UID or effects',()=>{
  const child={name:'Fixture Copy',source:'NEW',_copy:{name:poison.name,source:poison.source}};
  const rows=[poison,child],before=JSON.stringify(rows),r=project(rows);
  expect(r.equipment.counts.NEW).toMatchObject({inputs:2,convertedRows:2,blockedRows:0,outputs:2});
  const pack=r.equipment.packs[0];
  for(const item of pack.items){
   expect(item.kind).toBe('equipment');
   expect(item.payload).toMatchObject({equipmentCategory:'Poison',cost:{amount:125,unit:'CP'},mechanics:{classificationEvidence:{field:'poison',status:'review-required',poisonTypes:['ingested','injury']}}});
   expect(item.payload.mechanics.upstreamItem).not.toHaveProperty('type');
   expect(item.payload.mechanics).not.toHaveProperty('typeReference');
   expect(item.payload).not.toHaveProperty('effectTemplates');
   expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['poisonMechanicsPending','equipmentTypeNotDeclaredPending']));
   expect(item.source.status).toBe('needsReview');
  }
  expect(pack.items.find((i:any)=>i.name==='Fixture Copy').provenance.lineage).toHaveLength(1);
  expect(stageImportV3(pack).ok).toBe(true);
  expect(JSON.stringify(rows)).toBe(before);
 });
 test('rejects absent evidence, invalid types and historical conversion',()=>{
  for(const extra of [{poison:false},{poisonTypes:[]},{poisonTypes:['unknown']},{poisonTypes:['injury','injury']},{poisonTypes:'injury'},{type:null}]){
   const r=project([{...poison,...extra}]);
   expect(r.equipment.counts.NEW).toMatchObject({inputs:1,convertedRows:0,blockedRows:1,blockCodes:{equipmentTypeUnresolved:1}});
  }
  const source={id:'upstream:main:NEW',rulesEra:'unknown',precedenceScope:'official-dnd'};
  expect(()=>convertItem({}, {entity:poison,lineage:[]},source,{},'a'.repeat(40))).toThrow('equipmentTypeUnresolved');
 });
});

describe('functional annotated mastery references',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const annotated={uid:'Nick|XPHB',note:'Fixture conditional mastery'};
 const project=(mastery:unknown)=>{
  const row=weapon({mastery}),s=fixture([row]),read=s.readJson;
  s.files.set('data/magicvariants.json','b'.repeat(40));
  s.readJson=(p:string)=>p==='data/magicvariants.json'?{magicvariant:[]}:read(p);
  return buildFunctionalItems(s,[{path:'data/items-base.json',kind:'baseitem',index:0,sourceId:JSON.stringify(['main','XPHB'])}]);
 };
 test('retains annotated mastery and resolves UID without promoting conditional mechanics',()=>{
  const before=JSON.stringify(annotated),r=project([annotated]);
  expect(r.equipment.counts.XPHB).toMatchObject({inputs:1,convertedRows:1,blockedRows:0,outputs:1});
  const pack=r.equipment.packs[0],i=pack.items[0];
  expect(i.kind).toBe('weapon');
  expect(i.payload).not.toHaveProperty('mastery');
  expect(i.payload.mechanics.masteryReferences).toEqual([{uid:'Nick|XPHB',name:'Nick',condition:annotated}]);
  expect(i.payload.mechanics.upstreamItem.mastery).toEqual([annotated]);
  expect(i.metadata.reviewCodes).toContain('conditionalMasteryPending');
  expect(i.metadata.reviewCodes).not.toContain('masteryReferencePending');
  expect(i.source.status).toBe('needsReview');
  expect(stageImportV3(pack).ok).toBe(true);
  expect(JSON.stringify(annotated)).toBe(before);
 });
 test('preserves unresolved and multiple references without an unconditional mastery',()=>{
  const unknown=project([{...annotated,uid:'Missing|XPHB'}]).equipment.packs[0].items[0];
  expect(unknown.payload).not.toHaveProperty('mastery');
  expect(unknown.metadata.reviewCodes).toEqual(expect.arrayContaining(['conditionalMasteryPending','masteryReferencePending']));
  const mixed=project(['Nick|XPHB',annotated]).equipment.packs[0].items[0];
  expect(mixed.payload).not.toHaveProperty('mastery');
  expect(mixed.metadata.reviewCodes).toEqual(expect.arrayContaining(['conditionalMasteryPending','multipleMasteriesPending']));
  expect(project(['Nick|XPHB']).equipment.packs[0].items[0].payload.mastery).toBe('Nick');
 });
 test('rejects malformed annotated UIDs and leaves historical pilot strict',()=>{
  for(const raw of [{uid:'Nick|XPHB'},{...annotated,note:''},{...annotated,extra:true},{...annotated,uid:42},{...annotated,uid:'Nick|XPHB|extra'}]){
   expect(project([raw]).equipment.counts.XPHB).toMatchObject({inputs:1,convertedRows:0,blockedRows:1,blockCodes:{invalidItemReference:1}});
  }
  expect(buildPilot(fixture([weapon({mastery:[annotated]})]),['XPHB']).counts.XPHB).toMatchObject({converted:0,blocked:1,blockCodes:{invalidItemReference:1}});
 });
});

describe('functional Powered Armor base evidence',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const plate={name:'Plate Armor',source:'PHB',edition:'classic',type:'HA',rarity:'none',armor:true,
  ac:18,strength:'15',stealth:true,referenceSources:['QftIS']};
 const powered={name:'Powered Armor',source:'QftIS',type:'HA',rarity:'none',charges:24,
  entries:['Fixture functions as a suit of normal plate armor; 0 charges remaining.']};
 const project=(bases:Record<string,unknown>[],row:Record<string,unknown>=powered)=>{
  const s=fixture(bases,[row]),read=s.readJson;
  s.files.set('data/magicvariants.json','b'.repeat(40));
  s.readJson=(p:string)=>p==='data/magicvariants.json'?{magicvariant:[]}:read(p);
  return buildFunctionalItems(s,[{path:'data/items.json',kind:'item',index:0,sourceId:JSON.stringify(['main',row.source])}]);
 };
 test('derives plate protection only with exact qualified evidence; keeps charges and provenance in review',()=>{
  const before=JSON.stringify([plate,powered]),r=project([plate]);
  expect(r.equipment.counts.QftIS).toMatchObject({inputs:1,convertedRows:1,blockedRows:0,outputs:1});
  const pack=r.equipment.packs[0],i=pack.items[0];
  expect(i.id).toBe(physicalId('QftIS','armor','Powered Armor'));
  expect(i.payload).toMatchObject({armorCategory:'heavy',baseAC:18,dexCap:0,strengthRequirement:15,stealthDisadvantage:true,
   mechanics:{armorBaseReference:{uid:'Plate Armor|PHB',path:'data/items-base.json',index:0,blob:'b'.repeat(40),
    basis:'explicitNormalPlateBehaviorAndPublicationReference',status:'review-required'},
    upstreamItem:{charges:24},armorClassCandidate:{baseAC:18,status:'review-required'}}});
  expect(i.payload.mechanics.upstreamItem).not.toHaveProperty('ac');
  expect(i.payload.mechanics.upstreamItem).not.toHaveProperty('strength');
  expect(i.payload.mechanics.upstreamItem).not.toHaveProperty('stealth');
  expect(i.metadata.reviewCodes).toEqual(expect.arrayContaining(['armorBaseDependencyPending','armorBaseInheritancePending','poweredArmorChargesPending']));
  expect(i.source.status).toBe('needsReview');
  expect(stageImportV3(pack).ok).toBe(true);
  expect(JSON.stringify([plate,powered])).toBe(before);
 });
 test('rejects absent, ambiguous, modified, cross-edition and unsupported base evidence',()=>{
  for(const bases of [[],[plate,plate],[{...plate,referenceSources:[]}],[{...plate,edition:'one'}],
    [{...plate,ac:undefined}],[{...plate,stealth:undefined}],[{...plate,_versions:[]}],
    [{...plate,source:'XPHB'}]]){
   expect(project(bases).equipment.counts.QftIS).toMatchObject({inputs:1,blockedRows:1,outputs:0,blockCodes:{armorACUnresolved:1}});
  }
  for(const extra of [{entries:[]},{name:'Other Armor'},{edition:'one'},{ac:null},{strength:'13'},{stealth:false},{baseItem:'plate armor|phb'}]){
   expect(project([plate],{...powered,...extra}).equipment.counts.QftIS).toMatchObject({inputs:1,blockedRows:1,outputs:0,blockCodes:{armorACUnresolved:1}});
  }
  const {convertItem}=require('../../scripts/5etools/equipment-converter');
  expect(()=>convertItem({}, {entity:powered,lineage:[]},{rulesEra:'2014'}, {},'a'.repeat(40))).toThrow('armorACUnresolved');
 });
});

describe('functional non-damaging classic Net',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const {compendiumImportV3Schema}=require('../compendium/importV3Schemas');
 const {projectV3ToV2ForValidation}=require('../compendium/importV3Staging');
 const {weaponImportItemV2Schema}=require('../compendium/importV2Schemas');
 const net={name:'Net',source:'PHB',edition:'classic',type:'R',rarity:'none',net:true,weapon:true,
   weaponCategory:'martial',property:['S','T'],range:'5/15',value:100,weight:3,entries:[{type:'entries',name:'Fixture special',entries:['Fixture restraint']}]};
 const project=(row:Record<string,unknown>=net)=>{
   const s=fixture([row]),read=s.readJson;
   s.files.set('data/magicvariants.json','b'.repeat(40));
   s.readJson=(p:string)=>p==='data/magicvariants.json'?{magicvariant:[]}:read(p);
   return buildFunctionalItems(s,[{path:'data/items-base.json',kind:'baseitem',index:0,sourceId:JSON.stringify(['main',row.source])}]);
 };
 test('retains a V3 weapon with no damage formula or runtime projection',()=>{
   const r=project(),pack=r.equipment.packs[0],i=pack.items[0];
   expect(r.equipment.counts.PHB).toMatchObject({convertedRows:1,blockedRows:0,outputs:1});
   expect(i.id).toBe(physicalId('PHB','weapon','Net'));
   expect(i.payload).toMatchObject({damageMode:'nonDamaging',weaponType:'thrown',range:{normal:5,long:15,unit:'ft'}});
   for(const k of ['damageFormula','damageType','damageDie','damageAbility','versatileDamageFormula'])expect(i.payload).not.toHaveProperty(k);
   expect(i.payload.mechanics.upstreamItem).toEqual(net);
   expect(i.metadata.reviewCodes).toContain('nonDamagingWeaponSemanticsPending');
   const result=stageImportV3(pack);
   expect(result.ok).toBe(true);
   expect(result).toMatchObject({activation:'review-required',projectionExcludedIds:[i.id],projection:{items:[]},pack:{items:[i]}});
   expect(result.issues).toEqual(expect.arrayContaining([expect.objectContaining({code:'V3_NON_DAMAGING_WEAPON_REVIEW_REQUIRED',severity:'warning'})]));
   expect(()=>projectV3ToV2ForValidation(compendiumImportV3Schema.parse(pack))).toThrow();
   expect(weaponImportItemV2Schema.safeParse(i).success).toBe(false);
   // The semantic validator accepts Iterable, not just Array.
   const externalItems=new Set([{id:'fixture-external-weapon',kind:'weapon' as const}]);
   expect(stageImportV3(pack,{externalItems}).ok).toBe(true);
 });
 test('rejects unsupported absence, conflicting damage, and review bypasses',()=>{
   for(const extra of [{net:false},{name:'Other'},{edition:'one'},{dmg1:null},{dmgType:'P'},{dmg2:'1d4'},{entries:[]},{property:['T']}]){
     expect(project({...net,...extra}).equipment.counts.PHB).toMatchObject({blockedRows:1,outputs:0});
   }
   const pack=project().equipment.packs[0],i=pack.items[0];
   for(const extra of [{source:{...i.source,status:'active'}},{metadata:{reviewCodes:[]}},{provenance:{origin:'manual',reference:'fixture'}},
     {payload:{...i.payload,damageFormula:'0'}},{payload:{...i.payload,damageMode:undefined}},
     {payload:{...i.payload,mechanics:{upstreamItem:{...net,net:false}}}}]){
     expect(stageImportV3({...pack,items:[{...i,...extra}]}).ok).toBe(false);
   }
   expect(stageImportV3({...pack,metadata:{}}).ok).toBe(false);
   const {convertItem}=require('../../scripts/5etools/equipment-converter');
   expect(()=>convertItem({}, {entity:net,lineage:[]},{rulesEra:'2014'}, {},'a'.repeat(40))).toThrow('weaponDamageUnresolved');
 });
});
