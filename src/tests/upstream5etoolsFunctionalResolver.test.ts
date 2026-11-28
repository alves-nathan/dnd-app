import {stageImportV3} from '../compendium/importV3Staging';
const {identity,makeResolver}=require('../../scripts/5etools/resolver');
const {createFunctionalResolver,expandFunctionalVersions}=require('../../scripts/5etools/functional-resolver');
const {buildFunctionalIndexed}=require('../../scripts/5etools/functional-indexed-converter');
const commit='a'.repeat(40),blob='b'.repeat(40);
function fixture(monsters:Record<string,unknown>[],templates:unknown[]=[]){
 const data:Record<string,unknown>={
  'data/books.json':{book:[{source:'NEW',name:'Fixture',published:'2025-01-01',edition:'one'}]},
  'data/bestiary/index.json':{NEW:'bestiary-new.json'},
  'data/bestiary/bestiary-new.json':{monster:monsters},
  'data/bestiary/template.json':{monsterTemplate:templates,legendaryGroupTemplate:[]}
 };
 return {commit,files:new Map(Object.keys(data).map(p=>[p,blob])),readJson:(p:string)=>data[p]};
}
const beast=(name:string,extra:Record<string,unknown>={})=>({name,source:'NEW',size:['M'],type:'beast',ac:[12],hp:{average:9,formula:'2d8'},speed:{walk:30},str:10,dex:10,con:10,int:3,wis:10,cha:6,cr:'1/4',...extra});
function record(entity:Record<string,unknown>,index=0){
 const key=identity('monster',entity);
 return {id:JSON.stringify(['main',key]),key,kind:'monster',origin:'main',path:'data/bestiary/bestiary-new.json',index,blob,entity};
}
describe('functional structural resolution and variant emission',()=>{
 test('applies exact external template with child root precedence, ordered mods and provenance',()=>{
  const base=beast('Base',{trait:[{name:'Original',entries:['Fixture']}]}),child={name:'Child',source:'NEW',ac:[14],_copy:{name:'Base',source:'NEW',_templates:[{name:'Fixture Template',source:'NEW'}],_mod:{trait:{mode:'appendArr',items:[{name:'Child trait',entries:['Fixture']}]}}}};
  const template={name:'Fixture Template',source:'NEW',apply:{_root:{ac:[17],speed:{walk:40}},_mod:{trait:{mode:'appendArr',items:[{name:'Template trait',entries:['Fixture']}]}}}};
  const snapshot=fixture([base,child],[template]),records=[record(base),record(child,1)];
  expect(()=>makeResolver(records).resolve(records[1])).toThrow();
  const resolved=createFunctionalResolver(snapshot,records).resolve(records[1]);
  expect(resolved.entity.ac).toEqual([14]);expect(resolved.entity.speed).toEqual({walk:40});
  expect(resolved.entity.trait.map((x:any)=>x.name)).toEqual(['Original','Child trait','Template trait']);
  expect(resolved.templateLineage[0]).toMatchObject({path:'data/bestiary/template.json',index:0,blob});
  expect(resolved.lineage).toEqual([records[0].id]);
  const r=buildFunctionalIndexed(snapshot,'monster',['NEW']),item=r.packs[0].items.find((i:any)=>i.name==='Child');
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  expect(item.metadata.externalTemplateLineage).toEqual(resolved.templateLineage);
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
 });
 test('emits base and same-source versions, retains explicit pending foreign source and collisions',()=>{
  const parent=beast('Base',{_versions:[{name:'Variant',source:'NEW',_mod:{_:{mode:'setProp',prop:'ac',value:[15]}}},{name:'Foreign',source:'OTHER'},{name:'Existing',source:'NEW'},{name:'Duplicate',source:'NEW'},{name:'Duplicate',source:'NEW'}]});
  const snapshot=fixture([parent,beast('Existing')]),r=buildFunctionalIndexed(snapshot,'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionCandidates:5,versionsConverted:1,versionsBlocked:4,blockCodes:{versionSourceSelectionPending:1,versionIdentityCollision:3}});
  const items=r.packs[0].items,variant=items.find((i:any)=>i.name==='Variant');
  expect(items.map((i:any)=>i.name).sort()).toEqual(['Base','Existing','Variant']);
  expect(variant.payload.armorClass).toBe(15);
  expect(variant.metadata.versionOrigin).toMatchObject({parentKey:identity('monster',parent),containerIndex:0,implementation:null});
  expect(variant.provenance).toMatchObject({index:0,entityKey:identity('monster',parent),sourceCode:'NEW'});
  expect(items.find((i:any)=>i.name==='Base').payload.mechanics.upstreamVersionContainer).toHaveLength(5);
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
  expect(buildFunctionalIndexed(snapshot,'monster',['NEW'])).toEqual(r);
 });
 test('fails closed for missing template, cycles and unsafe template roots',()=>{
  const base=beast('Base'),child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Missing',source:'NEW'}]}};
  const rows=[record(base),record(child,1)];
  expect(()=>createFunctionalResolver(fixture([base,child]),rows).resolve(rows[1])).toThrow('missingTemplate');
  const unsafe={name:'Missing',source:'NEW',apply:{_root:{name:'Other'}}};
  expect(()=>createFunctionalResolver(fixture([base,child],[unsafe]),rows).resolve(rows[1])).toThrow('unsafeTemplateRoot');
  const cycle=record({...child,_copy:{...child._copy,name:'Child'}});
  expect(()=>createFunctionalResolver(fixture([]),[cycle]).resolve(cycle)).toThrow();
 });
 test('preserves abstract implementation coordinates and does not implicitly inherit version containers',()=>{
  const parent=beast('Base',{_versions:[{_abstract:{name:'{{label}}',source:'NEW'},_implementations:[{_variables:{label:'Variant A'}},{_variables:{label:'Variant B'}}]}]});
  const r=record(parent),resolved=createFunctionalResolver(fixture([parent]),[r]).resolve(r);
  const expanded=expandFunctionalVersions(r,resolved,new Set([r.id]));
  expect(expanded.candidates.map((v:any)=>[v.entity.name,v.containerIndex,v.implementation])).toEqual([['Variant A',0,0],['Variant B',0,1]]);
  const child=record({name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_preserve:{'*':true}}},1);
  expect(()=>createFunctionalResolver(fixture([]),[r,child]).resolve(child)).toThrow();
 });
});

describe('functional copy operations',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 test('adds attack/DC tags, renames entries, prefixes strings and floors numeric scaling only in functional mode',()=>{
  const entity={name:'Fixture',trait:[{name:'Old Trait',entries:['Old prose {@hit +4} {@dc 12|CON} {@damage 1d6}',{type:'entries',entries:['{@hit -1}']}]}],skill:{arcana:'+5'},label:'core'};
  const mods={trait:[{mode:'replaceName',replace:'Old',with:'New'},{mode:'scalarAddHit',scalar:2},{mode:'scalarAddDc',scalar:1}],skill:{mode:'scalarMultProp',prop:'arcana',scalar:0.5,floor:true},_:{mode:'prefixSuffixStringProp',prop:'label',prefix:'pre-',suffix:'-post'}};
  expect(()=>applyMods(JSON.parse(JSON.stringify(entity)),mods)).toThrow();
  const out=applyMods(JSON.parse(JSON.stringify(entity)),mods,{functional:true});
  expect(out.trait[0]).toEqual({name:'New Trait',entries:['Old prose {@hit 6} {@dc 13} {@damage 1d6}',{type:'entries',entries:['{@hit 1}']}]});
  expect(out.skill.arcana).toBe('+2');expect(out.label).toBe('pre-core-post');
  expect(entity.trait[0].name).toBe('Old Trait');
 });
 test('keeps unsafe modifiers and dynamic expressions blocked',()=>{
  const entity={trait:[{name:'Fixture',entries:['{@hit 3}']}]};
  expect(()=>applyMods(entity,{trait:{mode:'replaceName',replace:'F.*',with:'X'}},{functional:true})).toThrow();
  expect(()=>applyMods(entity,{_:{mode:'prefixSuffixStringProp',prop:'__proto__.polluted',prefix:'x'}},{functional:true})).toThrow();
  expect(()=>applyMods(entity,{trait:{mode:'scalarAddHit',scalar:1,extra:'unknown'}},{functional:true})).toThrow();
  expect(()=>applyMods(entity,{trait:{mode:'replaceName',replace:'Fixture',with:'<$name$>'}},{functional:true})).toThrow();
 });
 test('uses extended operations inside external templates and nested versions',()=>{
  const base=beast('Base',{trait:[{name:'Old Trait',entries:['{@hit 4}']}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Fixture Template',source:'NEW'}]},_versions:[{name:'Version',source:'NEW',_mod:{trait:{mode:'scalarAddHit',scalar:1}}}]};
  const template={name:'Fixture Template',source:'NEW',apply:{_mod:{trait:{mode:'scalarAddHit',scalar:2}}}};
  const rows=[record(base),record(child,1)],snapshot=fixture([base,child],[template]),resolved=createFunctionalResolver(snapshot,rows).resolve(rows[1]);
  expect(resolved.entity.trait[0].entries).toEqual(['{@hit 6}']);
  const v=expandFunctionalVersions(rows[1],resolved,new Set(rows.map(r=>r.id)));
  expect(v.candidates[0].entity.trait[0].entries).toEqual(['{@hit 7}']);
 });
});

test('binds cross-source versions to selected source and parent, preserves target pack and exact provenance',()=>{
 const {describeVersionScope,versionAuthorization}=require('../../scripts/5etools/functional-version-scope');
 const {assembleReviewConversion}=require('../../scripts/5etools/functional-convert');
 const {digest}=require('../../scripts/5etools/integrated-review');
 const parent=beast('Base',{_versions:[{name:'Foreign',source:'OTHER'},{name:'Excluded',source:'NO'}]});
 const snapshot=fixture([parent]);
 const descriptor={origin:'main',path:'data/bestiary/bestiary-new.json',kind:'monster',index:0,blob,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main','NEW']),disposition:'included',valueFingerprint:digest(parent)};
 const decisions=new Map([['["main","NEW"]','include'],['["main","OTHER"]','include'],['["main","NO"]','exclude']]);
 const row={...descriptor,versions:describeVersionScope(descriptor,parent,decisions)};
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits:{main:commit,homebrew:'b'.repeat(40),application:'c'.repeat(40)},bindings:{corpus:'fixture',scope:'fixture'},rows:[row]};
 const plan={...body,fingerprint:digest(body)};
 const r=buildFunctionalIndexed(snapshot,'monster',['NEW'],versionAuthorization(plan));
 expect(r.counts.NEW).toMatchObject({total:1,converted:1,versionsConverted:1,versionsBlocked:1});
 expect(r.packs.map((p:any)=>p.source.id)).toEqual(['upstream:main:NEW','upstream:main:OTHER']);
 const foreign=r.packs[1].items[0];
 expect(foreign.provenance).toMatchObject({entityKey:identity('monster',parent),sourceCode:'OTHER',index:0});
 const assembled=assembleReviewConversion(plan,[{stage:'a5.2',kinds:['creatureStatBlock'],result:r}],stageImportV3);
 expect(assembled.manifest.counts).toMatchObject({partialReview:1,exportedItems:2});
 expect(assembled.manifest.ledger[0].versions.map((v:any)=>[v.disposition,v.outputs.length])).toEqual([['included',1],['excluded',0]]);
 foreign.metadata.versionOrigin.specFingerprint='tampered';
 expect(()=>assembleReviewConversion(plan,[{stage:'a5.2',kinds:['creatureStatBlock'],result:r}],stageImportV3)).toThrow('functionalConversionProvenanceMismatch');
 const excluded={...descriptor,disposition:'excluded'};
 expect(describeVersionScope(excluded,parent,decisions).every((v:any)=>v.disposition==='parentNotIncluded')).toBe(true);
});

describe('functional creature variable and proficiency transformations',()=>{
 test('evaluates only supported variables against the merged pre-mod stat block',()=>{
  const base=beast('Base',{str:16,cha:14,cr:'5',trait:[{name:'Fixture trait',entries:['Original']}]});
  const child={name:'Child Beast',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Fixture template',source:'NEW'}],_mod:{str:{mode:'setProp',value:20},trait:{mode:'appendArr',items:[{name:'Fixture attack',entries:['<$title_short_name$> uses {@hit <$to_hit__str$>} and {@dc <$spell_dc__cha$>}; <$damage_avg__2.5+str$> ({@damage 1d4<$damage_mod__str$>}).']}]}}}};
  const template={name:'Fixture template',source:'NEW',apply:{_root:{cha:18},_mod:{_:{mode:'addSaves',saves:{str:1,cha:2}}}}};
  const snapshot=fixture([base,child],[template]),rows=[record(base),record(child,1)];
  const result=createFunctionalResolver(snapshot,rows).resolve(rows[1]);
  expect(result.entity.trait[1].entries).toEqual(['The child beast uses {@hit +6} and {@dc 15}; 5 ({@damage 1d4 + 3}).']);
  expect(result.entity.str).toBe(20);
  expect(result.entity.save).toEqual({str:'+8',cha:'+10'});
  expect(result.templateLineage).toHaveLength(1);
  const converted=buildFunctionalIndexed(snapshot,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
 test('adds exact skill bonuses without reducing existing values and caps size',()=>{
  const {applyMods}=require('../../scripts/5etools/resolver');
  const e=beast('Fixture',{str:14,dex:8,cr:'9',size:['H','M'],skill:{athletics:'+12'}});
  const m={_:[{mode:'addSkills',skills:{athletics:1,stealth:2}},{mode:'maxSize',max:'L'}]};
  expect(()=>applyMods(JSON.parse(JSON.stringify(e)),m)).toThrow();
  const out=applyMods(JSON.parse(JSON.stringify(e)),m,{functional:true,creature:true});
  expect(out.skill).toEqual({athletics:'+12',stealth:'+7'});
  expect(out.size).toEqual(['M']);
  expect(()=>applyMods({...e,cr:'unknown'},m,{functional:true,creature:true})).toThrow();
  expect(()=>applyMods(e,{_:{mode:'addSkills',skills:{constructor:1}}},{functional:true,creature:true})).toThrow();
 });
 test('does not evaluate arbitrary expressions or unknown variables, and allows a monster version level as data',()=>{
  const {applyMods}=require('../../scripts/5etools/resolver');
  const parent=beast('Fixture',{_versions:[{name:'Variant',source:'NEW',level:3,_mod:{trait:{mode:'appendArr',items:[{name:'Dynamic trait',entries:['<$title_short_name$> {@dc <$dc__str$>}']}]}}}]});
  const r=record(parent),resolved=createFunctionalResolver(fixture([parent]),[r]).resolve(r);
  const v=expandFunctionalVersions(r,resolved,new Set([r.id]));
  expect(v.diagnostics).toEqual([]);
  expect(v.candidates[0].entity.level).toBe(3);
  expect(v.candidates[0].entity.trait[0].entries).toEqual(['The variant {@dc 10}']);
  for(const token of ['<$damage_avg__1+process.exit()$>','<$unknown$>','<$dc__foo$>']){
   expect(()=>applyMods(beast('Fixture'),{trait:{mode:'appendArr',items:[{name:'Fixture',entries:[token]}]}},{functional:true,creature:true})).toThrow();
  }
 });
});

describe('functional version source metadata',()=>{
 const {previewVersion}=require('../../scripts/5etools/variant-lineage');
 test('preserves string referenceSources and filters only matching source metadata records',()=>{
  const parent=beast('Fixture',{referenceSources:['REF','NEW',{source:'NEW',page:2},{source:'OTHER',page:3}],additionalSources:[{source:'NEW'},{source:'ADD',page:4}],otherSources:[{source:'NEW'}],_versions:[{name:'Variant',source:'NEW'}]});
  const row=record(parent),resolved=createFunctionalResolver(fixture([parent]),[row]).resolve(row),spec=(parent as Record<string,unknown>)._versions;
  expect(()=>previewVersion(row,resolved.entity,(spec as any[])[0],new Set([row.id]))).toThrow('invalidVersionSources');
  const expanded=expandFunctionalVersions(row,resolved,new Set([row.id]));
  expect(expanded.diagnostics).toEqual([]);
  expect(expanded.candidates).toHaveLength(1);
  const v=expanded.candidates[0].entity;
  expect(v.referenceSources).toEqual(['REF','NEW',{source:'OTHER',page:3}]);
  expect(v.additionalSources).toEqual([{source:'ADD',page:4}]);
  expect(v).not.toHaveProperty('otherSources');
  expect((parent as Record<string,unknown>).referenceSources).toEqual(['REF','NEW',{source:'NEW',page:2},{source:'OTHER',page:3}]);
  const converted=buildFunctionalIndexed(fixture([parent]),'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:1,converted:1,versionsConverted:1});
  expect(converted.diagnostics).toEqual([]);
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
 test('keeps malformed values and string publication metadata outside referenceSources blocked',()=>{
  for(const fields of [{referenceSources:['']},{referenceSources:[' REF ']},{referenceSources:[null]},{referenceSources:[{}]},{referenceSources:[42]},{referenceSources:'REF'},{additionalSources:['REF']},{otherSources:['REF']}]){
   const parent=beast('Fixture',{...fields,_versions:[{name:'Variant',source:'NEW'}]});
   const row=record(parent),r=expandFunctionalVersions(row,createFunctionalResolver(fixture([parent]),[row]).resolve(row),new Set([row.id]));
   expect(r.candidates).toEqual([]);
   expect(r.diagnostics).toEqual([expect.objectContaining({code:'invalidVersionSources'})]);
  }
 });
});

describe('functional creature sense and spell-list modifiers',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 test('upgrades senses monotonically and appends only declared daily spells',()=>{
  const base=beast('Base',{senses:['darkvision 60 ft.','blindsight 30 ft. (blind beyond this radius)'],spellcasting:[{name:'Fixture casting',daily:{'1e':['{@spell fixture a}']},will:['{@spell fixture b}']},{name:'Other casting',daily:{'1e':['{@spell fixture c}']}}]});
  const mods={_:[{mode:'addSenses',senses:[{type:'darkvision',range:120},{type:'blindsight',range:10},{type:'tremorsense',range:20}]},{mode:'addSpells',daily:{'1e':['{@spell fixture d}'],'3':['{@spell fixture e}']}}]};
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Fixture template',source:'NEW'}]}};
  const template={name:'Fixture template',source:'NEW',apply:{_mod:mods}},snapshot=fixture([base,child],[template]),rows=[record(base),record(child,1)];
  const before=JSON.stringify(base),out=createFunctionalResolver(snapshot,rows).resolve(rows[1]);
  expect(out.entity.senses).toEqual(['darkvision 120 ft.','blindsight 30 ft. (blind beyond this radius)','tremorsense 20 ft.']);
  expect(out.entity.spellcasting[0]).toEqual({name:'Fixture casting',daily:{'1e':['{@spell fixture a}','{@spell fixture d}'],'3':['{@spell fixture e}']},will:['{@spell fixture b}']});
  expect(out.entity.spellcasting[1]).toEqual({name:'Other casting',daily:{'1e':['{@spell fixture c}']}});
  expect(out.templateLineage).toHaveLength(1);
  expect(JSON.stringify(base)).toBe(before);
  const converted=buildFunctionalIndexed(snapshot,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
  expect(()=>applyMods(JSON.parse(before),mods)).toThrow();
  expect(applyMods({}, {_:{mode:'addSenses',senses:{type:'darkvision',range:60}}},options).senses).toEqual(['darkvision 60 ft.']);
 });
 test('replaces exact slot spells in versions, preserving slots and other spellcasting traits',()=>{
  const base=beast('Base',{spellcasting:[{name:'Fixture casting',spells:{'3':{slots:2,spells:['{@spell zeta}','{@spell alpha}']},'4':{slots:1,spells:['{@spell other}']}}}],_versions:[{name:'Variant',source:'NEW',_mod:{_:{mode:'replaceSpells',spells:{'3':[{replace:'{@spell zeta}',with:['{@spell Beta}','{@spell gamma}']}],'9':[{replace:'{@spell missing}',with:'{@spell new}'}]}}}}]});
  const row=record(base),s=fixture([base]),resolved=createFunctionalResolver(s,[row]).resolve(row);
  const r=expandFunctionalVersions(row,resolved,new Set([row.id]));
  expect(r.diagnostics).toEqual([]);
  expect(r.candidates[0].entity.spellcasting[0].spells).toEqual({'3':{slots:2,spells:['{@spell alpha}','{@spell Beta}','{@spell gamma}']},'4':{slots:1,spells:['{@spell other}']}});
  const converted=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({versionsConverted:1});
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
 test('rejects unsupported spell shapes, dynamic selectors and missing exact targets',()=>{
  const source={spellcasting:[{spells:{'3':{slots:2,spells:['{@spell fixture}']}},daily:{'1e':['{@spell fixture}']}}]};
  for(const m of [
   {mode:'addSenses',senses:{type:'dark.*',range:60}},
   {mode:'addSenses',senses:{type:'darkvision',range:-1}},
   {mode:'addSpells',daily:{'0':['{@spell fixture}']}},
   {mode:'addSpells',daily:{'1e':[{entry:'fixture'}]}},
   {mode:'addSpells',unknown:['{@spell fixture}']},
   {mode:'addSpells',daily:{'1e':['{@spell fixture}']},name:'Other'},
   {mode:'replaceSpells',spells:{'3':[{replace:'{@spell absent}',with:'{@spell new}'}]}},
   {mode:'replaceSpells',spells:{'3':[{replace:'{@spell fixture}',with:'<$unknown$>'}]}},
   {mode:'replaceSpells',daily:{'1e':[{replace:'{@spell absent}',with:'{@spell new}'}]}}
  ])expect(()=>applyMods(JSON.parse(JSON.stringify(source)),{_:m},options)).toThrow();
  expect(()=>applyMods({}, {_:{mode:'addSpells',daily:{'1e':['{@spell fixture}']}}},options)).toThrow();
 });
});

describe('functional creature nested literal text transformations',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 const mods={'*':{mode:'replaceTxt',replace:'wolf',with:'fox',flags:'i'}};
 const entries=[{name:'Outer wolf',entries:['wolf {@spell wolf|PHB}',{type:'list',items:['WOLF',{type:'item',name:'Nested wolf',entry:'a wolf'}]},{type:'table',caption:'wolf table',colLabels:['wolf'],rows:[['Wolf',2]],colStyles:['text-center']}],headerEntries:['wolf header'],footerEntries:['wolf footer']}];
 test('walks nested entry values but does not change outer labels, tags or source input',()=>{
  const entity={name:'wolf',trait:entries,description:'wolf',actionHeader:['wolf header']};
  const before=JSON.stringify(entity);
  const out=applyMods(JSON.parse(before),mods,options);
  expect(out.name).toBe('wolf');expect(out.description).toBe('wolf');
  expect(out.trait[0]).toEqual({name:'Outer wolf',entries:['fox {@spell wolf|PHB}',{type:'list',items:['fox',{type:'item',name:'Nested fox',entry:'a fox'}]},{type:'table',caption:'fox table',colLabels:['fox'],rows:[['fox',2]],colStyles:['text-center']}],headerEntries:['fox header'],footerEntries:['fox footer']});
  expect(out.actionHeader).toEqual(['fox header']);
  expect(JSON.stringify(entity)).toBe(before);
  expect(()=>applyMods(JSON.parse(before),mods)).toThrow('Nested entry requires walker semantics');
  expect(()=>applyMods(JSON.parse(before),mods,{functional:true})).toThrow('Nested entry requires walker semantics');
 });
 test('resolves the same transformation in copied creatures and versions',()=>{
  const base=beast('Base',{trait:entries,_versions:[{name:'Version',source:'NEW',_mod:mods}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:mods}};
  const s=fixture([base,child]),rows=[record(base),record(child,1)];
  const resolver=createFunctionalResolver(s,rows),resolved=resolver.resolve(rows[1]);
  expect(resolved.entity.trait[0].entries[1].items[0]).toBe('fox');
  const versions=expandFunctionalVersions(rows[0],resolver.resolve(rows[0]),new Set(rows.map(r=>r.id)));
  expect(versions.diagnostics).toEqual([]);
  expect(versions.candidates[0].entity.trait).toEqual(resolved.entity.trait);
  const converted=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
 test('continues to reject regex patterns, unbalanced tags, structural mutations and unsafe nested keys',()=>{
  const entity={trait:entries};
  for(const m of [{replace:'wolf.*',with:'fox'},{replace:'wolf',with:'$1'},{replace:'wolf',with:'fox',tagInsensitive:true}]){
   expect(()=>applyMods(JSON.parse(JSON.stringify(entity)),{'*':{mode:'replaceTxt',...m}},options)).toThrow();
  }
  expect(()=>applyMods({trait:[{entries:['wolf {@spell wolf']}]},mods,options)).toThrow();
  expect(()=>applyMods({trait:[{entries:[{type:'list',items:['list']}]}]},{'*':{mode:'replaceTxt',replace:'list',with:'other'}},options)).toThrow();
  expect(()=>applyMods(JSON.parse('{"trait":[{"entries":[{"__proto__":{"value":"wolf"}}]}]}'),mods,options)).toThrow();
 });
});

describe('functional creature bounded text patterns',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 const mods={'*':[
  {mode:'replaceTxt',replace:'(^| )mage',with:'$1sage'},
  {mode:'replaceTxt',replace:'\\bthe guardian\\b',with:'the watcher',flags:'i'},
  {mode:'replaceTxt',replace:'(Amber|Azure) Ray',with:'Silver Ray'},
  {mode:'replaceTxt',replace:'(amber|azure)',with:'silver'}
 ]};
 const entries=['mage image mage. The Guardian and the guardians. Amber Ray; Azure Ray; azure. {@spell mage|NEW} mage.'];
 const entity={trait:[{name:'mage',entries}]};
 test('interprets finite patterns and only the supported whitespace capture while preserving inline tags',()=>{
  const result=applyMods(JSON.parse(JSON.stringify(entity)),mods,options);
  expect(result.trait[0]).toEqual({name:'mage',entries:['sage image sage. the watcher and the guardians. Silver Ray; Silver Ray; silver. {@spell mage|NEW} sage.']});
  expect(entity.trait[0].entries).toEqual(entries);
  expect(()=>applyMods(JSON.parse(JSON.stringify(entity)),mods)).toThrow();
  expect(()=>applyMods(JSON.parse(JSON.stringify(entity)),mods,{functional:true})).toThrow();
 });
 test('applies bounded operations to copy and nested version conversion',()=>{
  const base=beast('Base',{trait:entity.trait,_versions:[{name:'Variant',source:'NEW',_mod:mods}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:mods}};
  const s=fixture([base,child]),rows=[record(base),record(child,1)],resolver=createFunctionalResolver(s,rows);
  const converted=buildFunctionalIndexed(s,'monster',['NEW']);
  const v=expandFunctionalVersions(rows[0],resolver.resolve(rows[0]),new Set(rows.map(r=>r.id)));
  expect(v.diagnostics).toEqual([]);
  expect(v.candidates[0].entity.trait).toEqual(resolver.resolve(rows[1]).entity.trait);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
 test('rejects arbitrary operators and captures even if no entry fields are present',()=>{
  for(const [replace,withText] of [
   ['(a+)+','x'],['(a|b)*','x'],['\\bfoo.*\\b','x'],['(foo|bar)','$1'],
   ['(^| )mage','$2sage'],['(^| )mage','$1$&sage'],['(?=mage)','x'],
   ['(a|b|c|d|e|f|g|h|i)','x'],['(foo|bar)','{@spell fixture}']
  ])expect(()=>applyMods({}, {'*':{mode:'replaceTxt',replace,with:withText}},options)).toThrow();
  expect(()=>applyMods(JSON.parse(JSON.stringify(entity)),{'*':{mode:'replaceTxt',replace:'\\bmage\\b',with:'sage',tagInsensitive:true}},options)).toThrow();
 });
});

describe('functional creature XP scaling and optional bonus maps',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 const scale={mode:'scalarMultXp',scalar:0.5,floor:true};
 test('scales standard CR experience and explicit overrides without changing challenge',()=>{
  for(const [cr,xp] of [['0',5],['1/8',12],['1/4',25],['1/2',50],['5',900],['30',77500]]){
   expect(applyMods({cr},{_:scale},options).cr).toEqual({cr,xp});
  }
  expect(applyMods({cr:{cr:'5',xp:1201,lair:'6'}},{_:scale},options).cr).toEqual({cr:'5',xp:600,lair:'6'});
  expect(applyMods({cr:{cr:'0',xp:0}},{_:scale},options).cr).toEqual({cr:'0',xp:5});
  expect(()=>applyMods({cr:'5'},{_:scale})).toThrow();
  expect(()=>applyMods({cr:'Unknown'},{_:scale},options)).toThrow();
  expect(()=>applyMods({cr:{cr:'5',xp:'1200'}},{_:scale},options)).toThrow();
  for(const invalid of [{scalar:-1},{scalar:Infinity},{scalar:'0.5'},{floor:'yes'},{extra:true}]){
   expect(()=>applyMods({cr:'5'},{_:{...scale,...invalid}},options)).toThrow();
  }
  expect(()=>applyMods({cr:'1/8'},{_:{mode:'scalarMultXp',scalar:0.5}},options)).toThrow();
 });
 test('does not synthesize absent save or skill maps, but updates existing bonuses',()=>{
  const mods={save:{mode:'scalarAddProp',prop:'*',scalar:-2},skill:{mode:'scalarAddProp',prop:'*',scalar:-2}};
  expect(applyMods({},mods,options)).toEqual({});
  expect(applyMods({save:{dex:'+4'},skill:{stealth:'+1'}},mods,options)).toEqual({save:{dex:'+2'},skill:{stealth:'-1'}});
  expect(()=>applyMods({},mods)).toThrow();
  expect(()=>applyMods({},mods,{functional:true})).toThrow();
  expect(()=>applyMods({save:null},mods,options)).toThrow();
  expect(()=>applyMods({save:{dex:'special'}},mods,options)).toThrow();
  expect(()=>applyMods({}, {save:{...mods.save,prop:'dex'}},options)).toThrow();
  expect(()=>applyMods({}, {save:{...mods.save,scalar:'bad'}},options)).toThrow();
  expect(()=>applyMods({}, {unknown:mods.save},options)).toThrow();
 });
 test('applies XP and optional maps through an external template and preserves upstream evidence at staging',()=>{
  const base=beast('Base',{cr:'5',hp:{average:11,formula:'2d10'},skill:{stealth:'+4'}});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Fixture template',source:'NEW'}]}};
  const template={name:'Fixture template',source:'NEW',apply:{_mod:{_:scale,hp:{mode:'scalarMultProp',prop:'average',scalar:0.5,floor:true},save:{mode:'scalarAddProp',prop:'*',scalar:-2},skill:{mode:'scalarAddProp',prop:'*',scalar:-2}}}};
  const s=fixture([base,child],[template]),rows=[record(base),record(child,1)];
  const resolved=createFunctionalResolver(s,rows).resolve(rows[1]);
  expect(resolved.entity.cr).toEqual({cr:'5',xp:900});
  expect(resolved.entity.hp.average).toBe(5);
  expect(resolved.entity.skill).toEqual({stealth:'+2'});
  expect(resolved.entity).not.toHaveProperty('save');
  expect(base.cr).toBe('5');
  const converted=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  const item=converted.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Child');
  expect(item.payload.challenge).toBe('5');
  expect(item.payload.mechanics.upstreamCreature.cr).toEqual({cr:'5',xp:900});
  expect(item.metadata.reviewCodes).toContain('challengeVariantsPending');
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
});

describe('functional modifier diagnostics',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const {summarizeRuns}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const options={functional:true,creature:true};
 test('classifies unsupported operation and shape without exposing raw values',()=>{
  const secret='PRIVATE_FIXTURE_MARKER';
  let failure:any;
  try{applyMods({action:[{name:secret}]},{action:{mode:'calculateProp',formula:secret}},options);}catch(e){failure=e;}
  expect(failure.code).toBe('unsupportedModMode');
  expect(failure.modifierDiagnostic).toEqual({mode:'calculateProp',field:'action',shape:'array',selector:'none'});
  expect(JSON.stringify(failure.modifierDiagnostic)).not.toContain(secret);
  let other:any;
  try{applyMods({}, {[secret]:{mode:secret,prop:secret}},options);}catch(e){other=e;}
  expect(other.modifierDiagnostic).toEqual({mode:'other',field:'other',shape:'missing',selector:'literal'});
  let historical:any;
  try{applyMods({}, {action:{mode:'renameArr'} });}catch(e){historical=e;}
  expect(historical).not.toHaveProperty('modifierDiagnostic');
 });
 test('propagates first failing modifier from roots and versions into safe rehearsal aggregates',()=>{
  const mod={action:{mode:'calculateProp',formula:'1+1'}};
  const base=beast('Base',{action:[{name:'Fixture',entries:['Fixture']}],_versions:[{name:'Version',source:'NEW',_mod:mod}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:mod}};
  const s=fixture([base,child]),result=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(result.counts.NEW).toMatchObject({total:2,converted:1,blocked:1,versionsBlocked:1});
  expect(result.diagnostics).toHaveLength(2);
  for(const d of result.diagnostics)expect(d.modifierDiagnostic).toEqual({mode:'calculateProp',field:'action',shape:'array',selector:'none'});
  const summary=summarizeRuns([{stage:'a5.2',result}]);
  expect(summary['a5.2'].modifierDiagnostics).toEqual({'unsupportedModMode:calculateProp:action:array:none':2});
  expect(summary['a5.2'].diagnostics).toEqual({unsupportedModMode:2});
  const secret='PRIVATE_FIXTURE_MARKER';
  const injected=summarizeRuns([{stage:'a5.2',result:{packs:[],diagnostics:[{code:'invalidModTarget',path:secret,source:secret,modifierDiagnostic:{mode:secret,field:secret,shape:secret,selector:secret,detail:secret}}]}}]);
  expect(injected['a5.2'].modifierDiagnostics).toEqual({'invalidModTarget:other:other:other:other':1});
  expect(JSON.stringify(injected)).not.toContain(secret);
 });
});

describe('functional creature exact entry renames',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 test('renames first exact matches in declaration order, leaving entry data intact',()=>{
  const original={name:'Fixture',action:[{name:'Old',entries:['Old prose {@spell fixture}']},{name:'Old',entries:['Second']},{name:'old',entries:['Case distinct']}],trait:[{name:'Trait',entries:['Original']}],reaction:[{name:'React',entries:['Original']}],bonus:[{name:'Bonus',entries:['Original']}]};
  const before=JSON.stringify(original);
  const mods={action:{mode:'renameArr',renames:[{rename:'Old',with:'Intermediate'},{rename:'Intermediate',with:'Final'}]},trait:{mode:'renameArr',renames:{rename:'Trait',with:'New trait'}},reaction:{mode:'renameArr',renames:{rename:'React',with:'New reaction'}},bonus:{mode:'renameArr',renames:{rename:'Bonus',with:'New bonus'}}};
  const out=applyMods(JSON.parse(before),mods,options);
  expect(out.action).toEqual([{name:'Final',entries:['Old prose {@spell fixture}']},{name:'Old',entries:['Second']},{name:'old',entries:['Case distinct']}]);
  expect(out.name).toBe('Fixture');
  expect(out.trait[0].name).toBe('New trait');
  expect(out.reaction[0].name).toBe('New reaction');
  expect(out.bonus[0].name).toBe('New bonus');
  expect(JSON.stringify(original)).toBe(before);
  expect(()=>applyMods(JSON.parse(before),mods)).toThrow('renameArr:action');
  expect(()=>applyMods(JSON.parse(before),mods,{functional:true})).toThrow('renameArr:action');
 });
 test('supports copy and version expansion and valid staging',()=>{
  const mods={action:{mode:'renameArr',renames:{rename:'Original',with:'Renamed'}}};
  const base=beast('Base',{action:[{name:'Original',entries:['Original prose']}],_versions:[{name:'Variant',source:'NEW',_mod:mods}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:mods}};
  const s=fixture([base,child]),rows=[record(base),record(child,1)],resolver=createFunctionalResolver(s,rows);
  const resolved=resolver.resolve(rows[1]);
  expect(resolved.entity.action).toEqual([{name:'Renamed',entries:['Original prose']}]);
  const variants=expandFunctionalVersions(rows[0],resolver.resolve(rows[0]),new Set(rows.map(r=>r.id)));
  expect(variants.diagnostics).toEqual([]);
  expect(variants.candidates[0].entity.action).toEqual(resolved.entity.action);
  const converted=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
 });
 test('rejects malformed requests, missing targets and unsupported paths without partial array updates',()=>{
  const source={action:[{name:'Original',entries:['Original']}]};
  for(const renames of [[],null,{rename:'Original',with:''},{rename:'Original',with:4},{rename:'Original',with:'{{dynamic}}'},{rename:'Original',with:'New',extra:true},{rename:'original',with:'New'}]){
   expect(()=>applyMods(JSON.parse(JSON.stringify(source)),{action:{mode:'renameArr',renames}},options)).toThrow();
  }
  expect(()=>applyMods(source,{action:{mode:'renameArr',renames:[{rename:'Original',with:'New'},{rename:'Absent',with:'Other'}]}},options)).toThrow('action');
  expect(source.action[0].name).toBe('Original');
  expect(()=>applyMods({}, {action:{mode:'renameArr',renames:{rename:'Original',with:'New'}}},options)).toThrow();
  expect(()=>applyMods({entries:source.action},{entries:{mode:'renameArr',renames:{rename:'Original',with:'New'}}},options)).toThrow();
 });
});

describe('functional creature expanded spell-list modifiers',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 const spell=(name:string)=>'{@spell '+name+'}';
 const source={spellcasting:[{name:'Primary',spells:{'0':{spells:[spell('zeta')]},'3':{slots:2,spells:[spell('alpha'),spell('gamma')]}},daily:{'1e':[spell('alpha'),spell('gamma')]},will:[spell('alpha')]},{name:'Secondary',will:[spell('beta')]}]};
 const mods={_:[
  {mode:'addSpells',spells:{'0':{spells:[spell('Beta')]},'3':{slots:3,spells:[spell('Beta')]},'4':{slots:1,spells:[spell('delta')]}},will:[spell('gamma')],constant:[spell('delta')],ritual:[spell('alpha')],rest:{'2e':[spell('delta')]}},
  {mode:'addSpells',name:'Secondary',will:[spell('delta')],weekly:{'1':[spell('gamma')]}},
  {mode:'replaceSpells',daily:{'1e':[{replace:spell('gamma'),with:[spell('zeta'),spell('Beta')]}]}},
  {mode:'removeSpells',spells:{'3':[spell('alpha')],'9':[spell('missing')]},daily:{'1e':[spell('alpha')]}}
 ]};
 test('merges level categories, selects exact named trait, replaces daily spells and removes exact references',()=>{
  const before=JSON.stringify(source);
  const out=applyMods(JSON.parse(before),mods,options);
  expect(out.spellcasting[0]).toEqual({name:'Primary',spells:{'0':{spells:[spell('Beta'),spell('zeta')]},'3':{slots:3,spells:[spell('Beta'),spell('gamma')]},'4':{slots:1,spells:[spell('delta')]}},daily:{'1e':[spell('Beta'),spell('zeta')]},will:[spell('alpha'),spell('gamma')],constant:[spell('delta')],ritual:[spell('alpha')],rest:{'2e':[spell('delta')]}});
  expect(out.spellcasting[1]).toEqual({name:'Secondary',will:[spell('beta'),spell('delta')],weekly:{'1':[spell('gamma')]}});
  expect(JSON.stringify(source)).toBe(before);
  expect(()=>applyMods(JSON.parse(before),mods)).toThrow();
 });
 test('expands the operation in nested versions and preserves review-only evidence in staging',()=>{
  const base=beast('Base',{...source,_versions:[{name:'Variant',source:'NEW',_mod:mods}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:mods}};
  const s=fixture([base,child]),rows=[record(base),record(child,1)],resolver=createFunctionalResolver(s,rows);
  const v=expandFunctionalVersions(rows[0],resolver.resolve(rows[0]),new Set(rows.map(r=>r.id)));
  expect(v.diagnostics).toEqual([]);
  expect(v.candidates[0].entity.spellcasting).toEqual(resolver.resolve(rows[1]).entity.spellcasting);
  const result=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(result.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  const item=result.packs.flatMap((p:any)=>p.items).find((i:any)=>i.name==='Variant');
  expect(item.metadata.reviewCodes).toContain('spellcastingPending');
  expect(item.payload.mechanics.upstreamCreature.spellcasting).toEqual(v.candidates[0].entity.spellcasting);
  expect(stageImportV3(result.packs[0]).ok).toBe(true);
 });
 test('rejects ambiguous selection, malformed categories, flat removal and invalid exact replacements atomically',()=>{
  const before=JSON.stringify(source);
  for(const m of [
   {mode:'addSpells',name:'Missing',will:[spell('alpha')]},
   {mode:'addSpells',spells:{'10':{spells:[spell('alpha')]}}},
   {mode:'addSpells',spells:{'3':{slots:-1}}},
   {mode:'addSpells',spells:{'3':{unknown:42}}},
   {mode:'addSpells',rest:{'0':[spell('alpha')]}},
   {mode:'removeSpells',will:[spell('alpha')]},
   {mode:'replaceSpells',rest:{'1':[{replace:spell('alpha'),with:spell('beta')}]}},
   {mode:'replaceSpells',daily:{'1e':[{replace:spell('alpha'),with:spell('beta')},{replace:spell('missing'),with:spell('delta')}]}},
   {mode:'removeSpells',daily:{'9':[spell('alpha')]}}
  ]){
   expect(()=>applyMods(source,{_:m},options)).toThrow();
   expect(JSON.stringify(source)).toBe(before);
  }
  expect(()=>applyMods({spellcasting:[{name:'Primary'},{name:'Primary'}]},{_:{mode:'addSpells',name:'Primary',will:[spell('alpha')]}},options)).toThrow();
 });
});

describe('functional copied creature templates',()=>{
 const {createTemplateIndex,previewExternalTemplate}=require('../../scripts/5etools/variant-lineage');
 const base=beast('Base',{type:'humanoid',trait:[{name:'Base trait',entries:['Base']} ]});
 const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Alias template',source:'NEW'}]}};
 const original={name:'Original template',source:'NEW',page:2,apply:{_root:{type:{type:'humanoid',tags:['original']},speed:{walk:25}},_mod:{trait:{mode:'appendArr',items:{name:'Inherited trait',entries:['Template']}}}}};
 const alias={name:'Alias template',source:'NEW',_copy:{name:'Original template',source:'NEW',_preserve:{page:true},_mod:{_:{mode:'setProp',prop:'apply._root.type',value:{type:'humanoid',tags:[{tag:'fixture',prefix:'Alias',prefixHidden:true}]}}}}};
 test('resolves exact template inheritance, preserving root precedence and both coordinates',()=>{
  const s=fixture([base,child],[original,alias]),rows=[record(base),record(child,1)];
  const before=JSON.stringify([base,child,original,alias]);
  const r=createFunctionalResolver(s,rows).resolve(rows[1]);
  expect(r.entity.type).toEqual(alias._copy._mod._.value);
  expect(r.entity.speed).toEqual({walk:25});
  expect(r.entity.trait.map((t:any)=>t.name)).toEqual(['Base trait','Inherited trait']);
  expect(r.lineage).toEqual([rows[0].id]);
  expect(r.templateLineage.map((t:any)=>t.index)).toEqual([1,0]);
  expect(r.templateLineage.map((t:any)=>t.key)).toEqual([identity('monsterTemplate',alias),identity('monsterTemplate',original)]);
  expect(JSON.stringify([base,child,original,alias])).toBe(before);
  expect(()=>previewExternalTemplate(rows[1],makeResolver(rows),createTemplateIndex(s))).toThrow('unsupportedTemplateApply');
  const converted=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(converted.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  const item=converted.packs[0].items.find((i:any)=>i.name==='Child');
  expect(item.metadata.externalTemplateLineage).toEqual(r.templateLineage);
  expect(stageImportV3(converted.packs[0]).ok).toBe(true);
  const override={...child,type:'beast'},other=fixture([base,override],[original,alias]);
  expect(createFunctionalResolver(other,[record(base),record(override,1)]).resolve(record(override,1)).entity.type).toBe('beast');
 });
 test('rejects missing/ambiguous parent, cycles, unsafe overrides and inherited prerequisites',()=>{
  const rows=[record(base),record(child,1)];
  const resolve=(templates:unknown[])=>createFunctionalResolver(fixture([base,child],templates),rows).resolve(rows[1]);
  expect(()=>resolve([alias])).toThrow('missingTemplate');
  expect(()=>resolve([original,original,alias])).toThrow('ambiguousTemplate');
  expect(()=>resolve([alias,{...alias,name:'Original template',_copy:{...alias._copy,name:'Alias template'}}])).toThrow('copyCycle');
  expect(()=>resolve([{...original,prerequisite:{size:{max:'H'}}},alias])).toThrow('templatePrerequisitePending');
  expect(()=>resolve([original,{...alias,_copy:{...alias._copy,_mod:{_:{...alias._copy._mod._,prop:'apply._root.name'}}}}])).toThrow('unsupportedTemplateApply');
  expect(()=>resolve([original,{...alias,_copy:{...alias._copy,_mod:{_:{...alias._copy._mod._,value:JSON.parse('{"type":"humanoid","__proto__":{"x":1}}')}}}}])).toThrow('unsafeProperty');
 });
});

describe('functional creature template prerequisite gate',()=>{
 const {createTemplateIndex,previewExternalTemplate}=require('../../scripts/5etools/variant-lineage');
 const template={name:'Eligibility fixture',source:'NEW',prerequisite:{size:{max:'H'},type:{oneOf:['beast','plant']},int:{max:3}},apply:{_root:{int:10},_mod:{languages:{mode:'appendArr',items:['Common']}}}};
 const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:template.name,source:'NEW'}]}};
 const base=beast('Base',{size:['H'],type:{type:'beast',tags:['fixture']},int:3,languages:['Fixture']});
 const resolve=(b:Record<string,unknown>=base,c:Record<string,unknown>=child,t:Record<string,unknown>=template,extras:unknown[]=[])=>{
  const s=fixture([b,c],[t,...extras]),rows=[record(b),record(c,1)];
  return createFunctionalResolver(s,rows).resolve(rows[1]);
 };
 test('checks all three predicates before root changes and stages a qualified explicit copy',()=>{
  const before=JSON.stringify([base,child,template]),r=resolve();
  expect(r.entity.int).toBe(10);
  expect(r.entity.languages).toEqual(['Fixture','Common']);
  expect(r.templateLineage).toHaveLength(1);
  expect(resolve({...base,size:['S','M'],type:'plant',int:1}).entity.int).toBe(10);
  expect(JSON.stringify([base,child,template])).toBe(before);
  const s=fixture([base,child],[template]),rows=[record(base),record(child,1)];
  expect(()=>previewExternalTemplate(rows[1],makeResolver(rows),createTemplateIndex(s))).toThrow('templatePrerequisitePending');
  const result=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(result.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  const item=result.packs[0].items.find((i:any)=>i.name==='Child');
  expect(item.payload.abilityScores.INT).toBe(10);
  expect(item.metadata.reviewCodes).toContain('externalTemplateSemanticsPending');
  expect(stageImportV3(result.packs[0]).ok).toBe(true);
 });
 test('rejects ineligible or unresolved pre-template state, including explicit child overrides',()=>{
  for(const extra of [{size:['G']},{size:['M','G']},{type:'humanoid'},{int:4}]){
   expect(()=>resolve({...base,...extra})).toThrow('templatePrerequisiteNotMet');
  }
  expect(()=>resolve(base,{...child,int:8})).toThrow('templatePrerequisiteNotMet');
  for(const extra of [{size:['V']},{size:[]},{type:{type:{choose:['beast','plant']}}},{int:'3'}]){
   expect(()=>resolve({...base,...extra})).toThrow('templatePrerequisitePending');
  }
 });
 test('keeps unsupported predicates and mixed-template/mod ordering pending',()=>{
  for(const p of [{size:{max:'H'}},{...template.prerequisite,extra:true},{...template.prerequisite,int:{max:'3'}},{...template.prerequisite,type:{oneOf:['beast','fiend']}}]){
   expect(()=>resolve(base,child,{...template,prerequisite:p})).toThrow('templatePrerequisitePending');
  }
  expect(()=>resolve(base,{...child,_copy:{...child._copy,_mod:{int:{mode:'setProp',value:1}}}})).toThrow('templatePrerequisitePending');
  const other={name:'Other',source:'NEW',apply:{_root:{int:1}}};
  expect(()=>resolve(base,{...child,_copy:{...child._copy,_templates:[{name:other.name,source:'NEW'},...child._copy._templates]}},template,[other])).toThrow('templatePrerequisitePending');
 });
});

describe('functional creature unresolved type choices and explicit dynamic ability scores',()=>{
 const {convertCreature}=require('../../scripts/5etools/creature-converter');
 const source={id:'upstream:main:NEW',book:'Fixture',status:'needsReview',confidence:'importedNeedsReview',rulesEra:'2024',contentType:'official',precedenceScope:'official-dnd'};
 const project=(extra:Record<string,unknown>,functional=true)=>{
  const raw=beast('Fixture',extra),r=record(raw);
  return convertCreature(r,{entity:raw,lineage:[]},source,commit,{functional}).item;
 };
 test('retains exact explicit type choices as a consultation label and raw evidence',()=>{
  const type={type:{choose:['celestial','fey','fiend']},tags:['fixture']};
  const item=project({type});
  expect(item.payload.creatureType).toBe('celestial or fey or fiend');
  expect(item.payload.mechanics.upstreamCreature.type).toEqual(type);
  expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['creatureTypeChoicePending','creatureTypeQualifiers','runtimeCreatureIntegrationPending']));
  expect(()=>project({type},false)).toThrow('unsupportedCreatureType');
  for(const choose of [[],['beast'],['beast','beast'],['beast','unknown'],['beast',{}]]){
   expect(()=>project({type:{type:{choose}}})).toThrow('unsupportedCreatureType');
  }
  expect(()=>project({type:{type:{choose:['beast','plant'],other:true}}})).toThrow('unsupportedCreatureType');
 });
 test('never assigns a numerical score to explicit dynamic ability records',()=>{
  const str={special:'Uses the summoner score'},item=project({str});
  expect(item.payload).not.toHaveProperty('abilityScores');
  expect(item.payload.mechanics.upstreamCreature.str).toEqual(str);
  expect(item.metadata.reviewCodes).toContain('dynamicAbilityScoresPending');
  expect(()=>project({str},false)).toThrow('invalidAbilityScore');
  for(const v of [null,0,31,'10',{special:''},{special:'Fixture',extra:true}]){
   expect(()=>project({str:v})).toThrow('invalidAbilityScore');
  }
  expect(()=>project({str,dex:'10'})).toThrow('invalidAbilityScore');
  expect(project({}).payload.abilityScores).toEqual({STR:10,DEX:10,CON:10,INT:3,WIS:10,CHA:6});
 });
 test('emits review-only records and a version without loss of upstream data or staging failures',()=>{
  const base=beast('Base',{type:{type:{choose:['celestial','fiend']}},str:{special:'Uses summoner Strength'},_versions:[{name:'Variant',source:'NEW'}]});
  const child=beast('Child',{type:{type:{choose:['fey','plant']}}});
  const s=fixture([base,child]),before=JSON.stringify([base,child]);
  const result=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(result.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  for(const item of result.packs[0].items){
   expect(item.metadata.reviewCodes).toContain('creatureTypeChoicePending');
   if(item.name!=='Child'){
    expect(item.payload).not.toHaveProperty('abilityScores');
    expect(item.metadata.reviewCodes).toContain('dynamicAbilityScoresPending');
   }
  }
  expect(result.packs[0].metadata.activation).toBe('review-required');
  expect(stageImportV3(result.packs[0]).ok).toBe(true);
  expect(JSON.stringify([base,child])).toBe(before);
 });
});

describe('functional creature exceptional projection and text diagnostics',()=>{
 const {summarizeRuns}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const {applyMods}=require('../../scripts/5etools/resolver');
 const {describeProjection}=require('../../scripts/5etools/functional-creature-projection-diagnostics');
 const secret='PRIVATE_FIXTURE_MARKER';
 test('reports exact failing projection shape for base and version without exporting invalid records',()=>{
  const base=beast('Base',{_versions:[{name:'Variant',source:'NEW',size:['V']}]}),bad=beast('Bad',{ac:[secret]});
  const r=buildFunctionalIndexed(fixture([base,bad]),'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:1,blocked:1,versionsBlocked:1});
  const s=summarizeRuns([{stage:'a5.2',result:r}])['a5.2'];
  expect(s.projectionDiagnostics).toEqual({'invalidAC:ac:arrayContainsText':1,'unsupportedSize:size:arrayContainsVariableSize':1});
  expect(JSON.stringify(s)).not.toContain(secret);
  expect(describeProjection('invalidAC',{ac:[12,secret]})).toEqual({field:'ac',category:'mixedArray'});
  expect(describeProjection('unsupportedSize',{size:[secret]})).toEqual({field:'size',category:'arrayContainsUnknownSize'});
  expect(describeProjection('invalidAC',{ac:{special:secret}})).toEqual({field:'ac',category:'specialObject'});
 });
 test('classifies unsupported replacement shape without exposing regex or replacement values',()=>{
  let err:any;
  try{applyMods({action:[]},{action:{mode:'replaceTxt',replace:'^('+secret+' .* end\\.$)',with:'$1 {@spell fixture}',tagInsensitive:true}},{functional:true,creature:true});}catch(e){err=e;}
  expect(err.code).toBe('unsupportedTextReplacement');
  expect(err.modifierDiagnostic.text).toEqual({pattern:'anchoredCapture',replacement:'captureAndTag',flags:'default',tagMode:'insensitive'});
  const s=summarizeRuns([{stage:'a5.2',result:{packs:[],diagnostics:[{code:err.code,modifierDiagnostic:err.modifierDiagnostic}]}}])['a5.2'];
  expect(s.textDiagnostics).toEqual({'action:anchoredCapture:captureAndTag:default:insensitive':1});
  expect(JSON.stringify(s)).not.toContain(secret);
 });
 test('re-sanitizes injected details before aggregate output',()=>{
  const s=summarizeRuns([{stage:'a5.2',result:{packs:[],diagnostics:[
   {code:'invalidAC',projectionDiagnostic:{field:'ac',category:secret,detail:secret}},
   {code:'unsupportedSize',projectionDiagnostic:{field:secret,category:secret}},
   {code:'unsupportedTextReplacement',modifierDiagnostic:{mode:'replaceTxt',field:'action',shape:'array',selector:'literal',text:{pattern:secret,replacement:secret,flags:secret,tagMode:secret}}}
  ]}}])['a5.2'];
  expect(s.projectionDiagnostics).toEqual({'invalidAC:ac:other':1});
  expect(s.textDiagnostics).toEqual({'action:other:other:other:other':1});
  expect(JSON.stringify(s)).not.toContain(secret);
 });
});

describe('functional creature scalar size and undeclared armor class',()=>{
 const {convertCreature}=require('../../scripts/5etools/creature-converter');
 const source={id:'upstream:main:NEW',book:'Fixture',status:'needsReview',confidence:'importedNeedsReview',rulesEra:'2024',contentType:'official',precedenceScope:'official-dnd'};
 const project=(raw:Record<string,unknown>,functional=true)=>convertCreature(record(raw),{entity:raw,lineage:[]},source,commit,{functional}).item;
 test('normalizes only recognized scalar size codes without losing the original representation',()=>{
  for(const [size,label] of [['T','Tiny'],['S','Small'],['M','Medium'],['L','Large'],['H','Huge'],['G','Gargantuan']]){
   const raw=beast('Fixture',{size}),item=project(raw);
   expect(item.payload.size).toBe(label);
   expect(item.payload.mechanics.upstreamCreature.size).toBe(size);
   expect(item.metadata.reviewCodes).toContain('scalarSizeRepresentation');
   expect(()=>project(raw,false)).toThrow('unsupportedSize');
  }
  for(const size of ['V','Medium','m','',{},null,[],['V']]){
   expect(()=>project(beast('Fixture',{size}))).toThrow('unsupportedSize');
  }
 });
 test('marks absent AC as unresolved rather than assigning a default; rejects explicit invalid values',()=>{
  const raw:Record<string,unknown>=beast('Fixture');
  delete raw.ac;
  const before=JSON.stringify(raw),item=project(raw);
  expect(item.payload.armorClass).toEqual({status:'notDeclared'});
  expect(item.payload.mechanics.upstreamCreature).not.toHaveProperty('ac');
  expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['armorClassNotDeclaredPending','runtimeCreatureIntegrationPending']));
  expect(JSON.stringify(raw)).toBe(before);
  expect(()=>project(raw,false)).toThrow('invalidAC');
  for(const ac of [null,undefined,[],12,'12',[null],['fixture']]){
   expect(()=>project({...raw,ac})).toThrow('invalidAC');
  }
  expect(project({...raw,ac:[13]}).payload.armorClass).toBe(13);
 });
 test('retains both formats in review-only base and version outputs and passes staging',()=>{
  const raw:Record<string,unknown>=beast('Base',{size:'M',_versions:[{name:'Variant',source:'NEW',size:'L'}]});
  delete raw.ac;
  const s=fixture([raw]),before=JSON.stringify(raw);
  const r=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:1,converted:1,blocked:0,versionsConverted:1});
  const items=r.packs[0].items;
  expect(items.find((i:any)=>i.name==='Base').payload.size).toBe('Medium');
  expect(items.find((i:any)=>i.name==='Variant').payload.size).toBe('Large');
  for(const item of items){
   expect(item.payload.armorClass).toEqual({status:'notDeclared'});
   expect(item.payload.mechanics.upstreamCreature).not.toHaveProperty('ac');
   expect(item.metadata.reviewCodes).toContain('armorClassNotDeclaredPending');
  }
  expect(r.packs[0].metadata.activation).toBe('review-required');
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
  expect(JSON.stringify(raw)).toBe(before);
 });
});

describe('functional creature bounded complete action sentence append',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const options={functional:true,creature:true};
 const sentence='The fixture emits {@damage 2d6} fire damage, or half on a save.';
 const suffix=' A {@creature fixture spirit} appears.';
 const mod={mode:'replaceTxt',replace:'^(The fixture emits .* damage, or half on a save\\.$)',with:'$1'+suffix,tagInsensitive:true};
 test('matches only the complete single-line sentence and preserves existing tags and action name',()=>{
  const source={action:[{name:'Fixture',entries:[sentence,'Prefix '+sentence,sentence+' More.',sentence.replace('fire','fire\n'),{type:'list',items:[sentence]}]}]};
  const out=applyMods(JSON.parse(JSON.stringify(source)),{action:mod},options);
  expect(out.action[0].name).toBe('Fixture');
  expect(out.action[0].entries).toEqual([sentence+suffix,'Prefix '+sentence,sentence+' More.',sentence.replace('fire','fire\n'),{type:'list',items:[sentence+suffix]}]);
  expect(()=>applyMods(JSON.parse(JSON.stringify(source)),{action:mod})).toThrow();
  expect(()=>applyMods(JSON.parse(JSON.stringify(source)),{'*':mod},options)).toThrow();
  expect(()=>applyMods({trait:source.action},{trait:mod},options)).toThrow();
 });
 test('retains copy/template and version evidence and stages converted output',()=>{
  const base=beast('Base',{action:[{name:'Fixture',entries:[sentence]}],_versions:[{name:'Version',source:'NEW',_mod:{action:mod}}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_templates:[{name:'Template',source:'NEW'}]}};
  const template={name:'Template',source:'NEW',apply:{_mod:{action:mod}}};
  const s=fixture([base,child],[template]),r=buildFunctionalIndexed(s,'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  for(const item of r.packs[0].items.filter((i:any)=>i.name!=='Base')){
   expect(item.payload.mechanics.upstreamCreature.action[0].entries).toEqual([sentence+suffix]);
  }
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
 });
 test('rejects other regex operators, capture substitutions, tag kinds and malformed matching source tags',()=>{
  for(const extra of [{replace:'^(The fixture emits .+ damage, or half on a save\\.$)'},{replace:'^(The fixture emits .* .* damage, or half on a save\\.$)'},{with:'$2'+suffix},{with:'$1 {@spell fixture}.'},{with:'$1 {@creature fixture} $&.'},{with:'$1 {@creature fixture.'},{flags:'i'},{props:['entries']}]){
   expect(()=>applyMods({action:[]},{action:{...mod,...extra}},options)).toThrow();
  }
  expect(()=>applyMods({action:[{entries:[sentence.replace('}','')]}]},{action:mod},options)).toThrow('Unbalanced inline tag');
 });
 test('aggregates explicit invalidHP without exporting the raw value',()=>{
  const {summarizeRuns}=require('../../scripts/5etools/functional-corpus-rehearsal');
  const secret='PRIVATE_FIXTURE_HP',raw=beast('Fixture',{hp:null});
  const other=beast('Other',{hp:secret});
  const r=buildFunctionalIndexed(fixture([raw,other]),'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:0,blocked:2});
  const summary=summarizeRuns([{stage:'a5.2',result:r}])['a5.2'];
  expect(summary.projectionDiagnostics).toEqual({'invalidHP:hp:null':1,'invalidHP:hp:string':1});
  expect(JSON.stringify(summary)).not.toContain(secret);
 });
});

describe('functional creature undeclared hit points',()=>{
 const {convertCreature}=require('../../scripts/5etools/creature-converter');
 const {describeProjection}=require('../../scripts/5etools/functional-creature-projection-diagnostics');
 const source={id:'upstream:main:NEW',book:'Fixture',status:'needsReview',confidence:'importedNeedsReview',rulesEra:'2024',contentType:'official',precedenceScope:'official-dnd'};
 const project=(raw:Record<string,unknown>,functional=true)=>convertCreature(record(raw),{entity:raw,lineage:[]},source,commit,{functional}).item;
 test('preserves actual absence without a numeric default and leaves historical projection strict',()=>{
  const raw:Record<string,unknown>=beast('Fixture');
  delete raw.hp;
  const before=JSON.stringify(raw),item=project(raw);
  expect(item.payload.hitPoints).toEqual({status:'notDeclared'});
  expect(item.payload.mechanics.upstreamCreature).not.toHaveProperty('hp');
  expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['hitPointsNotDeclaredPending','runtimeCreatureIntegrationPending']));
  expect(JSON.stringify(raw)).toBe(before);
  expect(()=>project(raw,false)).toThrow('invalidHP');
  expect(describeProjection('invalidHP',raw)).toEqual({field:'hp',category:'missing'});
  for(const hp of [null,undefined,[],9,'9',{}, {average:-1},{formula:'2d8'}]){
   expect(()=>project({...raw,hp})).toThrow('invalidHP');
  }
  expect(project({...raw,hp:{average:9,formula:'2d8'}}).payload.hitPoints).toEqual({average:9,formula:'2d8'});
  const dynamic=project({...raw,hp:{special:'Fixture scaling'}});
  expect(dynamic.payload.hitPoints).toEqual({special:'Fixture scaling'});
  expect(dynamic.metadata.reviewCodes).toContain('dynamicHP');
 });
 test('stages review-only base, copy and version without synthesizing AC or HP',()=>{
  const raw:Record<string,unknown>=beast('Base',{_versions:[{name:'Variant',source:'NEW',size:['L']}]});
  delete raw.ac;delete raw.hp;
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW'}};
  const snapshot=fixture([raw,child]),before=JSON.stringify([raw,child]);
  const r=buildFunctionalIndexed(snapshot,'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  expect(r.packs[0].items).toHaveLength(3);
  for(const item of r.packs[0].items){
   expect(item.payload.armorClass).toEqual({status:'notDeclared'});
   expect(item.payload.hitPoints).toEqual({status:'notDeclared'});
   expect(item.payload.mechanics.upstreamCreature).not.toHaveProperty('hp');
   expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['armorClassNotDeclaredPending','hitPointsNotDeclaredPending']));
  }
  expect(r.packs[0].metadata.activation).toBe('review-required');
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
  expect(JSON.stringify([raw,child])).toBe(before);
 });
});

test('reports exceptional speed shapes without leaking the original value',()=>{
 const {summarizeRuns}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const raw=beast('Invalid speed',{speed:null});
 const secret='PRIVATE_FIXTURE_SPEED';
 const result=buildFunctionalIndexed(fixture([raw,beast('Other',{speed:secret})]),'monster',['NEW']);
 expect(result.counts.NEW).toMatchObject({total:2,converted:0,blocked:2});
 const summary=summarizeRuns([{stage:'a5.2',result}])['a5.2'];
 expect(summary.projectionDiagnostics).toEqual({'invalidSpeed:speed:null':1,'invalidSpeed:speed:string':1});
 expect(JSON.stringify(summary)).not.toContain(secret);
});

describe('functional creature undeclared movement',()=>{
 const {convertCreature}=require('../../scripts/5etools/creature-converter');
 const {describeProjection}=require('../../scripts/5etools/functional-creature-projection-diagnostics');
 const source={id:'upstream:main:NEW',book:'Fixture',status:'needsReview',confidence:'importedNeedsReview',rulesEra:'2024',contentType:'official',precedenceScope:'official-dnd'};
 const project=(raw:Record<string,unknown>,functional=true)=>convertCreature(record(raw),{entity:raw,lineage:[]},source,commit,{functional}).item;
 test('preserves actual absence without inventing movement; zero and declared empty maps remain distinct',()=>{
  const raw:Record<string,unknown>=beast('Fixture');delete raw.speed;
  const before=JSON.stringify(raw),item=project(raw);
  expect(item.payload.speed).toEqual({});
  expect(item.payload.mechanics.upstreamCreature).not.toHaveProperty('speed');
  expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['movementNotDeclaredPending','runtimeCreatureIntegrationPending']));
  expect(JSON.stringify(raw)).toBe(before);
  expect(()=>project(raw,false)).toThrow('invalidSpeed');
  expect(describeProjection('invalidSpeed',raw)).toEqual({field:'speed',category:'missing'});
  for(const speed of [null,undefined,[],-1,'30',true]){
   expect(()=>project({...raw,speed})).toThrow('invalidSpeed');
  }
  expect(project({...raw,speed:0}).payload.speed).toEqual({walk:0});
  expect(project({...raw,speed:30}).payload.speed).toEqual({walk:30});
  const empty=project({...raw,speed:{}});
  expect(empty.payload.speed).toEqual({});
  expect(empty.metadata.reviewCodes).toContain('movementUnresolved');
  expect(empty.metadata.reviewCodes).not.toContain('movementNotDeclaredPending');
  const declared=project({...raw,speed:{walk:30,fly:{number:60,condition:'Fixture condition'}}});
  expect(declared.payload.speed).toEqual({walk:30,fly:{value:60,condition:'Fixture condition'}});
 });
 test('stages review-only base, copy and version with absent movement',()=>{
  const raw:Record<string,unknown>=beast('Base',{_versions:[{name:'Variant',source:'NEW',size:['L']}]});
  delete raw.ac;delete raw.hp;delete raw.speed;
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW'}};
  const before=JSON.stringify([raw,child]),r=buildFunctionalIndexed(fixture([raw,child]),'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  expect(r.packs[0].items).toHaveLength(3);
  for(const item of r.packs[0].items){
   expect(item.payload.speed).toEqual({});
   expect(item.payload.mechanics.upstreamCreature).not.toHaveProperty('speed');
   expect(item.metadata.reviewCodes).toEqual(expect.arrayContaining(['armorClassNotDeclaredPending','hitPointsNotDeclaredPending','movementNotDeclaredPending']));
  }
  expect(r.packs[0].metadata.activation).toBe('review-required');
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
  expect(JSON.stringify([raw,child])).toBe(before);
 });
});

test('aggregates first invalid ability score shape without raw values',()=>{
 const {summarizeRuns}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const raw=beast('Invalid score',{str:null});
 const secret='PRIVATE_FIXTURE_ABILITY';
 const result=buildFunctionalIndexed(fixture([raw,beast('Other',{dex:secret})]),'monster',['NEW']);
 expect(result.counts.NEW).toMatchObject({total:2,converted:0,blocked:2});
 const summary=summarizeRuns([{stage:'a5.2',result}])['a5.2'];
 expect(summary.projectionDiagnostics).toEqual({'invalidAbilityScore:abilityScore:null':1,'invalidAbilityScore:abilityScore:string':1});
 expect(JSON.stringify(summary)).not.toContain(secret);
});

describe('functional creature undeclared ability scores',()=>{
 const {convertCreature}=require('../../scripts/5etools/creature-converter');
 const {describeProjection}=require('../../scripts/5etools/functional-creature-projection-diagnostics');
 const source={id:'upstream:main:NEW',book:'Fixture',status:'needsReview',confidence:'importedNeedsReview',rulesEra:'2024',contentType:'official',precedenceScope:'official-dnd'};
 const project=(raw:Record<string,unknown>,functional=true)=>convertCreature(record(raw),{entity:raw,lineage:[]},source,commit,{functional}).item;
 test('keeps absence distinct from dynamic and explicit invalid scores',()=>{
  const raw:Record<string,unknown>=beast('Fixture');delete raw.str;
  const before=JSON.stringify(raw),i=project(raw);
  expect(i.payload).not.toHaveProperty('abilityScores');
  expect(i.payload.mechanics.upstreamCreature).not.toHaveProperty('str');
  expect(i.payload.mechanics.upstreamCreature.dex).toBe(10);
  expect(i.metadata.reviewCodes).toEqual(expect.arrayContaining(['abilityScoresNotDeclaredPending','runtimeCreatureIntegrationPending']));
  expect(i.metadata.reviewCodes).not.toContain('dynamicAbilityScoresPending');
  expect(JSON.stringify(raw)).toBe(before);
  expect(()=>project(raw,false)).toThrow('invalidAbilityScore');
  for(const dex of [null,undefined,0,31,'10',{}, {special:''}]){
   expect(()=>project({...raw,dex})).toThrow('invalidAbilityScore');
  }
  expect(describeProjection('invalidAbilityScore',{...raw,dex:null})).toEqual({field:'abilityScore',category:'null'});
  const mixed=project({...raw,dex:{special:'Fixture dynamic score'}});
  expect(mixed.payload).not.toHaveProperty('abilityScores');
  expect(mixed.metadata.reviewCodes).toEqual(expect.arrayContaining(['abilityScoresNotDeclaredPending','dynamicAbilityScoresPending']));
  expect(project({...raw,str:12}).payload.abilityScores).toEqual({STR:12,DEX:10,CON:10,INT:3,WIS:10,CHA:6});
 });
 test('stages review-only base, copy and version without synthesizing undeclared statistics',()=>{
  const raw:Record<string,unknown>=beast('Base',{_versions:[{name:'Variant',source:'NEW',size:['L']}]});
  for(const k of ['ac','hp','speed','str','dex','con','int','wis','cha'])delete raw[k];
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW'}};
  const before=JSON.stringify([raw,child]),r=buildFunctionalIndexed(fixture([raw,child]),'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  expect(r.packs[0].items).toHaveLength(3);
  for(const i of r.packs[0].items){
   expect(i.payload).not.toHaveProperty('abilityScores');
   expect(i.payload.mechanics.upstreamCreature).not.toHaveProperty('str');
   expect(i.metadata.reviewCodes).toEqual(expect.arrayContaining(['armorClassNotDeclaredPending','hitPointsNotDeclaredPending','movementNotDeclaredPending','abilityScoresNotDeclaredPending']));
  }
  expect(r.packs[0].metadata.activation).toBe('review-required');
  expect(stageImportV3(r.packs[0]).ok).toBe(true);
  expect(JSON.stringify([raw,child])).toBe(before);
 });
});

describe('functional creature wildcard selected entry names',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const opts={functional:true,creature:true};
 const mod={mode:'replaceTxt',props:['name'],replace:'Fixture Beast',with:'Fixture Spirit'};
 test('changes outer entry names only, not identity, prose, headers or nested names',()=>{
  const raw={name:'Fixture Beast',trait:[{name:'Fixture Beast Form',entries:['Fixture Beast prose',{name:'Fixture Beast nested',entries:['Fixture Beast']}]}],action:[{name:'Fixture Beast Strike',entries:['Fixture Beast']}],actionHeader:['Fixture Beast'],bonus:[{entries:['Fixture Beast']}],legendary:[{name:'{@creature Fixture Beast} and Fixture Beast',entries:['Fixture Beast']}]};
  const before=JSON.stringify(raw),out=applyMods(JSON.parse(before),{'*':mod},opts);
  expect(out).toEqual({...raw,trait:[{...raw.trait[0],name:'Fixture Spirit Form'}],action:[{...raw.action[0],name:'Fixture Spirit Strike'}],legendary:[{...raw.legendary[0],name:'{@creature Fixture Beast} and Fixture Spirit'}]});
  expect(JSON.stringify(raw)).toBe(before);
  for(const extra of [{props:['entries']},{props:['name',null]},{replace:'Fixture .*'},{with:'$1'},{flags:'i'},{tagInsensitive:true}]){
   expect(()=>applyMods(JSON.parse(before),{'*':{...mod,...extra}},opts)).toThrow();
  }
  expect(()=>applyMods(JSON.parse(before),{'*':mod})).toThrow();
  expect(()=>applyMods(JSON.parse(before),{'*':mod},{functional:true,item:true})).toThrow();
  expect(()=>applyMods({action:[{name:42}]},{'*':mod},opts)).toThrow();
 });
 test('applies ordered prose and name replacements to a selected copy and stages it',()=>{
  const base=beast('Base',{trait:[{name:'Fixture Beast Form',entries:['The Fixture Beast changes.']}],action:[{name:'Fixture Beast Strike',entries:['The Fixture Beast attacks.']}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:{'*':[{mode:'replaceTxt',replace:'fixture beast',with:'fixture spirit',flags:'i'},mod]}}};
  const before=JSON.stringify([base,child]),r=buildFunctionalIndexed(fixture([base,child]),'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0});
  const pack=r.packs[0],i=pack.items.find((x:any)=>x.name==='Child');
  expect(i.payload.mechanics.upstreamCreature.trait).toEqual([{name:'Fixture Spirit Form',entries:['The fixture spirit changes.']}]);
  expect(i.payload.mechanics.upstreamCreature.action).toEqual([{name:'Fixture Spirit Strike',entries:['The fixture spirit attacks.']}]);
  expect(i.provenance.lineage).toHaveLength(1);
  expect(stageImportV3(pack).ok).toBe(true);
  expect(JSON.stringify([base,child])).toBe(before);
 });
});

describe('functional creature leading word boundary replacements',()=>{
 const {applyMods}=require('../../scripts/5etools/resolver');
 const opts={functional:true,creature:true};
 const mod={mode:'replaceTxt',replace:'\\bfixture',with:'spirit'};
 test('matches a word prefix including suffixes, but not mid-word or inside tags',()=>{
  const raw={name:'fixture',trait:[{name:'fixture form',entries:['fixture fixtures unfixture _fixture. Fixture. {@creature fixture} and fixture.']}]};
  const before=JSON.stringify(raw);
  const out=applyMods(JSON.parse(before),{'*':mod},opts);
  expect(out).toEqual({...raw,trait:[{name:'fixture form',entries:['spirit spirits unfixture _fixture. Fixture. {@creature fixture} and spirit.']}]});
  expect(JSON.stringify(raw)).toBe(before);
  const insensitive={...mod,replace:'\\bthe fixture',flags:'i'};
  expect(applyMods({action:['The Fixture attacks. the fixtures flee. notthe fixture.']},{'*':insensitive},opts).action).toEqual(['spirit attacks. spirits flee. notthe fixture.']);
 });
 test('rejects arbitrary regex and historical modes',()=>{
  for(const extra of [{replace:'\\bfixture.*'},{replace:'\\bfixture?'},{replace:'\\b(fixture)'},{replace:'\\bfixture|other'},{replace:'\\bfixture[0-9]'},{replace:'\\b'},{with:'$1'},{flags:'m'},{tagInsensitive:true}]){
   expect(()=>applyMods({}, {'*':{...mod,...extra}},opts)).toThrow();
  }
  expect(()=>applyMods({}, {'*':mod})).toThrow();
  expect(()=>applyMods({}, {'*':mod},{functional:true,item:true})).toThrow();
 });
 test('stages a selected copy and nested version with the same bounded replacement',()=>{
  const mods={'*':mod};
  const base=beast('Base',{trait:[{name:'Form',entries:['fixture fixtures unfixture']}],_versions:[{name:'Variant',source:'NEW',_mod:mods}]});
  const child={name:'Child',source:'NEW',_copy:{name:'Base',source:'NEW',_mod:mods}};
  const before=JSON.stringify([base,child]),r=buildFunctionalIndexed(fixture([base,child]),'monster',['NEW']);
  expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
  const pack=r.packs[0];
  expect(pack.items).toHaveLength(3);
  for(const i of pack.items.filter((x:any)=>x.name!=='Base')){
   expect(i.payload.mechanics.upstreamCreature.trait[0].entries).toEqual(['spirit spirits unfixture']);
  }
  expect(stageImportV3(pack).ok).toBe(true);
  expect(JSON.stringify([base,child])).toBe(before);
 });
});
