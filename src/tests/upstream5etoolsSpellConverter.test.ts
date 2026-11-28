import { stageImportV3 } from '../compendium/importV3Staging';
const {buildPilot,physicalId} = require('../../scripts/5etools/spell-converter');
const {openSnapshot} = require('../../scripts/5etools/inventory');

const spell = (overrides:Record<string,unknown>={}) => ({
  name:'Fixture Ray',source:'XPHB',page:1,level:0,school:'V',
  time:[{number:1,unit:'action'}],range:{type:'point',distance:{type:'feet',amount:60}},
  duration:[{type:'instant'}],components:{v:true,s:true},
  entries:['Make a ranged spell attack against the target. On a hit, the target takes {@damage 1d6} Fire damage.'],
  damageInflict:['fire'],spellAttack:['R'],...overrides
});
function fixture(spells:ReturnType<typeof spell>[],access:Record<string,unknown>={class:{XPHB:{Wizard:true},WoW:{Mage:true}}}) {
  const data:Record<string,unknown> = {
    'data/books.json':{book:[{source:'XPHB',name:'Fixture',published:'2024-09-17'}]},
    'data/spells/index.json':{XPHB:'spells-xphb.json'},
    'data/spells/spells-xphb.json':{spell:spells},
    'data/generated/gendata-spell-source-lookup.json':{xphb:Object.fromEntries(spells.map(s=>[String(s.name).toLowerCase(),access]))}
  };
  return {commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,'b'.repeat(40)])),readJson:(p:string)=>data[p]};
}
describe('5etools spell pilot conversion',()=>{
  test('maps typed spell fields, source-filtered class access and narrow direct damage',()=>{
    const r=buildPilot(fixture([spell()]),['XPHB']);
    expect(r.counts.XPHB).toMatchObject({total:1,converted:1,blocked:0,baseDamageMapped:1});
    const item=r.packs[0].items[0];
    expect(item.payload).toMatchObject({level:0,school:'Evocation',classes:['Wizard'],range:'60 ft',duration:'Instantaneous',
      castingTime:{kind:'action',actionCost:'action'},components:{verbal:true,somatic:true,material:false},
      damageFormula:'1d6',damageType:'fire',requiresAttackRoll:true});
    expect(item.payload.mechanics.upstreamSpell.access.class.WoW).toEqual({Mage:true});
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
    expect(item.source.status).toBe('needsReview');
  });
  test('keeps multi-projectile damage, slot scaling, materials and save observations without inventing formulas',()=>{
    const s=spell({name:'Fixture Darts',level:1,spellAttack:[],savingThrow:['dexterity','wisdom'],
      components:{v:true,m:{text:'fixture material',cost:2500,consume:true}},
      entries:['Each dart deals {@damage 1d4 + 1} Force damage.'],damageInflict:['force'],
      entriesHigherLevel:[{entries:['One additional dart.']}]});
    const r=buildPilot(fixture([s]),['XPHB']);
    const item=r.packs[0].items[0];
    expect(item.payload.damageFormula).toBeUndefined();
    expect(item.payload.saveAbility).toBeUndefined();
    expect(item.payload.requiresAttackRoll).toBeUndefined();
    expect(item.payload.mechanics.upstreamSpell.components.m.cost).toBe(2500);
    expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['damageSemanticsPending','scalingSemanticsPending','materialCostOrConsumption','multipleOrUnknownSaves']));
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
  });
  test('maps reactions, concentration, ritual and a self-origin area without guessing targets',()=>{
    const s=spell({time:[{number:1,unit:'reaction',condition:'fixture trigger'}],
      range:{type:'emanation',distance:{type:'feet',amount:10}},
      duration:[{type:'timed',duration:{type:'minute',amount:1},concentration:true}],
      meta:{ritual:true},savingThrow:['constitution']});
    const item=buildPilot(fixture([s]),['XPHB']).packs[0].items[0];
    expect(item.payload).toMatchObject({castingTime:{kind:'action',actionCost:'reaction',trigger:'fixture trigger'},
      area:{shape:'emanation',origin:'self',distance:10,unit:'ft'},concentration:true,ritual:true,saveAbility:'CON'});
    expect(item.payload.targets).toBeUndefined();
  });
  test('blocks missing eligible class access, duplicates and invalid levels',()=>{
    expect(buildPilot(fixture([spell()],{class:{WoW:{Mage:true}}}),['XPHB']).counts.XPHB.blocked).toBe(1);
    expect(buildPilot(fixture([spell(),spell()]),['XPHB']).counts.XPHB.blocked).toBe(2);
    expect(buildPilot(fixture([spell({level:10})]),['XPHB']).counts.XPHB.blocked).toBe(1);
  });
  test('physical IDs are stable across case, not across publication source',()=>{
    expect(physicalId('XPHB','Fixture Ray')).toBe(physicalId('xphb','fixture ray'));
    expect(physicalId('PHB','Fixture Ray')).not.toBe(physicalId('XPHB','Fixture Ray'));
  });
});
const snapshotPath=process.env.DND_UPSTREAM_SPELL_SNAPSHOT;
(snapshotPath?test:test.skip)('real upstream pilot: aggregate schema and semantic validation only',()=>{
  if(!snapshotPath) throw Error('missing snapshot');
  const result=buildPilot(openSnapshot(snapshotPath));
  const validated:Record<string,{schemaAndSemanticValid:number;blocked:number;issueCodes:Record<string,number>}>={};
  for(const pack of result.packs) {
    const code=pack.source.id.split(':').at(-1);
    const stats={schemaAndSemanticValid:0,blocked:0,issueCodes:{} as Record<string,number>};
    for(const item of pack.items) {
      const r=stageImportV3({...pack,items:[item]});
      if(r.ok) stats.schemaAndSemanticValid++; else stats.blocked++;
      for(const issue of r.issues) stats.issueCodes[issue.code]=(stats.issueCodes[issue.code]||0)+1;
    }
    validated[code]=stats;
  }
  console.log(JSON.stringify({commit:result.commit,counts:result.counts,validated,activation:'review-required'}));
  for(const code of Object.keys(result.counts)) {
    const c=result.counts[code];
    expect(c.total).toBeGreaterThan(0);
    expect(c.converted+c.blocked).toBe(c.total);
    expect(validated[code].blocked).toBe(0);
  }
},120000);

describe('functional Main spell conversion beyond pilots',()=>{
 const {buildFunctionalIndexed}=require('../../scripts/5etools/functional-indexed-converter');
 test('converts non-pilot sources with explicit class references and no date-based edition inference',()=>{
  const data:Record<string,unknown>={'data/books.json':{book:[{source:'NEW',name:'Fixture Supplement',published:'2025-01-01'}]},'data/spells/index.json':{NEW:'spells-new.json'},'data/spells/spells-new.json':{spell:[spell({source:'NEW',name:'New Ray'})]},'data/generated/gendata-spell-source-lookup.json':{new:{'new ray':{class:{PHB:{Wizard:true},XPHB:{Sorcerer:true}},subclass:{fixture:true}}}}};
  const snapshot={commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,'b'.repeat(40)])),readJson:(p:string)=>data[p]};
  const r=buildFunctionalIndexed(snapshot,'spell',['NEW']),item=r.packs[0].items[0];
  expect(r.counts.NEW).toMatchObject({total:1,converted:1,blocked:0});
  expect(item.source.rulesEra).toBe('unknown');
  expect(item.payload.classes).toEqual(['Sorcerer','Wizard']);
  expect(item.payload.mechanics.upstreamSpell.selectedClassAccess.map((x:any)=>x.source)).toEqual(['PHB','XPHB']);
  expect(item.payload.mechanics.upstreamSpellRecord.name).toBe('New Ray');
  expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['classAccessEditionPending','rulesEraPending']));
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
  expect(buildFunctionalIndexed(snapshot,'spell',[]).packs).toEqual([]);
 });
});

test('functional spells with alternative grants are preserved without inventing direct classes',()=>{
 const {buildFunctionalIndexed}=require('../../scripts/5etools/functional-indexed-converter');
 const data:Record<string,unknown>={'data/books.json':{book:[{source:'NEW',name:'Fixture Supplement',published:'2025-01-01'}]},'data/spells/index.json':{NEW:'spells-new.json'},'data/spells/spells-new.json':{spell:[spell({source:'NEW',name:'Alternative Ray'}),spell({source:'NEW',name:'Missing Ray'}),spell({source:'NEW',name:'Invalid Ray'})]},'data/generated/gendata-spell-source-lookup.json':{new:{'alternative ray':{subclass:{PHB:{Fixture:true}},feat:{NEW:{Fixture:true}}},'invalid ray':{class:'bad',feat:{NEW:{Fixture:true}}}}}};
 const snapshot={commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,'b'.repeat(40)])),readJson:(p:string)=>data[p]};
 const r=buildFunctionalIndexed(snapshot,'spell',['NEW']),item=r.packs[0].items[0];
 expect(r.counts.NEW).toMatchObject({total:3,converted:1,blocked:2,blockCodes:{missingClassAccess:1,invalidClassAccess:1}});
 expect(item.payload.classes).toEqual([]);
 expect(item.payload.classIds).toBeUndefined();
 expect(item.payload.mechanics.upstreamSpell.access).toEqual({subclass:{PHB:{Fixture:true}},feat:{NEW:{Fixture:true}}});
 expect(item.payload.mechanics.upstreamSpell.accessPolicy).toEqual({status:'alternativeGrantReviewPending',directClassAccess:'notObserved',alternativeKinds:['feat','subclass']});
 expect(r.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({index:0,code:'alternativeSpellAccessPending'})]));
 expect(stageImportV3(r.packs[0]).ok).toBe(true);
 expect(buildPilot(fixture([spell()],{subclass:{PHB:{Fixture:true}}}),['XPHB']).counts.XPHB.blocked).toBe(1);
});

test('source projection uses explicit publication families and quarantines unclassified sources',()=>{
 const {projectMainSource}=require('../../scripts/5etools/functional-main-source');
 const publications=new Map([['NEW',[{row:{name:'Fixture',published:'2025-01-01'}}]],['PARTNER',[{row:{name:'Partner fixture',isPartnered:true,author:'Wizards RPG Team'}}]],['CREDIT',[{row:{name:'Credit fixture',author:'Wizards RPG Team'}}]]]);
 const unknown=projectMainSource('NEW',publications,null);
 expect(unknown.source).toMatchObject({rulesEra:'unknown',contentType:'third-party',precedenceScope:'main-unclassified:NEW'});
 expect(unknown.notes).toContain('sourceClassificationUnestablished');
 expect(projectMainSource('PARTNER',publications,null).source.precedenceScope).toBe('main-partner:PARTNER');
 expect(projectMainSource('CREDIT',publications,null).source).toMatchObject({contentType:'official',rulesEra:'unknown'});
 expect(projectMainSource('BMT',publications,null).source.rulesEra).toBe('2014');
 expect(projectMainSource('FRHoF',publications,null).source.rulesEra).toBe('2024');
 expect(projectMainSource('BMT',publications,{edition:'one'}).source.rulesEra).toBe('unknown');
 expect(projectMainSource('NEW',publications,{inherits:{edition:'one'}}).source.rulesEra).toBe('2024');
 expect(projectMainSource('NEW',publications,{edition:'classic',inherits:{edition:'one'}}).notes).toContain('sourceEditionConflict');
});
