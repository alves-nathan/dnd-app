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
