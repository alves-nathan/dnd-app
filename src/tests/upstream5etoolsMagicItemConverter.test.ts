import {stageImportV3} from '../compendium/importV3Staging';
const {buildPilot,matches,expand}=require('../../scripts/5etools/magic-item-converter');
const {openSnapshot}=require('../../scripts/5etools/inventory');
const base={name:'Fixture Blade',source:'XPHB',edition:'one',type:'M|XPHB',weapon:true,weaponCategory:'simple',dmg1:'1d6',dmgType:'S',value:1000,weight:3,rarity:'none'};
const template={name:'Fixture Template',requires:[{weapon:true}],inherits:{source:'XDMG',nameSuffix:' +1',rarity:'uncommon',bonusWeapon:'+1',reqAttune:true}};
function fixture(variants:unknown[]=[template],items:unknown[]=[],bases:unknown[]=[base]){
  const data:Record<string,unknown>={
    'data/books.json':{book:[{source:'XDMG',name:'Fixture',published:'2024-11-12'}]},
    'data/items-base.json':{baseitem:bases},'data/items.json':{item:items},'data/magicvariants.json':{magicvariant:variants}
  };
  return {commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,'b'.repeat(40)])),readJson:(p:string)=>data[p]};
}
describe('magic item staging',()=>{
  test('requires OR/AND, excludes OR and edition compatibility',()=>{
    expect(matches(base,{...template,requires:[{weapon:true,weaponCategory:'martial'},{type:'M|XPHB'}]})).toBe(true);
    expect(matches(base,{...template,excludes:{weapon:true,type:'R'}})).toBe(false);
    expect(matches({...base,edition:'classic'},template)).toBe(false);
    expect(()=>matches(base,{...template,requires:[{weapon:{special:true}}]})).toThrow();
  });
  test('variant inherits base mechanics but not mundane price or source',()=>{
    const r=buildPilot(fixture(),['XDMG']);const item=r.packs[0].items[0];
    expect(r.counts.XDMG).toMatchObject({templates:1,templatesResolved:1,variantCandidates:1,variantsConverted:1});
    expect(item.name).toBe('Fixture Blade +1');
    expect(item.payload).toMatchObject({magicBonus:1,rarity:'uncommon',attunement:true,weight:3});
    expect(item.payload.cost).toBeUndefined();
    expect(item.payload.mechanics.baseEquipment).toMatchObject({damageFormula:'1d6 + STR',damageType:'slashing'});
    expect(item.metadata.variantBase).toMatchObject({source:'XPHB',index:0,blob:'b'.repeat(40)});
    expect(stageImportV3(r.packs[0]).ok).toBe(true);
  });
  test('nested source and template copy modifications are resolved',()=>{
    const child={name:'Fixture Upgrade',source:'XDMG',_copy:{name:template.name,source:'XDMG',_mod:{'inherits.nameSuffix':{mode:'setProp',value:' +2'},'inherits.bonusWeapon':{mode:'setProp',value:'+2'}}}};
    const r=buildPilot(fixture([template,child]),['XDMG']);
    expect(r.counts.XDMG).toMatchObject({templates:2,templatesResolved:2,variantsConverted:2});
    expect(r.packs[0].items.map((x:any)=>x.payload.magicBonus).sort()).toEqual([1,2]);
  });
  test('blocks unsupported expressions instead of guessing and preserves concrete charges and attunement',()=>{
    const t={...template,inherits:{...template.inherits,valueExpression:'[[baseItem.value]] * 2'}};
    const item={name:'Fixture Charm',source:'XDMG',rarity:'rare',reqAttune:'by a wizard',charges:3,recharge:'dawn',rechargeAmount:'1d3',bonusAc:'+1'};
    const r=buildPilot(fixture([t],[item]),['XDMG']);
    expect(r.counts.XDMG).toMatchObject({concreteConverted:1,variantCandidates:1,variantsBlocked:1});
    expect(r.packs[0].items[0].payload).toMatchObject({attunement:true,mechanics:{armorClassBonus:1,upstreamItem:{charges:3}}});
    expect(r.packs[0].items[0].metadata.reviewCodes).toEqual(expect.arrayContaining(['chargeAndRechargePending','attunementRequirementsPending']));
  });
  test('conditional transforms and base identity are not silently overwritten',()=>{
    expect(()=>expand(base,{...template,inherits:{...template.inherits,resist:['fire']}})).toThrow();
    const r=buildPilot(fixture([template],[],[base,base]),['XDMG']);
    expect(r.counts.XDMG).toMatchObject({variantsConverted:0,variantsBlocked:2,blockCodes:{duplicatePhysicalId:2}});
  });
});
const snapshotPath=process.env.DND_UPSTREAM_MAGIC_SNAPSHOT;
(snapshotPath?test:test.skip)('real magic item pilot validates aggregate only',()=>{
  if(!snapshotPath)throw Error('missing snapshot');
  const r=buildPilot(openSnapshot(snapshotPath));
  const validation:Record<string,{valid:number;invalid:number;codes:Record<string,number>}>={};
  for(const p of r.packs){
    const code=p.source.id.split(':').at(-1),stats={valid:0,invalid:0,codes:{} as Record<string,number>};
    for(const item of p.items){
      const result=stageImportV3({...p,items:[item]});
      if(result.ok)stats.valid++;else stats.invalid++;
      for(const issue of result.issues)stats.codes[issue.code]=(stats.codes[issue.code]||0)+1;
    }
    validation[code]=stats;
  }
  console.log(JSON.stringify({commit:r.commit,counts:r.counts,validation,activation:'review-required'}));
  for(const code of Object.keys(r.counts)){
    const c=r.counts[code];
    expect(c.concrete).toBe(c.concreteConverted+c.concreteBlocked);
    expect(c.templates).toBe(c.templatesResolved+c.templatesBlocked);
    expect(c.variantCandidates).toBe(c.variantsConverted+c.variantsBlocked);
    expect(validation[code].invalid).toBe(0);
  }
  expect(r.counts.XDMG.concreteConverted).toBeGreaterThan(0);
  expect(r.counts.XDMG.variantsConverted).toBeGreaterThan(0);
},120000);

describe('functional Main magic variant expansion',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const pick=(index:number)=>({path:'data/magicvariants.json',kind:'magicvariant',index,sourceId:JSON.stringify(['main','NEW'])});
 test('expands selected templates against same-era resolved bases and records cross-source provenance',()=>{
  const t={...template,edition:'one',inherits:{...template.inherits,source:'NEW'}};
  const classic={...base,name:'Classic Blade',source:'PHB',edition:'classic'};
  const unknown={...base,name:'Unknown Blade',source:'UNKNOWN',edition:undefined};
  const s=fixture([t],[],[base,classic,JSON.parse(JSON.stringify(unknown))]);
  const r=buildFunctionalItems(s,[pick(0)]),p=r.magic.packs[0],i=p.items[0];
  expect(r.magic.counts.NEW).toMatchObject({inputs:1,partialRows:1,outputs:1,variantCandidates:2,variantBlocked:1,blockCodes:{variantEditionPending:1}});
  expect(i.name).toBe('Fixture Blade +1');
  expect(i.metadata.variantBase).toMatchObject({source:'XPHB',index:0,blob:'b'.repeat(40),path:'data/items-base.json',lineage:[]});
  expect(i.payload.magicBonus).toBe(1);
  expect(stageImportV3(p).ok).toBe(true);
  expect(r.magic.diagnostics[0]).toMatchObject({kind:'magicvariant',index:0,base:{index:2},code:'variantEditionPending'});
 });
 test('blocks unsupported transforms without losing selected template disposition',()=>{
  const t={...template,edition:'one',inherits:{...template.inherits,source:'NEW',valueExpression:'fixture'}};
  const r=buildFunctionalItems(fixture([t]),[pick(0)]);
  expect(r.magic.counts.NEW).toMatchObject({inputs:1,blockedRows:1,outputs:0,variantCandidates:1,variantBlocked:1,blockCodes:{unsupportedVariantTransform:1}});
  expect(r.magic.packs).toEqual([]);
 });
});

test('functional variants use reviewed publication family and literal transforms without changing pilot behavior',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const t={...template,inherits:{...template.inherits,source:'BMT',valueExpression:'[[baseItem.value]] + 500',weightExpression:'[[baseItem.weight]] * 2',resist:['fire']}};
 const b={...base,source:'SCAG',edition:undefined,type:'M',resist:['cold'],vulnerable:['fire','acid']};
 const s=fixture([t],[],[b,{...base,name:'Revised Blade'}]);
 const r=buildFunctionalItems(s,[{path:'data/magicvariants.json',kind:'magicvariant',index:0,sourceId:JSON.stringify(['main','BMT'])}]);
 expect(r.magic.counts.BMT).toMatchObject({inputs:1,outputs:1,variantCandidates:1,variantBlocked:0});
 const i=r.magic.packs[0].items[0];
 expect(i.source.rulesEra).toBe('2014');
 expect(i.payload).toMatchObject({weight:6,cost:{amount:15,unit:'GP'},mechanics:{upstreamItem:{resist:['cold','fire'],vulnerable:['acid']}}});
 expect(i.metadata.reviewCodes).toContain('variantTransformSemanticsPending');
 expect(stageImportV3(r.magic.packs[0]).ok).toBe(true);
 expect(()=>expand(b,t)).toThrow('unsupportedVariantTransform');
 expect(()=>expand(b,{...t,inherits:{...t.inherits,valueExpression:'[[baseItem.value]] + 1d6'}},{functional:true})).toThrow('unsupportedVariantTransform');
 expect(()=>expand({...b,resist:[{resist:['cold'],note:'conditional'}]},t,{functional:true})).toThrow('unsupportedVariantTransform');
 expect(()=>expand(b,{...t,inherits:{...t.inherits,immune:['fire']}},{functional:true})).toThrow('unsupportedVariantTransform');
});

describe('functional mundane mount armor variant',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const armor={name:'Fixture Armor',source:'PHB',edition:'classic',type:'MA',armor:true,ac:14,rarity:'none',value:1000,weight:10};
 const mount={name:'Fixture Mount Template',requires:[{armor:true}],inherits:{source:'PHB',type:'TAH',rarity:'none',nameSuffix:' Mount',barding:true,valueMult:4,weightMult:2,valueExpression:'[[baseItem.value]] * 4',weightExpression:'[[baseItem.weight]] * 2'}};
 const pick={path:'data/magicvariants.json',kind:'magicvariant',index:0,sourceId:JSON.stringify(['main','PHB'])};
 test('routes explicit mundane variant into equipment with original armor evidence, not wearable AC',()=>{
  const other={...armor,source:'XPHB',edition:'one',type:'MA|XPHB'};
  const r=buildFunctionalItems(fixture([mount],[],[armor,other]),[pick]);
  expect(r.magic.packs).toEqual([]);
  expect(r.equipment.counts.PHB).toMatchObject({inputs:1,convertedRows:1,outputs:1,variantCandidates:1,variantBlocked:0});
  const p=r.equipment.packs[0],i=p.items[0];
  expect(i.kind).toBe('equipment');
  expect(i.payload).toMatchObject({cost:{amount:40,unit:'GP'},weight:20,mechanics:{upstreamItem:{bardingType:'MA',ac:14,rarity:'none'},baseItem:armor,variantTemplate:mount}});
  expect(i.payload).not.toHaveProperty('baseAC');
  expect(i.payload).not.toHaveProperty('armorCategory');
  expect(i.metadata.reviewCodes).toEqual(expect.arrayContaining(['mountArmorSemanticsPending','variantBaseDependencyPending','variantTransformSemanticsPending']));
  expect(i.metadata.variantBase).toMatchObject({source:'PHB',index:0,blob:'b'.repeat(40),path:'data/items-base.json',lineage:[]});
  expect(i.provenance.entityKey).toContain('magicvariant');
  expect(stageImportV3(p).ok).toBe(true);
  expect(()=>expand(armor,mount)).toThrow('unsupportedVariantTransform');
 });
 test('rejects inconsistent multipliers, unsupported base categories and arbitrary expressions',()=>{
  for(const h of [{valueMult:3},{valueExpression:'[[baseItem.value]] * 1d4'},{rarity:'rare'},{type:'HA'},{barding:false},{extra:'fixture'}]){
   expect(()=>expand(armor,{...mount,inherits:{...mount.inherits,...h}},{functional:true})).toThrow('unsupportedVariantTransform');
  }
  for(const b of [{...armor,type:'S'},{...armor,rarity:'unknown'},{...armor,weight:undefined},{...armor,armor:false}]){
   expect(()=>expand(b,mount,{functional:true})).toThrow('unsupportedVariantTransform');
  }
 });
});

describe('functional item anchored literal entry selector',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const {summarizeRuns}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const mod={mode:'replaceArr',replace:{regex:'^Fixture opening,'},items:'Fixture replacement'};
 const opts={functional:true,item:true};
 test('matches first entry only and preserves nonmatching and nested entries',()=>{
  const raw={entries:['Before Fixture opening,','Fixture opening, first','Fixture opening, second',{entries:['Fixture opening, nested']}]};
  const original=JSON.stringify(raw);
  const out=applyMods(JSON.parse(original),{entries:mod},opts);
  expect(out.entries).toEqual(['Before Fixture opening,','Fixture replacement','Fixture opening, second',{entries:['Fixture opening, nested']}]);
  expect(JSON.stringify(raw)).toBe(original);
  expect(applyMods({entries:[{name:'Fixture opening, named',entries:['Old']}]},{entries:mod},opts).entries).toEqual(['Fixture replacement']);
  expect(()=>applyMods({entries:[]},{entries:mod},opts)).toThrow();
 });
 test('rejects arbitrary regex, flags, different paths and historical mode',()=>{
  for(const replace of [{regex:'^Fixture .*,'},{regex:'Fixture opening,'},{regex:'^Fixture opening,$'},{regex:'^Fixture opening,',flags:'i'},{regex:'^Fixture opening,',index:0}]){
   expect(()=>applyMods({entries:['Fixture opening, first']},{entries:{...mod,replace}},opts)).toThrow();
  }
  expect(()=>applyMods({entries:['Fixture opening, first']},{entries:mod})).toThrow();
  expect(()=>applyMods({entries:['Fixture opening, first']},{entries:mod},{functional:true,creature:true})).toThrow();
  expect(()=>applyMods({trait:['Fixture opening, first']},{trait:mod},opts)).toThrow();
 });
 test('resolves selected concrete copy with lineage and reports rejected selectors without raw values',()=>{
  const parent={name:'Fixture Parent',source:'XDMG',rarity:'rare',entries:['Fixture opening, first','Fixture tail']};
  const child={name:'Fixture Child',source:'XDMG',_copy:{name:parent.name,source:parent.source,_mod:{entries:mod}}};
  // An unresolved copy is routed by its own declared classification.
  const bad={name:'Fixture Bad',source:'XDMG',rarity:'rare',_copy:{...child._copy,_mod:{entries:{...mod,replace:{regex:'PRIVATE_FIXTURE_REGEX.*'}}}}};
  const s=fixture([], [parent,child,bad],[]);
  const selected=[0,1,2].map(index=>({path:'data/items.json',kind:'item',index,sourceId:JSON.stringify(['main','XDMG'])}));
  const r=buildFunctionalItems(s,selected);
  expect(r.magic.counts.XDMG).toMatchObject({inputs:3,convertedRows:2,blockedRows:1,outputs:2,blockCodes:{unsupportedModSelector:1}});
  expect(r.equipment.diagnostics).toEqual([]);
  const pack=r.magic.packs[0],item=pack.items.find((i:any)=>i.name==='Fixture Child');
  expect(item.payload.mechanics.upstreamItem.entries).toEqual(['Fixture replacement','Fixture tail']);
  expect(item.provenance.lineage).toHaveLength(1);
  expect(stageImportV3(pack).ok).toBe(true);
  const summary=summarizeRuns([{stage:'a5.4',result:r.magic}])['a5.4'];
  expect(summary.modifierDiagnostics).toEqual({'unsupportedModSelector:replaceArr:entries:array:regex':1});
  expect(JSON.stringify(summary)).not.toContain('PRIVATE_FIXTURE_REGEX');
 });
});

describe('functional item selected caption and prose replacement',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const mod={mode:'replaceTxt',replace:'Fixture Object',with:'Fixture Device',props:[null,'caption']};
 const opts={functional:true,item:true};
 const entries=['A Fixture Object and {@item Fixture Object}.',{type:'table',caption:'Fixture Object table',colLabels:['Fixture Object'],rows:[['Fixture Object']]},{type:'entries',name:'Fixture Object',entries:['Fixture Object']}];
 test('changes only selected strings and table captions, preserving inline tags and other fields',()=>{
  const before=JSON.stringify(entries),out=applyMods({entries:JSON.parse(before)},{entries:mod},opts);
  expect(out.entries).toEqual(['A Fixture Device and {@item Fixture Object}.',{...entries[1] as object,caption:'Fixture Device table'},entries[2]]);
  expect(JSON.stringify(entries)).toBe(before);
  for(const extra of [{props:['caption']},{props:[null,'rows']},{flags:'i'},{replace:'Fixture .*'},{with:'$1'}]){
   expect(()=>applyMods({entries:JSON.parse(before)},{entries:{...mod,...extra}},opts)).toThrow();
  }
  expect(()=>applyMods({entries:JSON.parse(before)},{entries:mod})).toThrow();
  expect(()=>applyMods({entries:[{type:'table',caption:['Fixture Object']}]},{entries:mod},opts)).toThrow();
 });
 test('selected copy stages with exact lineage and scoped replacement',()=>{
  const parent={name:'Fixture Parent',source:'XDMG',rarity:'rare',entries};
  const child={name:'Fixture Child',source:'XDMG',_copy:{name:parent.name,source:parent.source,_mod:{entries:mod}}};
  const r=buildFunctionalItems(fixture([], [parent,child],[]),[0,1].map(index=>({path:'data/items.json',kind:'item',index,sourceId:JSON.stringify(['main','XDMG'])})));
  expect(r.magic.counts.XDMG).toMatchObject({inputs:2,convertedRows:2,blockedRows:0,outputs:2});
  const pack=r.magic.packs[0],i=pack.items.find((x:any)=>x.name==='Fixture Child');
  expect(i.payload.mechanics.upstreamItem.entries[1].caption).toBe('Fixture Device table');
  expect(i.provenance.lineage).toHaveLength(1);
  expect(stageImportV3(pack).ok).toBe(true);
 });
});

describe('functional typed base item with upstream unknown rarity',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const blade={...base,source:'PHB',edition:'classic',type:'M',rarity:'unknown'};
 const armor={name:'Fixture Unknown Armor',source:'PHB',edition:'classic',type:'MA',armor:true,ac:14,rarity:'unknown',value:1000,weight:10};
 const enchant={...template,inherits:{...template.inherits,source:'DMG'}};
 const mount={name:'Fixture Mount Unknown',requires:[{armor:true}],inherits:{source:'PHB',type:'TAH',rarity:'none',nameSuffix:' Mount',barding:true,valueMult:4,weightMult:2,valueExpression:'[[baseItem.value]] * 4',weightExpression:'[[baseItem.weight]] * 2'}};
 const pick=(kind:string,index:number,code:string)=>({path:kind==='baseitem'?'data/items-base.json':kind==='item'?'data/items.json':'data/magicvariants.json',kind,index,sourceId:JSON.stringify(['main',code])});
 test('emits mundane typed bases and eligible variants without overwriting rarity or provenance',()=>{
  const bases=[blade,armor],before=JSON.stringify(bases);
  const r=buildFunctionalItems(fixture([enchant,mount],[],bases),[pick('baseitem',0,'PHB'),pick('baseitem',1,'PHB'),pick('magicvariant',0,'DMG'),pick('magicvariant',1,'PHB')]);
  expect(r.equipment.counts.PHB).toMatchObject({inputs:3,convertedRows:3,blockedRows:0,outputs:3,variantCandidates:1,variantBlocked:0});
  expect(r.magic.counts.DMG).toMatchObject({inputs:1,convertedRows:1,outputs:1,variantCandidates:1,variantBlocked:0});
  const pack=r.equipment.packs[0],direct=pack.items.filter((i:any)=>i.kind!=='equipment');
  expect(direct.map((i:any)=>i.kind).sort()).toEqual(['armor','weapon']);
  for(const i of direct){
   expect(i.payload.mechanics.upstreamItem.rarity).toBe('unknown');
   expect(i.metadata.itemClassificationEvidence).toMatchObject({field:'rarity',value:'unknown',activation:'review-required'});
   expect(i.metadata.reviewCodes).toContain('unknownBaseRarityPending');
  }
  const barding=pack.items.find((i:any)=>i.kind==='equipment'),variant=r.magic.packs[0].items[0];
  expect(barding.payload).toMatchObject({cost:{amount:40,unit:'GP'},weight:20,mechanics:{baseItem:{rarity:'unknown'}}});
  for(const i of [barding,variant]){
   expect(i.metadata.variantBase.classificationEvidence).toMatchObject({value:'unknown',activation:'review-required'});
   expect(i.metadata.reviewCodes).toContain('unknownBaseRarityPending');
  }
  expect(variant.payload.rarity).toBe('uncommon');
  expect(stageImportV3(pack).ok).toBe(true);
  expect(stageImportV3(r.magic.packs[0]).ok).toBe(true);
  expect(JSON.stringify(bases)).toBe(before);
 });
 test('does not confuse magical rarity or conflicting and untyped records with eligible bases',()=>{
  for(const extra of [{rarity:'unknown (magic)'},{rarity:'rare'},{wondrous:true},{magic:true},{reqAttune:true},{weapon:false},{armor:true},{type:'G'}]){
   const r=buildFunctionalItems(fixture([enchant],[],[{...blade,...extra}]),[pick('baseitem',0,'PHB'),pick('magicvariant',0,'DMG')]);
   expect(r.equipment.packs).toEqual([]);
   expect(r.magic.counts.DMG).toMatchObject({outputs:0,blockedRows:1});
  }
  const r=buildFunctionalItems(fixture([],[blade],[]),[pick('item',0,'PHB')]);
  expect(r.magic.counts.PHB).toMatchObject({outputs:1});
  expect(r.magic.packs[0].items[0].kind).toBe('magicItem');
 });
});

describe('functional weapon treatment with missing base price',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const {value,...rest}=base;
 const missing={...rest,source:'PHB',edition:'classic',type:'M'};
 const treatment=(name:string,source:string,surcharge:number)=>({name,edition:'classic',requires:[{weapon:true}],excludes:{net:true},inherits:{source,namePrefix:name+' ',rarity:'unknown',valueExpression:'[[baseItem.value]] + '+surcharge}});
 const silver=treatment('Silvered Weapon','PHB',10000),adamantine=treatment('Adamantine Weapon','XGE',50000);
 const pick=(index:number,code:string)=>({path:'data/magicvariants.json',kind:'magicvariant',index,sourceId:JSON.stringify(['main',code])});
 test('retains unevaluated surcharge without inventing a base price, and preserves exact known values',()=>{
  const priced={...missing,name:'Fixture Priced',value:2000};
  const zero={...missing,name:'Fixture Free',value:0};
  const bases=[missing,priced,zero],before=JSON.stringify(bases);
  const r=buildFunctionalItems(fixture([silver,adamantine],[],bases),[pick(0,'PHB'),pick(1,'XGE')]);
  for(const [source,surcharge] of [['PHB',10000],['XGE',50000]] as const){
   expect(r.magic.counts[source]).toMatchObject({inputs:1,partialRows:1,outputs:3,variantBlocked:0});
   const pack=r.magic.packs.find((p:any)=>p.source.id==='upstream:main:'+source);
   const noPrice=pack.items.find((i:any)=>i.metadata.variantBase.name===missing.name);
   expect(noPrice.payload).not.toHaveProperty('cost');
   expect(noPrice.payload.mechanics.upstreamItem).not.toHaveProperty('value');
   expect(noPrice.payload.mechanics.baseItem).not.toHaveProperty('value');
   expect(noPrice.metadata.variantTransformEvidence.pendingExpressions).toEqual([{field:'value',expression:'[[baseItem.value]] + '+surcharge,missingOperand:'baseItem.value',status:'review-required'}]);
   expect(noPrice.metadata.reviewCodes).toEqual(expect.arrayContaining(['costMissing','variantBaseValueMissingPending','variantTransformSemanticsPending']));
   for(const [b,amount] of [[priced,(surcharge+2000)/100],[zero,surcharge/100]] as const){
    const i=pack.items.find((i:any)=>i.metadata.variantBase.name===b.name);
    expect(i.payload.cost).toEqual({amount,unit:'GP'});
    expect(i.metadata.variantTransformEvidence).not.toHaveProperty('pendingExpressions');
   }
   expect(stageImportV3(pack).ok).toBe(true);
  }
  expect(JSON.stringify(bases)).toBe(before);
 });
 test('rejects malformed, unrelated and unsupported missing operands; historical mode remains strict',()=>{
  const opts=()=>({functional:true,pendingExpressions:[]});
  for(const t of [{...silver,name:'Other'},{...silver,edition:'one'},{...silver,inherits:{...silver.inherits,valueExpression:'[[baseItem.value]] + 2'}},{...silver,inherits:{...silver.inherits,source:'DMG'}},{...silver,inherits:{...silver.inherits,rarity:'rare'}}]){
   expect(()=>expand(missing,t,opts())).toThrow('unsupportedVariantTransform');
  }
  for(const b of [{...missing,value:null},{...missing,value:-1},{...missing,value:'unknown'},{...missing,net:true},{...missing,weapon:false}]){
   expect(()=>expand(b,silver,opts())).toThrow('unsupportedVariantTransform');
  }
  expect(()=>expand(missing,silver,{functional:true})).toThrow('unsupportedVariantTransform');
  expect(()=>expand(missing,silver)).toThrow('unsupportedVariantTransform');
  const {weight,...noWeight}=missing;
  expect(()=>expand(noWeight,{...silver,inherits:{...silver.inherits,weightExpression:'[[baseItem.weight]] * 2'}},opts())).toThrow('unsupportedVariantTransform');
 });
});

describe('functional existing unknown rarity reconciliation',()=>{
 const {buildFunctionalItems}=require('../../scripts/5etools/functional-item-converter');
 const {physicalId}=require('../../scripts/5etools/equipment-converter');
 const row={name:'Fixture Mundane',source:'XDMG',edition:'one',type:'G|XPHB',rarity:'unknown',value:100,entries:['Fixture']};
 const pick=(kind:string,index:number,code='XDMG')=>({path:kind==='item'?'data/items.json':'data/magicvariants.json',kind,index,sourceId:JSON.stringify(['main',code])});
 const run=(rows:Record<string,unknown>[],templates:Record<string,unknown>[]=[],bases:Record<string,unknown>[]=[base])=>
  buildFunctionalItems(fixture(templates,rows,bases),[...rows.map((r,index)=>pick('item',index,String(r.source))),...templates.map((_,index)=>pick('magicvariant',index))]);
 test('retains original magic ID and emits a review-only typed target without duplicate records',()=>{
  const before=JSON.stringify(row),r=run([row]),p=r.magic.packs[0],i=p.items[0],m=i.metadata.classificationReconciliation;
  const old=buildPilot(fixture([], [row]),['XDMG']).packs[0].items[0];
  expect(i.id).toBe(old.id);
  expect(i.kind).toBe('magicItem');
  expect(r.equipment.packs).toEqual([]);
  expect(r.magic.counts.XDMG).toMatchObject({inputs:1,partialRows:1,outputs:1,blockedRows:0});
  expect(m).toMatchObject({status:'proposal',rarity:'unknown',activation:'review-required',migrationAuthorized:false,
   from:{id:i.id,kind:'magicItem',canonicalKey:i.identity.canonicalKey},
   target:{id:physicalId('XDMG','equipment',row.name),kind:'equipment',canonicalKey:'equipment:fixture mundane',payload:{cost:{amount:1,unit:'GP'}}}});
  expect(m.target.payload.mechanics).not.toHaveProperty('upstreamItem');
  expect(i.metadata.reviewCodes).toContain('itemKindMigrationPending');
  expect(i.payload.mechanics.upstreamItem).toEqual(row);
  expect(stageImportV3(p).ok).toBe(true);
  const candidate={...i,id:m.target.id,kind:m.target.kind,identity:{...i.identity,canonicalKey:m.target.canonicalKey},
   payload:{...m.target.payload,mechanics:{...m.target.payload.mechanics,upstreamItem:row}}};
  expect(stageImportV3({...p,items:[candidate]}).ok).toBe(true);
  expect(JSON.stringify(row)).toBe(before);
  expect(run([row])).toEqual(r);
 });
 test('detects competing variant and concrete candidates and already emitted target IDs',()=>{
  const t={...template,name:'Fixture Treatment',edition:'one',inherits:{...template.inherits,rarity:'unknown',nameSuffix:' Treated',reqAttune:false}};
  const treated={...base,source:'XDMG',name:base.name+' Treated',rarity:'unknown'};
  const r=run([treated],[t]),items=r.magic.packs.flatMap((p:any)=>p.items);
  expect(items).toHaveLength(2);
  for(const i of items)expect(i.metadata.classificationReconciliation).toMatchObject({status:'collisionReviewRequired',collision:{existingOutput:false,competingProposals:2},migrationAuthorized:false});
  const occupied=run([{...treated,rarity:'none'}],[t]);
  expect(occupied.magic.packs[0].items[0].metadata.classificationReconciliation).toMatchObject({status:'collisionReviewRequired',collision:{existingOutput:true,competingProposals:1}});
  expect(occupied.equipment.packs[0].items).toHaveLength(1);
 });
 test('separates exact unknown from magical rarity, conflicting evidence and unresolved projections',()=>{
  for(const extra of [{wondrous:true},{magic:true},{mundane:false},{reqAttune:true}]){
   expect(run([{...row,...extra}]).magic.packs[0].items[0].metadata.classificationReconciliation).toMatchObject({status:'conflictingEvidence',migrationAuthorized:false});
  }
  const {type,...untyped}=row;
  expect(run([untyped]).magic.packs[0].items[0].metadata.classificationReconciliation).toMatchObject({status:'projectionBlocked',code:'equipmentTypeUnresolved'});
  expect(run([{...row,rarity:'unknown (magic)'}]).magic.packs[0].items[0].metadata).not.toHaveProperty('classificationReconciliation');
 });
});
