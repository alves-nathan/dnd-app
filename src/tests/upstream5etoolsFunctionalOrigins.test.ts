import {stageImportV3} from '../compendium/importV3Staging';
const {buildFunctionalOriginFeatures}=require('../../scripts/5etools/functional-origin-feature-converter');
const source='NEW',blob='b'.repeat(40);
function fixture(){
 const data:Record<string,unknown>={
  'data/books.json':{book:[{source,name:'Fixture',published:'2025-01-01'}]},
  'data/races.json':{race:[{name:'Fixture Species',source,edition:'classic',size:['M'],speed:30,creatureTypes:['humanoid'],entries:[{name:'Trait',entries:['Fixture']}],_versions:[{name:'Unexpanded'}]}],subrace:[{name:'Branch',source,raceName:'Fixture Species',raceSource:source,edition:'classic',entries:[{name:'Branch Trait',entries:['Fixture']}]}]},
  'data/backgrounds.json':{background:[{name:'Fixture Background',source,edition:'one',ability:[{choose:{weighted:{from:['str','dex','con'],weights:[2,1]}}},{choose:{weighted:{from:['str','dex','con'],weights:[1,1,1]}}}],feats:{},skillProficiencies:[{athletics:true}]}]},
  'data/feats.json':{feat:[{name:'Fixture Feat',source,edition:'one',category:'G',entries:['Fixture'],prerequisite:[{level:4,ability:[{str:13}]}]}]},
  'data/optionalfeatures.json':{optionalfeature:[{name:'Fixture Invocation',source,featureType:['EI'],entries:['Fixture'],additionalSpells:[{known:['fixture|new']}]},{name:'Broken',source,entries:['Fixture']}]},
  'data/conditionsdiseases.json':{condition:[{name:'Fixture Condition',source,entries:['Fixture']},{name:'Exhaustion',source:'XPHB',entries:['Fixture']}],status:[{name:'Fixture Status',source,entries:['Fixture']}],disease:[{name:'Fixture Disease',source,entries:['Fixture']}]}
 };
 return {commit:'a'.repeat(40),files:new Map(Object.keys(data).map(p=>[p,blob])),readJson:(p:string)=>data[p]};
}
const pick=(path:string,kind:string,index=0,code=source)=>({path,kind,index,sourceId:JSON.stringify(['main',code])});
const selections=()=>[pick('data/races.json','race'),pick('data/races.json','subrace'),pick('data/backgrounds.json','background'),pick('data/feats.json','feat'),pick('data/optionalfeatures.json','optionalfeature'),pick('data/optionalfeatures.json','optionalfeature',1),pick('data/conditionsdiseases.json','condition'),pick('data/conditionsdiseases.json','condition',1,'XPHB')];
describe('functional Main origins, feats, optional features and conditions',()=>{
 test('converts non-pilot sources, retains grants and edition distinctions, preserves root denominator',()=>{
  const r=buildFunctionalOriginFeatures(fixture(),selections());
  expect(r.origins.counts.NEW).toMatchObject({total:3,converted:3,blocked:0});
  expect(r.features.counts.NEW).toMatchObject({total:3,converted:2,blocked:1,blockCodes:{invalidFeatureType:1}});
  expect(r.conditions.counts.NEW).toMatchObject({total:1,converted:1,blocked:0});
  const origins=r.origins.packs[0].items,features=r.features.packs[0].items;
  const species=origins.find((i:any)=>i.name==='Fixture Species'),branch=origins.find((i:any)=>i.name==='Fixture Species (Branch)'),background=origins.find((i:any)=>i.kind==='background');
  expect(species.payload.mechanics.versions).toHaveLength(1);
  expect(branch.payload.mechanics.parent).toMatchObject({source:'NEW',index:0,blob});
  expect(background.payload.abilityScoreOptions).toEqual(['STR','DEX','CON']);
  expect(background.source.rulesEra).toBe('2024');
  expect(features.find((i:any)=>i.kind==='feat').payload.prerequisite).toMatchObject({level:4,abilities:{STR:13}});
  expect(features.find((i:any)=>i.kind==='feature').payload.sourceType).toBe('eldritchInvocation');
  const custom=r.conditions.packs.find((p:any)=>p.source.id==='upstream:main:NEW').items[0];
  expect(custom.payload.officialCondition).toBeUndefined();
  expect(custom.payload.mechanics.runtimeConditionCandidate).toBeUndefined();
  expect(custom.metadata.reviewCodes).toContain('conditionClassificationPending');
  const core=r.conditions.packs.find((p:any)=>p.source.id==='upstream:main:XPHB').items[0];
  expect(core.payload.officialCondition).toBe(true);
  expect(core.payload.mechanics.conditionReviewCandidate.stackPolicy).toBe('editionSpecificPending');
  for(const group of [r.origins,r.features,r.conditions])for(const p of group.packs)expect(stageImportV3(p).ok).toBe(true);
  expect(buildFunctionalOriginFeatures(fixture(),selections())).toEqual(r);
 });
 test('does not emit unselected parent or treat status/disease as conditions',()=>{
  const r=buildFunctionalOriginFeatures(fixture(),[pick('data/races.json','subrace')]);
  expect(r.origins.packs[0].items).toHaveLength(1);
  expect(r.origins.packs[0].items[0].metadata.reviewCodes).toContain('subraceParentNotSelected');
  expect(r.conditions.packs).toEqual([]);
  expect(()=>buildFunctionalOriginFeatures(fixture(),[pick('data/conditionsdiseases.json','status')])).toThrow('functionalOriginSelectionInvalid');
  expect(()=>buildFunctionalOriginFeatures(fixture(),[pick('data/feats.json','feat',0,'OTHER')])).toThrow('functionalOriginSelectionSourceMismatch');
  expect(()=>buildFunctionalOriginFeatures(fixture(),[pick('data/feats.json','feat',2)])).toThrow('functionalOriginSelectionCoordinateMissing');
 });
});

test('emits same-source feat versions without changing the parent occurrence identity',()=>{
 const s=fixture(),read=s.readJson;
 s.readJson=(p:string)=>p==='data/feats.json'?{feat:[{name:'Base Feat',source,edition:'one',category:'G',entries:['Fixture'],_versions:[{name:'Version Feat',source,_mod:{entries:{mode:'appendArr',items:['Extra fixture']}}},{name:'Foreign',source:'OTHER'}]}]}:read(p);
 const r=buildFunctionalOriginFeatures(s,[pick('data/feats.json','feat')]),items=r.features.packs[0].items;
 expect(r.features.counts.NEW).toMatchObject({total:1,converted:1,blocked:0,versionsConverted:1,versionsBlocked:1});
 expect(items.map((i:any)=>i.name).sort()).toEqual(['Base Feat','Version Feat']);
 const version=items.find((i:any)=>i.name==='Version Feat');
 expect(version.provenance.index).toBe(0);
 expect(version.payload.mechanics.upstreamFeature.entries).toEqual(['Fixture','Extra fixture']);
 expect(version.metadata.versionOrigin.containerIndex).toBe(0);
 expect(r.features.diagnostics).toEqual([expect.objectContaining({code:'versionSourceSelectionPending'})]);
 expect(stageImportV3(r.features.packs[0]).ok).toBe(true);
});

test('species versions have distinct physical identities and exact root/source authorization',()=>{
 const {describeVersionScope,versionAuthorization,verifyVersionOutput}=require('../../scripts/5etools/functional-version-scope');
 const {assembleReviewConversion}=require('../../scripts/5etools/functional-convert');
 const {digest}=require('../../scripts/5etools/integrated-review');
 const {identity}=require('../../scripts/5etools/resolver');
 const root={name:'Fixture Species',source,edition:'classic',size:['M'],speed:30,creatureTypes:['humanoid'],entries:[{name:'Trait',entries:['Fixture']}],_versions:[{name:'Alternate Species',source:'OTHER',darkvision:60},{name:'Excluded Species',source:'NO'},{_abstract:{name:'Lineage {{suffix}}',source},_implementations:[{_variables:{suffix:'A'},speed:35}]}]};
 const sub={name:'Branch',source,raceName:root.name,raceSource:source,edition:'classic',entries:[{name:'Branch Trait',entries:['Fixture']}],_versions:[{name:'Alternate Branch',source,darkvision:30},{name:'Wrong Owner',source,raceSource:'OTHER'}]};
 const s=fixture(),read=s.readJson;
 s.readJson=(p:string)=>p==='data/races.json'?{race:[root],subrace:[sub]}:read(p);
 const decisions=new Map([['["main","NEW"]','include'],['["main","OTHER"]','include'],['["main","NO"]','exclude']]);
 const rows=[['race',root],['subrace',sub]].map(([kind,value])=>{
  const descriptor={origin:'main',path:'data/races.json',kind,index:0,blob,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main',source]),disposition:'included',valueFingerprint:digest(value)};
  return {...descriptor,versions:describeVersionScope(descriptor,value,decisions)};
 });
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits:{main:s.commit,homebrew:'b'.repeat(40),application:'c'.repeat(40)},bindings:{corpus:'fixture',scope:'fixture'},rows};
 const plan={...body,fingerprint:digest(body)};
 const selection=[pick('data/races.json','race'),pick('data/races.json','subrace')];
 const r=buildFunctionalOriginFeatures(s,selection,versionAuthorization(plan)).origins;
 expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:3,versionsBlocked:2});
 const items=r.packs.flatMap((p:any)=>p.items);
 expect(new Set(items.map((i:any)=>i.id)).size).toBe(5);
 const foreign=items.find((i:any)=>i.name==='Alternate Species');
 const branch=items.find((i:any)=>i.name==='Fixture Species (Alternate Branch)');
 expect(foreign.provenance).toMatchObject({entityKey:identity('race',root),sourceCode:'OTHER',index:0});
 expect(foreign.payload.darkvisionFt).toBe(60);
 expect(branch.payload.darkvisionFt).toBe(30);
 expect(branch.provenance.entityKey).toBe(identity('subrace',sub));
 expect(branch.metadata.reviewCodes).toContain('speciesVersionSelectionPending');
 expect(verifyVersionOutput(rows[1],branch)).toBe(true);
 expect(verifyVersionOutput(rows[1],{...branch,id:'tampered'})).toBe(false);
 expect(verifyVersionOutput(rows[1],{...branch,name:'Wrong display name'})).toBe(false);
 const assembled=assembleReviewConversion(plan,[{stage:'a5.6',kinds:['species','background'],result:r}],stageImportV3);
 expect(assembled.manifest.counts).toMatchObject({exportedItems:5,validationBlocked:0,selected:2});
 expect(assembled.manifest.ledger[0].versions.map((v:any)=>v.outputs.length)).toEqual([1,0,1]);
 expect(buildFunctionalOriginFeatures(s,[selection[1]]).origins.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({code:'subraceParentNotSelected'})]));
});

test('expands named subrace variants against the merged base, without duplicated traits or display names',()=>{
 const {describeVersionScope,versionAuthorization,verifyVersionOutput}=require('../../scripts/5etools/functional-version-scope');
 const {digest}=require('../../scripts/5etools/integrated-review');
 const root={name:'Fixture Species',source,edition:'classic',size:['M'],speed:30,creatureTypes:['humanoid'],entries:[{name:'Inherited Trait',entries:['Base']},{name:'Keep Once',entries:['Base']}],languageProficiencies:[{common:true}]};
 const sub={name:'Branch',source,raceName:root.name,raceSource:source,entries:[{name:'Branch Trait',entries:['Child']}],_versions:[
  {name:'Fixture Species (Branch; Alternate)',source,_mod:{entries:[{mode:'replaceArr',replace:'Inherited Trait',items:{name:'New Trait',entries:['Version']}},{mode:'removeArr',names:'Branch Trait'}]}},
  {name:'Relative Alternate',source,_mod:{entries:{mode:'appendArr',items:{name:'Extra',entries:['Version']}}}},
  {name:'Bad Target',source,_mod:{entries:{mode:'removeArr',names:'Absent'}}}
 ]};
 const s=fixture(),read=s.readJson;s.readJson=(p:string)=>p==='data/races.json'?{race:[root],subrace:[sub]}:read(p);
 const descriptor={origin:'main',path:'data/races.json',kind:'subrace',index:0,blob,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main',source]),disposition:'included',valueFingerprint:digest(sub)};
 const row={...descriptor,versions:describeVersionScope(descriptor,sub,new Map([['["main","NEW"]','include']]))};
 const r=buildFunctionalOriginFeatures(s,[pick('data/races.json','race'),pick('data/races.json','subrace')],versionAuthorization({rows:[row]})).origins;
 expect(r.counts.NEW).toMatchObject({total:2,converted:2,versionsConverted:2,versionsBlocked:1});
 const items=r.packs.flatMap((p:any)=>p.items),version=items.find((i:any)=>i.name==='Fixture Species (Branch; Alternate)');
 expect(version.payload.mechanics.upstreamOrigin.entries.map((e:any)=>e.name)).toEqual(['New Trait','Keep Once']);
 expect(version.payload.mechanics.upstreamOrigin.languageProficiencies).toEqual([{common:true}]);
 expect(version.payload.mechanics.versionBaseSubrace.entries).toEqual(sub.entries);
 expect(version.metadata.reviewCodes).toContain('subraceVersionAfterMergeReviewPending');
 expect(verifyVersionOutput(row,version)).toBe(true);
 expect(items.find((i:any)=>i.name==='Fixture Species (Relative Alternate)').payload.mechanics.upstreamOrigin.entries.map((e:any)=>e.name)).toEqual(['Inherited Trait','Keep Once','Branch Trait','Extra']);
 expect(r.diagnostics).toEqual([expect.objectContaining({code:'missingModTarget'})]);
 expect(stageImportV3(r.packs[0]).ok).toBe(true);
 const tampered=JSON.parse(JSON.stringify(version));tampered.payload.mechanics.versionBaseSubrace.raceSource='OTHER';
 expect(verifyVersionOutput(row,tampered)).toBe(false);
 const base=items.find((i:any)=>i.name==='Fixture Species (Branch)');
 expect(base.payload.mechanics.upstreamOrigin.entries.map((e:any)=>e.name)).toEqual(['Inherited Trait','Keep Once','Branch Trait']);
});

test('functional unnamed subraces retain distinct source identities and expand versions on the merged race',()=>{
 const {identity}=require('../../scripts/5etools/resolver');
 const {describeVersionScope,versionAuthorization,verifyVersionOutput}=require('../../scripts/5etools/functional-version-scope');
 const {assembleReviewConversion}=require('../../scripts/5etools/functional-convert');
 const {digest}=require('../../scripts/5etools/integrated-review');
 const root={name:'Fixture Species',source,edition:'classic',size:['M'],speed:30,creatureTypes:['humanoid'],entries:[{name:'Inherited Trait',entries:['Base']}]};
 const sub={source,raceName:root.name,raceSource:source,ability:[{str:1}],_versions:[{_abstract:{name:'Fixture Species ({{suffix}})',source,_mod:{entries:{mode:'replaceArr',replace:'Inherited Trait',items:{name:'Version Trait',entries:['Variant']}}}},_implementations:[{_variables:{suffix:'A'},darkvision:60}]}]};
 const s=fixture(),read=s.readJson;s.readJson=(p:string)=>p==='data/races.json'?{race:[root],subrace:[sub]}:read(p);
 const selection=[pick('data/races.json','race'),pick('data/races.json','subrace')];
 const decisions=new Map([['["main","NEW"]','include']]);
 const rows=[['race',root],['subrace',sub]].map(([kind,value])=>{
  const descriptor={origin:'main',path:'data/races.json',kind,index:0,blob,rootArray:true,lane:'resolverEntity',sourceId:JSON.stringify(['main',source]),disposition:'included',valueFingerprint:digest(value)};
  return {...descriptor,versions:describeVersionScope(descriptor,value,decisions)};
 });
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits:{main:s.commit,homebrew:'b'.repeat(40),application:'c'.repeat(40)},bindings:{corpus:'fixture',scope:'fixture'},rows};
 const plan={...body,fingerprint:digest(body)};
 const r=buildFunctionalOriginFeatures(s,selection,versionAuthorization(plan)).origins;
 expect(r.counts.NEW).toMatchObject({total:2,converted:2,blocked:0,versionsConverted:1});
 const items=r.packs.flatMap((p:any)=>p.items);
 expect(items.map((i:any)=>i.name).sort()).toEqual(['Fixture Species','Fixture Species (A)','Fixture Species (Base)']);
 const base=items.find((i:any)=>i.name==='Fixture Species (Base)'),unnamed=items.find((i:any)=>i.name==='Fixture Species'),version=items.find((i:any)=>i.name==='Fixture Species (A)');
 expect(base.provenance.entityKey).toBe(identity('race',root));
 expect(base.metadata.reviewCodes).toContain('unnamedSubraceBaseReviewPending');
 expect(unnamed.provenance.entityKey).toBe(JSON.stringify(['subrace','','new','fixture species','new']));
 expect(unnamed.payload.mechanics.subraceRecord).not.toHaveProperty('name');
 expect(unnamed.metadata.reviewCodes).toContain('unnamedSubraceSelectionPending');
 expect(new Set(items.map((i:any)=>i.id)).size).toBe(3);
 expect(new Set(items.map((i:any)=>i.identity.canonicalKey)).size).toBe(3);
 expect(version.payload.darkvisionFt).toBe(60);
 expect(version.payload.mechanics.upstreamOrigin.entries.map((e:any)=>e.name)).toEqual(['Version Trait']);
 expect(version.payload.mechanics.versionBaseSubrace).not.toHaveProperty('name');
 expect(verifyVersionOutput(rows[1],version)).toBe(true);
 expect(stageImportV3(r.packs[0]).ok).toBe(true);
 expect(assembleReviewConversion(plan,[{stage:'a5.6',kinds:['species','background'],result:r}],stageImportV3).manifest.counts).toMatchObject({selected:2,exportedItems:3,validationBlocked:0});
 expect(()=>identity('subrace',sub)).toThrow();
 for(const name of ['',null,'   ',42])expect(()=>identity('subrace',{...sub,name},{allowUnnamedSubrace:true})).toThrow();
 expect(()=>identity('subrace',{...sub,raceSource:undefined},{allowUnnamedSubrace:true})).toThrow();
 const missing=buildFunctionalOriginFeatures(s,[selection[1]]).origins;
 expect(missing.packs).toEqual([]);
 expect(missing.diagnostics).toEqual([expect.objectContaining({code:'subraceParentNotSelected'})]);
 const duplicate=fixture(),old=duplicate.readJson;duplicate.readJson=(p:string)=>p==='data/races.json'?{race:[root],subrace:[sub,sub]}:old(p);
 const blocked=buildFunctionalOriginFeatures(duplicate,[...selection,pick('data/races.json','subrace',1)]).origins;
 expect(blocked.counts.NEW.byKind.subrace).toMatchObject({total:2,converted:0,blocked:2});
});

describe('functional qualified subrace copy owner',()=>{
 const {identity}=require('../../scripts/5etools/resolver');
 const root={name:'Fixture Species',source:'PHB',edition:'classic',size:['M'],speed:30,creatureTypes:['humanoid'],entries:[{name:'Base Trait',entries:['Base']}]};
 const target={name:'Branch',source:'PHB',raceName:root.name,raceSource:'PHB',ability:[{str:1}],entries:[{name:'Inherited Trait',entries:['Branch']}]};
 const child={name:'Copied Branch',source:'NEW',_copy:{name:target.name,source:target.source,raceName:root.name,raceSource:'PHB',_mod:{entries:{mode:'appendArr',items:{name:'Copy Trait',entries:['Child']}}}}};
 const run=(parents:Record<string,unknown>[],row:Record<string,unknown>=child)=>{
  const s=fixture(),read=s.readJson;
  s.readJson=(p:string)=>p==='data/races.json'?{race:[root],subrace:[...parents,row]}:read(p);
  return buildFunctionalOriginFeatures(s,[pick('data/races.json','subrace',parents.length,'NEW')]).origins;
 };
 test('inherits an exact qualified owner without mutating the raw copy or historical identity rules',()=>{
  const before=JSON.stringify(child),r=run([target]),pack=r.packs[0],i=pack.items[0];
  const key=identity('subrace',{...child,raceName:root.name,raceSource:'PHB'});
  expect(r.counts.NEW).toMatchObject({total:1,converted:1,blocked:0});
  expect(i.name).toBe('Fixture Species (Copied Branch)');
  expect(i.provenance).toMatchObject({entityKey:key,index:1,path:'data/races.json',blob,sourceCode:'NEW'});
  expect(i.provenance.lineage).toEqual([JSON.stringify(['main',identity('subrace',target)]),JSON.stringify(['main',identity('race',root)])]);
  expect(i.payload.mechanics.rawSubraceCopy).toEqual(child);
  expect(i.payload.mechanics.subraceRecord).toMatchObject({raceName:root.name,raceSource:'PHB',ability:[{str:1}]});
  expect(i.payload.mechanics.upstreamOrigin.entries.map((e:any)=>e.name)).toEqual(['Base Trait','Inherited Trait','Copy Trait']);
  expect(i.metadata.subraceOwnerEvidence).toMatchObject({basis:'qualifiedCopyTarget',targetKey:identity('subrace',target),index:0,blob,owner:{raceName:root.name,raceSource:'PHB'},activation:'review-required'});
  expect(i.metadata.reviewCodes).toEqual(expect.arrayContaining(['subraceCopyOwnerReviewPending','subraceParentNotSelected']));
  expect(stageImportV3(pack).ok).toBe(true);
  expect(JSON.stringify(child)).toBe(before);
  expect(()=>identity('subrace',child)).toThrow();
  expect(()=>identity('subrace',child,{allowUnnamedSubrace:true})).toThrow();
 });
 test('fails closed for missing or ambiguous targets and incomplete owner evidence',()=>{
  for(const [parents,code] of [[[],'missingReference'],[[target,target],'ambiguousReference']] as const){
   const r=run([...parents]);
   expect(r.packs).toEqual([]);
   expect(r.diagnostics).toEqual([expect.objectContaining({code})]);
  }
  for(const row of [{...child,raceName:null},{...child,raceSource:'PHB'},{...child,_copy:{...child._copy,raceSource:''}},{...child,_copy:{...child._copy,raceName:undefined}},{...child,_versions:[]}]){
   const r=run([target],row);
   expect(r.packs).toEqual([]);
   expect(r.diagnostics).toEqual([expect.objectContaining({code:'invalidIdentity'})]);
  }
  const altered={...child,_copy:{...child._copy,_mod:{raceName:{mode:'setProp',value:'Other'}}}};
  expect(run([target],altered).packs).toEqual([]);
 });
});
