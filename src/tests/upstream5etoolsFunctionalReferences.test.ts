import {stageImportV3} from '../compendium/importV3Staging';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {createHash} from 'node:crypto';
const {digest}=require('../../scripts/5etools/integrated-review');
const {buildReferencePacks,validateReferencePacks,createReferenceIndex}=require('../../scripts/5etools/functional-reference-pack');
const {assembleReviewConversion,writePrivateReviewConversion,publicConversionSummary}=require('../../scripts/5etools/functional-convert');
const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
function fixture(){
 const row=(kind:string,lane:string,value:unknown,extra:Record<string,unknown>={})=>{
  const descriptor={origin:'main',path:'data/reference-fixture.json',blob:'d'.repeat(40),kind,index:0,rootArray:true,lane,sourceId:JSON.stringify(['main','FIX']),attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(value),...extra};
  return {descriptor,value};
 };
 const rows=[
  row('data','publicationSection',{name:'Fixture chapter',entries:[{name:'Fixture section',entries:['Private fixture narrative']}]},{path:'data/book/book-fix.json',attribution:'publicationPath'}),
  row('table','resolverEntity',{name:'Fixture table',rows:[[1,'Fixture']]}),
  row('itemProperty','resolverEntity',{abbreviation:'FIX',entries:['Fixture definition']}),
  row('disease','resolverEntity',{name:'Fixture disease',entries:['Fixture']}),
  row('spell','resolverEntity',{name:'Fixture spell'}),
  row('unfamiliar','otherCollection',{name:'Unknown collection'}),
  row('data','publicationSection',{name:'Excluded chapter'},{path:'data/book/book-excluded.json',disposition:'excluded',sourceId:JSON.stringify(['main','EXCLUDED'])}),
  row('status','resolverEntity',{name:'Brew status'},{origin:'homebrew',sourceId:JSON.stringify(['homebrew','BREW'])}),
  row('_meta','supportMetadata',{sources:['Fixture']},{rootArray:false,index:null,disposition:'sharedSupportPending',sourceId:JSON.stringify(['main',null])})
 ];
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits,bindings:{corpus:'fixture',scope:'fixture'},rows:rows.map(r=>r.descriptor)};
 return {plan:{...body,fingerprint:digest(body)},inputs:rows.filter(r=>r.descriptor.disposition==='included')};
}
describe('private functional reference conversion',()=>{
 test('creates source scoped consultation and definition packs, keeps mechanical reference gaps explicit',()=>{
  const {plan,inputs}=fixture(),packs=buildReferencePacks(plan,inputs);
  expect(packs).toHaveLength(4);
  expect(validateReferencePacks(plan,packs).size).toBe(5);
  const index=createReferenceIndex(plan,packs),found=index.search({query:'fixture chapter',sourceId:JSON.stringify(['main','FIX'])});
  expect(found.total).toBe(1);
  expect(index.get(found.results[0].id).content.entries[0].entries).toEqual(['Private fixture narrative']);
  expect(index.search({usage:'mechanicalReferencePending'}).results.map((r:any)=>r.kind)).toEqual(['disease']);
  expect(index.search({query:'Excluded'}).total).toBe(0);
  expect(index.search({query:'Brew'}).total).toBe(0);
  expect(index.search({query:'Unknown collection'}).total).toBe(0);
  const aux=index.search({usage:'auxiliaryPending'});
  expect(aux.total).toBe(1);
  expect(index.get(aux.results[0].id)).toMatchObject({usage:'auxiliaryPending',mechanicallyExecutable:false,content:{name:'Unknown collection'}});
  expect(index.search({limit:1,offset:1}).results).toHaveLength(1);
  const result=assembleReviewConversion(plan,[],stageImportV3,packs);
  expect(result.manifest.counts).toMatchObject({selected:7,consultationReview:2,definitionSupportReview:1,mechanicalReferencePending:1,conversionPending:1,auxiliaryPending:1,homebrewPending:1,excluded:1,sharedSupportPending:1,referenceRecords:5,exportedItems:0});
  expect(result.manifest.referenceFiles).toHaveLength(4);
  expect(result.manifest.pendingReview).toMatchObject({auxiliaryEvidenceRecords:1,byOwner:{'19A':2,'19A.3':1,'19C/19D':1},complete:false});
  expect(result.manifest.ledger.find((r:any)=>r.status==='auxiliaryPending')).toMatchObject({referenceOutput:{usage:'auxiliaryPending'},pendingWork:[{code:'auxiliaryEvidencePreserved',owner:'19A'}]});
  expect(result.manifest.ledger.filter((r:any)=>r.referenceOutput?.usage==='auxiliaryPending').every((r:any)=>r.status==='auxiliaryPending')).toBe(true);
  expect(result.manifest.ledger.filter((r:any)=>r.status==='mechanicalReferencePending').every((r:any)=>r.referenceOutput?.usage==='mechanicalReferencePending')).toBe(true);
  expect(result.manifest.referenceValidation).toBe('inputBound');
  expect(result.manifest.runtimeEligible).toBe(false);
  expect(JSON.stringify(publicConversionSummary(result.manifest))).not.toContain('Private fixture narrative');
  expect(buildReferencePacks(plan,[...inputs].reverse())).toEqual(packs);
 });
 test('rejects missing records, tampering and attempts to export unselected content',()=>{
  const {plan,inputs}=fixture(),packs=buildReferencePacks(plan,inputs);
  expect(()=>buildReferencePacks(plan,inputs.slice(1))).toThrow('functionalReferenceSelectionIncomplete');
  expect(()=>validateReferencePacks(plan,packs.slice(1))).toThrow('functionalReferenceCoverageMismatch');
  const altered=JSON.parse(JSON.stringify(packs)),first=altered[0];first.records[0].content={name:'Changed'};
  const {fingerprint,...body}=first;first.fingerprint=digest(body);
  expect(()=>validateReferencePacks(plan,altered)).toThrow('functionalReferenceInputMismatch');
  expect(()=>buildReferencePacks(plan,[...inputs,{descriptor:plan.rows.find(r=>r.disposition==='excluded'),value:{name:'Excluded chapter'}}])).toThrow('functionalReferenceInputMismatch');
 });
 test('writes reference artifacts even without mechanical outputs, and verifies byte hashes',()=>{
  const {plan,inputs}=fixture(),r=assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,inputs)),dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-reference-')),out=path.join(dir,'review');
  try{
   writePrivateReviewConversion(r,out,process.cwd());
   for(const f of r.manifest.referenceFiles)expect(createHash('sha256').update(fs.readFileSync(path.join(out,f.file))).digest('hex')).toBe(f.sha256);
   expect(JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8')).referenceFiles).toEqual(r.manifest.referenceFiles);
   const changed=JSON.parse(JSON.stringify(r));changed.referencePacks[0].records[0].title='Changed';
   const bad=path.join(dir,'bad');
   expect(()=>writePrivateReviewConversion(changed,bad,process.cwd())).toThrow('functionalConversionReferenceFileMismatch');
   expect(fs.existsSync(bad)).toBe(false);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 });
});

test('retains selected non-array support evidence, not source-less shared metadata',()=>{
 const {plan,inputs}=fixture();
 const value={fixture:['support']},descriptor={...plan.rows[8],sourceId:JSON.stringify(['main','FIX']),disposition:'included',valueFingerprint:digest(value)};
 const body={...plan,rows:[...plan.rows.slice(0,8),descriptor]}, {fingerprint,...unsealed}=body;
 const selected={...unsealed,fingerprint:digest(unsealed)},packs=buildReferencePacks(selected,[...inputs,{descriptor,value}]);
 const index=createReferenceIndex(selected,packs),aux=index.search({usage:'auxiliaryPending'});
 expect(aux.total).toBe(2);
 const support=aux.results.find((r:any)=>r.kind==='_meta');
 expect(index.get(support.id)).toMatchObject({provenance:{index:null,rootArray:false,lane:'supportMetadata'},content:value,mechanicallyExecutable:false});
 expect(index.search({kind:'_meta'}).total).toBe(0);
 expect(validateReferencePacks(selected,packs).size).toBe(6);
 const result=assembleReviewConversion(selected,[],stageImportV3,packs);
 expect(result.manifest.counts).toMatchObject({auxiliaryPending:2,referenceRecords:6});
 expect(result.manifest.pendingReview.auxiliaryEvidenceRecords).toBe(2);
 const changed=JSON.parse(JSON.stringify(packs)),p=changed.find((p:any)=>p.usage==='auxiliaryPending');
 p.records.find((r:any)=>r.kind==='_meta').provenance.rootArray=true;
 const {fingerprint:old,...packBody}=p;p.fingerprint=digest(packBody);
 expect(()=>validateReferencePacks(selected,changed)).toThrow('functionalReferenceRecordInvalid');
});

test('routes verified auxiliary collections and keeps external VTT data in a separate non-executable bucket',()=>{
 const {summarizeLedger}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const {plan,inputs}=fixture();
 const specs=[
  ['data/recipes.json','recipe','otherCollection','consultation'],
  ['data/homecrafts.json','crochetPattern','otherCollection','consultation'],
  ['data/names.json','name','otherCollection','consultation'],
  ['data/fluff-recipes.json','recipeFluff','otherCollection','consultation'],
  ['data/fluff-homecrafts.json','crochetPatternFluff','otherCollection','consultation'],
  ['data/fluff-bastions.json','facilityFluff','otherCollection','consultation'],
  ['data/fluff-languages.json','languageFluff','otherCollection','consultation'],
  ['data/fluff-charcreationoptions.json','charoptionFluff','otherCollection','consultation'],
  ['data/encounters.json','encounter','otherCollection','mechanicalReferencePending'],
  ['data/loot.json','hoard','otherCollection','mechanicalReferencePending'],
  ['data/foundry-items.json','item','unscannedEntity','auxiliaryPending'],
  ['data/foundry-races.json','raceFeature','otherCollection','auxiliaryPending'],
  ['data/unfamiliar.json','recipe','otherCollection','auxiliaryPending'],
  ['data/recipes.json','unfamiliar','otherCollection','auxiliaryPending']
 ];
 const added=specs.map(([path,kind,lane])=>{
  const value={name:'PRIVATE_FIXTURE_NAME',source:'FIX',entries:['PRIVATE_FIXTURE_TEXT']};
  const descriptor={...plan.rows[0],path,kind,lane,valueFingerprint:digest(value)};
  return {descriptor,value};
 });
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]};
 const bound={...extended,fingerprint:digest(extended)},packs=buildReferencePacks(bound,[...inputs,...added]),index=createReferenceIndex(bound,packs);
 const records=packs.flatMap((p:any)=>p.records);
 const old=buildReferencePacks(plan,inputs).flatMap((p:any)=>p.records);
 for(const r of old)expect(records.find((v:any)=>v.id===r.id)).toEqual(r);
 for(const [path,kind,,usage] of specs){
  const r=records.find((r:any)=>r.provenance.path===path&&r.kind===kind);
  expect(r).toMatchObject({usage,mechanicallyExecutable:false,activation:'review-required'});
  if(path.includes('foundry-'))expect(r.provenance.auxiliaryCategory).toBe('externalVttSupport');
 }
 expect(index.search({query:'PRIVATE_FIXTURE_NAME'}).total).toBe(10);
 const result=assembleReviewConversion(bound,[],stageImportV3,packs),summary=summarizeLedger(result.manifest);
 expect(result.manifest.counts).toMatchObject({consultationReview:10,mechanicalReferencePending:3,auxiliaryPending:5,referenceRecords:19,conversionPending:1});
 expect(summary.auxiliaryByCategory).toEqual({externalVttSupport:2,unclassifiedCollection:3});
 expect(JSON.stringify(summary)).not.toContain('PRIVATE_FIXTURE_NAME');
 expect(JSON.stringify(summary)).not.toContain('data/foundry-items.json');
 const row=result.manifest.ledger.find((r:any)=>r.referenceOutput?.auxiliaryCategory==='externalVttSupport');
 expect(row).toMatchObject({status:'auxiliaryPending',pendingWork:[{code:'auxiliaryEvidencePreserved',owner:'19A'}]});
});

test('approved Homebrew references remain separate, exact and non-executable; canonical rows stay pending',()=>{
 const {plan,inputs}=fixture(),sourceId=JSON.stringify(['homebrew','FIX']),path='fixture/brew.json',blob='e'.repeat(40);
 const review={sourceId:'upstream:homebrew:source:fixture',sourceFingerprint:'fixture',decisionFingerprint:'fixture',path,blob,declarationIndex:0,classification:'third-party',rulesEra:'2024',distribution:'blocked',activation:'review-required'};
 const add=(kind:string,lane:string,index:number,extra:Record<string,unknown>={})=>{
  const value={name:'BREW_FIXTURE',source:'FIX'};
  return {value,descriptor:{...plan.rows[0],origin:'homebrew',sourceId,path,blob,kind,lane,index,attribution:'explicitRecord',homebrewReview:review,valueFingerprint:digest(value),...extra}};
 };
 const added=[add('table','resolverEntity',0),add('spell','resolverEntity',0),add('itemProperty','resolverEntity',0),add('recipe','otherCollection',0),add('table','resolverEntity',1,{homebrewReview:undefined}),add('table','resolverEntity',2,{path:'wrong.json'}),add('table','resolverEntity',3,{disposition:'excluded'})];
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]},bound={...extended,fingerprint:digest(extended)};
 const packs=buildReferencePacks(bound,[...inputs,...added.filter(r=>r.descriptor.disposition==='included')]),idx=createReferenceIndex(bound,packs);
 const brew=packs.filter((p:any)=>p.sourceId===sourceId).flatMap((p:any)=>p.records);
 expect(brew.map((r:any)=>r.usage).sort()).toEqual(['auxiliaryPending','consultation','definitionSupport']);
 expect(brew.every((r:any)=>r.mechanicallyExecutable===false&&r.provenance.commit===commits.homebrew&&r.provenance.homebrewReview.distribution==='blocked')).toBe(true);
 expect(idx.search({sourceId}).total).toBe(2);
 expect(idx.search({sourceId,usage:'auxiliaryPending'}).total).toBe(1);
 const result=assembleReviewConversion(bound,[],stageImportV3,packs);
 expect(result.manifest.counts).toMatchObject({homebrewPending:4,referenceRecords:8,auxiliaryPending:2});
 expect(result.manifest.runtimeEligible).toBe(false);
 expect(JSON.stringify(publicConversionSummary(result.manifest))).not.toContain('BREW_FIXTURE');
});

test('preserves only approved exact unique-file metadata and reports full private source coverage without leaking identifiers in public summary',()=>{
 const {plan,inputs}=fixture(),value={sources:[{json:'PRIVATE-FIXTURE-SOURCE'}],edition:'one'},sourceId=JSON.stringify(['homebrew','PRIVATE-FIXTURE-SOURCE']);
 const descriptor={origin:'homebrew',path:'spell/private-fixture.json',blob:'e'.repeat(40),kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',sourceId,attribution:'uniqueIndexedFile',disposition:'included',valueFingerprint:digest(value),
  homebrewReview:{path:'spell/private-fixture.json',blob:'e'.repeat(40),classification:'homebrew',distribution:'blocked',activation:'review-required',fileMetadataFingerprint:digest(value)}};
 const shared={...descriptor,path:'spell/shared-fixture.json',homebrewReview:undefined};
 const body={...plan,rows:[...plan.rows,descriptor,shared]};const {fingerprint:_,...unsigned}=body;
 const p={...unsigned,fingerprint:digest(unsigned)};
 const packs=buildReferencePacks(p,[...inputs,{descriptor,value},{descriptor:shared,value}]),result=assembleReviewConversion(p,[],stageImportV3,packs);
 expect(validateReferencePacks(p,packs).size).toBe(6);
 expect(result.manifest.coverage.byFamily.homebrew.metadata).toMatchObject({observed:2,selected:2,approved:1,referenceOutputs:1,mechanicalOutputs:0,byStatus:{auxiliaryPending:1,homebrewPending:1}});
 expect(result.manifest.coverage.bySource.find((s:any)=>s.sourceId===sourceId).totals.observed).toBe(2);
 expect(result.manifest.coverage.observed).toBe(p.rows.length);
 expect(JSON.stringify(publicConversionSummary(result.manifest))).not.toContain('PRIVATE-FIXTURE-SOURCE');
 const index=createReferenceIndex(p,packs);
 expect(index.search({sourceId}).total).toBe(0);
 expect(index.search({sourceId,usage:'auxiliaryPending'}).total).toBe(1);
});

test('classifies exact history and creature templates and separates technical tooling evidence without closing review',()=>{
 const {plan,inputs}=fixture();
 const specs=[
  ['data/life.json','lifeClass','otherCollection','consultation',null],
  ['data/life.json','lifeBackground','otherCollection','consultation',null],
  ['data/makebrew-creature.json','makebrewCreatureTrait','otherCollection','mechanicalReferencePending',null],
  ['data/makebrew-creature.json','makebrewCreatureAction','otherCollection','mechanicalReferencePending',null],
  ['data/monsterfeatures.json','monsterfeatures','otherCollection','mechanicalReferencePending',null],
  ['data/makecards.json','reducedItemProperty','otherCollection','auxiliaryPending','externalToolEvidence'],
  ['data/renderdemo.json','renderdemo','otherCollection','auxiliaryPending','externalToolEvidence'],
  ['data/encounterbuilder.json','encounterShape','otherCollection','auxiliaryPending','mechanicalSupportReview'],
  ['data/msbcr.json','cr','otherCollection','auxiliaryPending','mechanicalSupportReview'],
  ['data/foundry-actions.json','action','unscannedEntity','auxiliaryPending','externalToolEvidence'],
  ['data/foundry-items.json','itemProperty','unscannedEntity','auxiliaryPending','externalToolEvidence'],
  ['data/unrelated.json','lifeClass','otherCollection','auxiliaryPending','unclassifiedReview']
 ];
 const added=specs.map(([path,kind,lane])=>{
  const value={name:'Fixture',source:'FIX',entries:['Fixture.']};
  return {descriptor:{...plan.rows[0],path,kind,lane,valueFingerprint:digest(value)},value};
 });
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]},bound={...extended,fingerprint:digest(extended)};
 const packs=buildReferencePacks(bound,[...inputs,...added]),records=packs.flatMap((p:any)=>p.records);
 for(const [path,kind,,usage,role] of specs){
  const r=records.find((v:any)=>v.provenance.path===path&&v.kind===kind);
  expect(r).toMatchObject({usage,mechanicallyExecutable:false});
  if(role)expect(r.provenance.auxiliaryRole).toBe(role);
 }
 const r=assembleReviewConversion(bound,[],stageImportV3,packs);
 expect(r.manifest.counts).toMatchObject({consultationReview:4,mechanicalReferencePending:4,auxiliaryPending:8,referenceRecords:17});
 const summary=require('../../scripts/5etools/functional-corpus-rehearsal').summarizeLedger(r.manifest);
 expect(summary.auxiliaryByRole).toEqual({externalToolEvidence:4,mechanicalSupportReview:2,unclassifiedReview:2});
 expect(r.manifest.complete).toBe(false);
 expect(createReferenceIndex(bound,packs).search({kind:'renderdemo'}).total).toBe(0);
});

test('auxiliary disposition binds exact private groups, never silently excludes or promotes unresolved entities',()=>{
 const {prepareAuxiliaryDisposition,applyAuxiliaryDisposition}=require('../../scripts/5etools/functional-auxiliary-disposition');
 const {plan,inputs}=fixture(),value={name:'Private evidence',source:'FIX'};
 const added=[
  {path:'data/foundry-items.json',kind:'item',lane:'unscannedEntity'},
  {path:'data/unknown.json',kind:'spell',lane:'unscannedEntity'},
  {path:'data/unknown.json',kind:'creatureDetails',lane:'otherCollection'}
 ].map(v=>({value,descriptor:{...plan.rows[0],...v,valueFingerprint:digest(value)}}));
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]},bound={...extended,fingerprint:digest(extended)};
 const m=assembleReviewConversion(bound,[],stageImportV3,buildReferencePacks(bound,[...inputs,...added])).manifest;
 const {worksheet,decisionsTemplate}=prepareAuxiliaryDisposition(m);
 expect(worksheet.counts).toMatchObject({preserved:4,missing:0,byFamily:{items:1,spells:1,other:2},byRole:{externalToolEvidence:1,entityClassificationReview:1,unclassifiedReview:2}});
 expect(applyAuxiliaryDisposition(m,worksheet,decisionsTemplate).summary.undecidedRows).toBe(4);
 const tool=worksheet.candidates.find((g:any)=>g.role==='externalToolEvidence'),unknown=worksheet.candidates.find((g:any)=>g.role==='entityClassificationReview');
 const decision={groupId:tool.groupId,rowFingerprint:tool.rowFingerprint,disposition:'retainTechnicalEvidence',reviewer:'fixture',reason:'fixture'};
 const doc={...decisionsTemplate,decisions:[decision]},result=applyAuxiliaryDisposition(m,worksheet,doc);
 expect(result.summary).toMatchObject({rows:4,technicalEvidenceRows:1,undecidedRows:3});
 expect(result).toMatchObject({complete:false,runtimeEligible:false,executable:false});
 expect(m.counts.auxiliaryPending).toBe(4);
 expect(JSON.stringify(result.summary)).not.toContain('data/foundry-items.json');
 expect(()=>applyAuxiliaryDisposition(m,worksheet,{...doc,decisions:[decision,decision]})).toThrow('functionalAuxiliaryDecisionBindingMismatch');
 expect(()=>applyAuxiliaryDisposition(m,worksheet,{...doc,decisions:[{...decision,groupId:unknown.groupId,rowFingerprint:unknown.rowFingerprint}]})).toThrow('functionalAuxiliaryDispositionNotAuthorized');
 expect(()=>applyAuxiliaryDisposition(m,worksheet,{...doc,decisions:[{...decision,disposition:'exclude'}]})).toThrow('functionalAuxiliaryDispositionNotAuthorized');
 expect(()=>applyAuxiliaryDisposition(m,worksheet,{...doc,decisions:[{...decision,rowFingerprint:'stale'}]})).toThrow('functionalAuxiliaryDecisionBindingMismatch');
 const stale=JSON.parse(JSON.stringify(worksheet));stale.candidates[0].rows=[];
 expect(()=>applyAuxiliaryDisposition(m,stale,doc)).toThrow('functionalAuxiliaryWorksheetStale');
});

test('isolates exact nested Foundry adapters and builds a fail-closed private initial catalog contract',()=>{
 const {buildInitialCatalogContract,publicInitialCatalogSummary}=require('../../scripts/5etools/functional-initial-catalog-contract');
 const {prepareAuxiliaryDisposition,applyAuxiliaryDisposition}=require('../../scripts/5etools/functional-auxiliary-disposition');
 const {plan,inputs}=fixture(),value={name:'Private adapter',source:'FIX'};
 const specs=[['data/class/foundry.json','classFeature'],['data/spells/foundry.json','spell'],['data/bestiary/foundry.json','monster'],['data/unknown/foundry.json','spell']];
 const added=specs.map(([path,kind])=>({descriptor:{...plan.rows[0],path,kind,lane:'unscannedEntity',valueFingerprint:digest(value)},value}));
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]},bound={...extended,fingerprint:digest(extended)};
 const packs=buildReferencePacks(bound,[...inputs,...added]),m=assembleReviewConversion(bound,[],stageImportV3,packs).manifest;
 const records=packs.flatMap((p:any)=>p.records);
 for(const [path,kind] of specs){
  const record=records.find((r:any)=>r.provenance.path===path&&r.kind===kind);
  expect(record).toMatchObject({usage:'auxiliaryPending',provenance:{auxiliaryCategory:path.includes('unknown')?'unscannedEntity':'externalVttSupport'}});
 }
 const {worksheet,decisionsTemplate}=prepareAuxiliaryDisposition(m);
 const doc={...decisionsTemplate,decisions:decisionsTemplate.decisions.map((d:any)=>worksheet.candidates.some((g:any)=>g.groupId===d.groupId&&g.role==='externalToolEvidence')?{...d,disposition:'retainTechnicalEvidence',reviewer:'fixture',reason:'fixture'}:d)};
 const disposition=applyAuxiliaryDisposition(m,worksheet,doc),candidate=buildInitialCatalogContract(bound,m,disposition);
 expect(candidate.inventory.auxiliary).toMatchObject({rows:5,technicalEvidenceRows:3,undecidedRows:2});
 expect(candidate.readiness).toMatchObject({status:'blocked',gates:{offlineBootstrap:'notEstablished'}});
 expect(candidate.readiness.blockers).toEqual(expect.arrayContaining([{code:'auxiliaryDispositionPending',count:2},{code:'canonicalConversionPending',count:1},{code:'homebrewReviewPending',count:1}]));
 expect(candidate.requirements).toMatchObject({networkOnFirstLaunch:false,manualImportOnFirstLaunch:false,idempotentBootstrap:true,failClosed:true});
 expect(candidate).toMatchObject({runtimeEligible:false,executable:false,complete:false});
 expect(buildInitialCatalogContract(bound,m,disposition)).toEqual(candidate);
 expect(JSON.stringify(publicInitialCatalogSummary(candidate))).not.toContain('Private adapter');
 expect(JSON.stringify(publicInitialCatalogSummary(candidate))).not.toContain('data/class/foundry.json');
 expect(()=>buildInitialCatalogContract(bound,m,{...disposition,summary:{...disposition.summary,undecidedRows:0}})).toThrow('functionalInitialCatalogDispositionInvalid');
});

test('accounts for disjoint input coverage and binds pending consultation without clearing readiness blockers',()=>{
 const {buildInitialCatalogContract,publicInitialCatalogSummary}=require('../../scripts/5etools/functional-initial-catalog-contract');
 const {createPendingConsultation,publicPendingConsultationSummary}=require('../../scripts/5etools/functional-pending-consultation');
 const {plan,inputs}=fixture(),packs=buildReferencePacks(plan,inputs),m=assembleReviewConversion(plan,[],stageImportV3,packs).manifest;
 const reconciliationBody={schemaVersion:'dnd-upstream-identity-reconciliation.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:m.fingerprint},approval:false,executable:false,rows:[]};
 const reconciliation={...reconciliationBody,fingerprint:digest(reconciliationBody)};
 const snapshots=Object.fromEntries((['main','homebrew'] as const).map(origin=>[origin,{commit:plan.commits[origin],files:new Map(inputs.filter(v=>v.descriptor.origin===origin).map(v=>[v.descriptor.path,v.descriptor.blob])),readJson:(path:string)=>Object.fromEntries(inputs.filter(v=>v.descriptor.origin===origin&&v.descriptor.path===path).map(v=>[v.descriptor.kind,[v.value]]))}]));
 const evidence=createPendingConsultation(plan,m,snapshots,reconciliation).summary;
 const before=buildInitialCatalogContract(plan,m),after=buildInitialCatalogContract(plan,m,undefined,undefined,evidence);
 expect(before.inventory.consultation).toMatchObject({selectedRows:7,canonicalReviewRows:0,referenceReviewRows:5,pendingOutputlessRows:2,representedRows:5,verifiedPendingConsultationRows:0,remainingSelectedRows:2});
 expect(after.inventory.consultation).toMatchObject({selectedRows:7,representedRows:5,verifiedPendingConsultationRows:2,reviewAccessibleRows:7,remainingSelectedRows:0,runtimeEligible:false});
 expect(after.readiness).toEqual(before.readiness);
 expect(after.bindings.pendingConsultation).toBe(evidence.fingerprint);
 expect(publicInitialCatalogSummary(after).inventory.consultation).toEqual(after.inventory.consultation);
 expect(publicPendingConsultationSummary(evidence)).not.toHaveProperty('byKind');
 const {fingerprint,...body}=evidence,forged={...body,indexedRows:1};
 expect(()=>buildInitialCatalogContract(plan,m,undefined,undefined,{...forged,fingerprint:digest(forged)})).toThrow('functionalInitialCatalogConsultationEvidenceMismatch');
 const wrongCoverage={...body,coverageSha256:'0'.repeat(64)};
 expect(()=>buildInitialCatalogContract(plan,m,undefined,undefined,{...wrongCoverage,fingerprint:digest(wrongCoverage)})).toThrow('functionalInitialCatalogConsultationEvidenceMismatch');
});

test('classifies exact auxiliary item entry, vehicle upgrade and language script collections',()=>{
 const {plan,inputs}=fixture();
 const specs=[['data/items-base.json','itemEntry','mechanicalReferencePending'],['data/items-base.json','itemTypeAdditionalEntries','mechanicalReferencePending'],['data/vehicles.json','vehicleUpgrade','mechanicalReferencePending'],['data/languages.json','languageScript','consultation'],['data/unknown.json','vehicleUpgrade','auxiliaryPending']];
 const added=specs.map(([path,kind])=>{const value={name:'Fixture',source:'FIX'};return {value,descriptor:{...plan.rows[0],path,kind,lane:'otherCollection',valueFingerprint:digest(value)}};});
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]},bound={...extended,fingerprint:digest(extended)};
 const records=buildReferencePacks(bound,[...inputs,...added]).flatMap((p:any)=>p.records);
 for(const [path,kind,usage] of specs)expect(records.find((r:any)=>r.provenance.path===path&&r.kind===kind)).toMatchObject({usage,mechanicallyExecutable:false});
});

test('classifies only the pinned creature template collections as mechanical reference work',()=>{
 const {plan,inputs}=fixture(),value={name:'Fixture template',source:'FIX',apply:{}};
 const specs=[['data/bestiary/template.json','monsterTemplate','mechanicalReferencePending'],['data/bestiary/template.json','legendaryGroupTemplate','mechanicalReferencePending'],['data/unknown.json','monsterTemplate','auxiliaryPending']];
 const added=specs.map(([path,kind])=>({descriptor:{...plan.rows[0],path,kind,lane:'otherCollection',valueFingerprint:digest(value)},value}));
 const {fingerprint,...body}=plan,extended={...body,rows:[...plan.rows,...added.map(r=>r.descriptor)]},bound={...extended,fingerprint:digest(extended)};
 const records=buildReferencePacks(bound,[...inputs,...added]).flatMap((p:any)=>p.records);
 for(const [path,kind,usage] of specs)expect(records.find((r:any)=>r.provenance.path===path&&r.kind===kind)).toMatchObject({usage,mechanicallyExecutable:false});
});

test('reproduction compares independent input-bound exports including exact manifest bytes',()=>{
 const {compareReviewDirectories}=require('../../scripts/5etools/functional-review-reproduction');
 const {plan,inputs}=fixture(),temp=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-reproduction-fixture-'));
 try{
  const a=path.join(temp,'a'),b=path.join(temp,'b'),root=path.resolve(__dirname,'../..');
  const convert=()=>assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,inputs));
  writePrivateReviewConversion(convert(),a,root);writePrivateReviewConversion(convert(),b,root);
  const report=compareReviewDirectories(a,b,plan);
  expect(report).toMatchObject({identicalBytes:true,complete:false,runtimeEligible:false,executable:false});
  expect(report.files).toBe(fs.readdirSync(a).length);
  expect(compareReviewDirectories(a,b,plan)).toEqual(report);
  expect(()=>compareReviewDirectories(a,a,plan)).toThrow('functionalReproductionSameDirectory');
  fs.appendFileSync(path.join(b,'manifest.json'),' ');
  expect(()=>compareReviewDirectories(a,b,plan)).toThrow('functionalReproductionByteMismatch');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('compares independently validated private builds without inferring a migration or deleting records',()=>{
 const {buildIncrementalReviewDelta,compareVerifiedReviewBuilds,publicSummary}=require('../../scripts/5etools/functional-incremental-review-delta');
 const {plan,inputs}=fixture(),temp=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-delta-fixture-'));
 try{
  const root=path.resolve(__dirname,'../..'),a=path.join(temp,'a'),b=path.join(temp,'b');
  const first=assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,inputs));
  writePrivateReviewConversion(first,a,root);
  const value={name:'Changed private table',rows:[[2,'Changed']]},changed=inputs.find(r=>r.descriptor.kind==='table')!;
  const descriptor={...changed.descriptor,valueFingerprint:digest(value)};
  const {fingerprint,...body}=plan,updated={...body,commits:{...body.commits,main:'f'.repeat(40)},rows:body.rows.map(r=>r===changed.descriptor?descriptor:r)};
  const next={...updated,fingerprint:digest(updated)},nextInputs=inputs.map(r=>r===changed?{descriptor,value}:r);
  const second=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,nextInputs));
  writePrivateReviewConversion(second,b,root);
  const same=compareVerifiedReviewBuilds(plan,a,plan,a);
  expect(same.summary).toMatchObject({changedCommits:[],requiresReview:false,inputs:{changed:0,unchanged:plan.rows.length},outputs:{changed:0}});
  const delta=compareVerifiedReviewBuilds(plan,a,next,b);
  expect(delta.summary).toMatchObject({changedCommits:['main'],requiresReview:true,inputs:{changed:1,added:0,removed:0}});
  expect(delta.inputs[0].reasons).toContain('valueFingerprint');
  expect(delta.summary.outputs.changed).toBeGreaterThan(0);
  expect(delta.summary.files.changed).toBeGreaterThan(0);
  expect(delta).toMatchObject({identityMigration:'notEstablished',dependencyImpact:'notEstablished',complete:false,runtimeEligible:false,executable:false});
  expect(buildIncrementalReviewDelta(plan,first.manifest,next,second.manifest)).toEqual(delta);
  expect(JSON.stringify(publicSummary(delta))).not.toContain('data/reference-fixture.json');
  expect(()=>buildIncrementalReviewDelta(plan,second.manifest,next,second.manifest)).toThrow('functionalIncrementalBindingMismatch');
  fs.appendFileSync(path.join(b,second.manifest.referenceFiles[0].file),' ');
  expect(()=>compareVerifiedReviewBuilds(plan,a,next,b)).toThrow('functionalReadbackHashMismatch');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('classifies only verified generated navigation and reviewed Brew adapter collections',()=>{
 const {plan,inputs}=fixture(),navPath='data/generated/gendata-nav-adventure-book-index.json',brewPath='spell/Sample - Giddy; The Uninspired Guide to Wizardry.json',blob='e'.repeat(40);
 const make=(kind:string,file:string,index:number,origin='main',source='FIX')=>{
  const value={name:'Synthetic metadata',source};
  const descriptor={...plan.rows[0],origin,path:file,kind,index,blob,rootArray:true,lane:'otherCollection',sourceId:JSON.stringify([origin,source]),attribution:'explicitRecord',valueFingerprint:digest(value),...(origin==='homebrew'?{homebrewReview:{path:file,blob,classification:'homebrew',activation:'review-required',distribution:'blocked'}}:{})};
  return {descriptor,value};
 };
 const added=[make('book',navPath,0),make('adventure',navPath,0),make('book','data/generated/unrelated.json',0),make('foundrySpell',brewPath,0,'homebrew','GiddySpellCopy'),make('foundrySpell',brewPath,1,'homebrew','OTHER'),make('foundrySpell','spell/unrelated.json',0,'homebrew','GiddySpellCopy')];
 const {fingerprint,...body}=plan,nextBody={...body,rows:[...body.rows,...added.map(a=>a.descriptor)]},next={...nextBody,fingerprint:digest(nextBody)};
 const packs=buildReferencePacks(next,[...inputs,...added]),records=packs.flatMap((p:any)=>p.records);
 const record=(a:typeof added[number])=>records.find((r:any)=>r.sourceId===a.descriptor.sourceId&&r.provenance.path===a.descriptor.path&&r.kind===a.descriptor.kind&&r.provenance.index===a.descriptor.index);
 for(const a of added.slice(0,2))expect(record(a)).toMatchObject({usage:'auxiliaryPending',mechanicallyExecutable:false,provenance:{auxiliaryCategory:'publicationNavigationIndex',auxiliaryRole:'sourceAndDependencyEvidence'}});
 expect(record(added[3])).toMatchObject({usage:'auxiliaryPending',provenance:{auxiliaryCategory:'externalVttSupport',auxiliaryRole:'externalToolEvidence'}});
 for(const a of [added[2],added[4],added[5]])expect(record(a)).toMatchObject({usage:'auxiliaryPending',provenance:{auxiliaryCategory:'unclassifiedCollection'}});
 expect(()=>validateReferencePacks(next,packs)).not.toThrow();
 const manifest=assembleReviewConversion(next,[],stageImportV3,packs).manifest;
 const residual=require('../../scripts/5etools/functional-residual-inventory').buildResidualInventory(manifest);
 expect(residual.summary).toMatchObject({rows:4,preserved:4});
 expect(residual.collections.every((g:any)=>g.path!==navPath)).toBe(true);
});

test('scope review queue reconciles the full denominator without approving sources or dropping unattributed inputs',()=>{
 const {buildScopeReviewQueue}=require('../../scripts/5etools/functional-scope-review-queue');
 const {plan,inputs}=fixture(),result=assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,inputs));
 const q=buildScopeReviewQueue(plan,result.manifest);
 expect(q.summary).toMatchObject({observed:9,selected:7,excluded:1,pending:5,byAction:{supportAttribution:1,canonicalConversion:1,homebrewReview:1,auxiliaryDisposition:1,mechanicalReferenceImplementation:1}});
 expect(q.sources.find((s:any)=>s.attribution==='unattributed')).toMatchObject({observed:1,byAction:{supportAttribution:1}});
 expect(q).toMatchObject({scopeAgreement:'notEstablished',runtimeEligible:false,executable:false,complete:false});
 expect(JSON.stringify(q.summary)).not.toContain('EXCLUDED');
 expect(buildScopeReviewQueue(plan,result.manifest)).toEqual(q);
 const {fingerprint,...body}=result.manifest,altered={...body,counts:{...body.counts,sourcePending:99}};
 expect(()=>buildScopeReviewQueue(plan,{...altered,fingerprint:digest(altered)})).toThrow('functionalScopeQueueStatusMismatch');
});

test('attribution worksheet preserves unknown support independently of named neighboring sources',()=>{
 const {buildAttributionWorksheet}=require('../../scripts/5etools/functional-attribution-worksheet');
 const {plan,inputs}=fixture(),result=assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,inputs));
 const q=buildAttributionWorksheet(plan,result.manifest);
 expect(q.summary).toMatchObject({rows:1,sharedSupport:1,unattributedPending:0,byOrigin:{main:1,homebrew:0},byContext:{oneNamedNeighbor:1}});
 expect(q.candidates[0]).toMatchObject({action:'supportAttribution',context:'oneNamedNeighbor',decision:'unresolved',neighboringSources:[{sourceId:JSON.stringify(['main','FIX'])}]});
 expect(q).toMatchObject({ownership:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 expect(JSON.stringify(q.summary)).not.toContain('data/reference-fixture.json');
 expect(buildAttributionWorksheet(plan,result.manifest)).toEqual(q);
 const {fingerprint,...body}=result.manifest,altered={...body,counts:{...body.counts,sharedSupportPending:0}};
 expect(()=>buildAttributionWorksheet(plan,{...altered,fingerprint:digest(altered)})).toThrow('functionalAttributionDenominatorMismatch');
});

test('preserves exact source-neutral Main support without changing selection or accepting unrelated collections',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {plan,inputs}=fixture(),value={_cr:'1',pb:2,ac:13},file='data/msbcr.json',blob='e'.repeat(40);
 const descriptor={...plan.rows[0],origin:'main',path:file,blob,kind:'cr',index:0,rootArray:true,lane:'otherCollection',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sourcePending',valueFingerprint:digest(value)};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,descriptor]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs));
 const snapshots={main:{commit:next.commits.main,files:new Map([[file,blob]]),readJson:()=>({cr:[value]})}};
 const report=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(report.summary).toMatchObject({observedPending:2,preserved:1,remainingUnclassifiedForNeutralSupport:1,byCategory:{challengeRatingSupport:1}});
 expect(report.records[0]).toMatchObject({sourceId:JSON.stringify(['main',null]),content:value,mechanicallyExecutable:false});
 expect(report).toMatchObject({ownership:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 expect(result.manifest.counts.sourcePending).toBe(1);
 expect(classifyNeutralSupport({...descriptor,path:'data/unrelated.json'})).toBeNull();
 expect(classifyNeutralSupport({...descriptor,origin:'homebrew',sourceId:JSON.stringify(['homebrew',null])})).toBeNull();
 expect(classifyNeutralSupport({...descriptor,sourceId:JSON.stringify(['main','PHB'])})).toBeNull();
 expect(classifyNeutralSupport({...descriptor,path:'data/spells/sources.json',kind:'XPHB',rootArray:false,index:null,lane:'supportValue',disposition:'sharedSupportPending'})).toBe('spellSourceIndexSupport');
 expect(buildNeutralSupportEvidence(next,result.manifest,snapshots)).toEqual(report);
 expect(JSON.stringify(report.summary)).not.toContain(file);
 value.pb=3;
 expect(()=>buildNeutralSupportEvidence(next,result.manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});

test('retains every unattributed observation privately without inventing ownership or selecting excluded rows',()=>{
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {buildAttributionWorksheet}=require('../../scripts/5etools/functional-attribution-worksheet');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),file='data/msbcr.json',support={_cr:'1',pb:2},unknown=['PRIVATE-FIXTURE-CONTENT'],shared={name:'Shared fixture'};
 const base={...plan.rows[0],origin:'main',index:0,rootArray:true,lane:'otherCollection',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sourcePending'};
 const added=[{...base,path:file,blob,kind:'cr',valueFingerprint:digest(support)},{...base,path:'data/unknown.json',blob,kind:'unknownCollection',valueFingerprint:digest(unknown)}];
 const existingShared={...plan.rows[8],valueFingerprint:digest(shared)};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows.slice(0,8),existingShared,...added]},next={...extended,fingerprint:digest(extended)};
 const m=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const snapshots={main:{commit:next.commits.main,files:new Map([[file,blob],['data/unknown.json',blob],[existingShared.path,existingShared.blob]]),readJson:(p:string)=>p===file?{cr:[support]}:p==='data/unknown.json'?{unknownCollection:[unknown]}:{_meta:shared}}};
 const w=buildAttributionWorksheet(next,m),report=buildUnattributedEvidence(next,m,snapshots,w);
 const {buildAttributionEvidenceAndResidual}=require('../../scripts/5etools/functional-unattributed-evidence');
 const projected=buildAttributionEvidenceAndResidual(next,m,snapshots,w),residual=projected.residualReview;
 expect(projected.evidence).toEqual(report);
 expect(residual).toMatchObject({schemaVersion:'dnd-upstream-functional-residual-review.v1',bindings:{inputPlan:next.fingerprint,manifest:m.fingerprint,worksheet:w.fingerprint,unattributedEvidence:report.fingerprint},summary:{observedPending:3,classified:1,residual:2,decisionsRecorded:0},scope:'privateResidualReviewOnly',approval:false,complete:false,runtimeEligible:false,executable:false});
 expect(residual.records).toHaveLength(2);
 expect(residual.records.find((r:any)=>r.kind==='unknownCollection')).toMatchObject({value:unknown,decision:null,ownership:'notEstablished',allowedActions:['keepPending','inspectStructure','seekAttributionEvidence'],approval:false,runtimeEligible:false,executable:false});
 expect(residual.records.some((r:any)=>r.kind==='cr')).toBe(false);
 expect(JSON.stringify(residual.summary)).not.toContain('PRIVATE-FIXTURE-CONTENT');
 expect(JSON.stringify(residual.summary)).not.toContain('data/unknown.json');
 const {fingerprint:residualFingerprint,...residualBody}=residual;
 expect(digest(residualBody)).toBe(residualFingerprint);
 expect(buildAttributionEvidenceAndResidual(next,m,snapshots,w)).toEqual(projected);
 const {prepareResidualDecisions,applyResidualDecisions,createResidualDispositionSession}=require('../../scripts/5etools/functional-residual-disposition');
 const template=prepareResidualDecisions(residual);
 expect(template.decisions).toHaveLength(2);
 expect(template.decisions.every((d:any)=>d.action===null)).toBe(true);
 const apply=(doc:any,review=residual)=>applyResidualDecisions(next,m,snapshots,review,doc);
 expect(apply(template).summary).toMatchObject({residual:2,decisionsRecorded:0,blockedRows:2,byAction:{undecided:2}});
 const first=template.decisions[0],chosen={...first,action:'inspectStructure',reviewer:'fixture',reason:'inspect raw structure'};
 const choice={...template,decisions:[chosen]};
 const disposition=apply(choice);
 expect(disposition).toMatchObject({approval:false,ownership:'notEstablished',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false,summary:{residual:2,decisionsRecorded:1,blockedRows:2,byAction:{undecided:1,inspectStructure:1}}});
 expect(disposition.records.every((r:any)=>r.status==='blockedPendingEvidence'&&r.classification==='unclassifiedAttributionEvidence')).toBe(true);
 expect(JSON.stringify(disposition.summary)).not.toContain('PRIVATE-FIXTURE-CONTENT');
 expect(apply(choice)).toEqual(disposition);
 const privateResidual=createResidualDispositionSession(next,m,snapshots);
 expect(privateResidual.prepareDecisions()).toEqual(template);
 const exposedTemplate=privateResidual.prepareDecisions();
 exposedTemplate.reviewFingerprint='tampered';
 exposedTemplate.decisions[0].recordFingerprint='tampered';
 exposedTemplate.decisions[0].action='approve';
 expect(privateResidual.prepareDecisions()).toEqual(template);
 expect(privateResidual.apply(template)).toEqual(apply(template));
 expect(privateResidual.apply(choice)).toEqual(disposition);
 // Public raw evidence and returned headers/records must not poison the
 // verified private membership index or future reports.
 privateResidual.prepared.residualReview.records[0].inputFingerprint='tampered';
 privateResidual.prepared.residualReview.commits={...privateResidual.prepared.residualReview.commits,main:'tampered'};
 expect(privateResidual.prepareDecisions()).toEqual(template);
 const detached=privateResidual.apply(choice);
 detached.commits.main='tampered';
 detached.bindings.inputPlan='tampered';
 detached.records[0].recordFingerprint='tampered';
 detached.summary.byAction.inspectStructure=99;
 expect(privateResidual.apply(choice)).toEqual(disposition);
 for(const [invalid,code] of [
  [{...choice,decisions:[{...chosen,action:'approve'}]},'functionalResidualActionNotAuthorized'],
  [{...choice,decisions:[{...chosen,reason:''}]},'functionalResidualActionNotAuthorized'],
  [{...choice,decisions:[{...chosen,recordFingerprint:'stale'}]},'functionalResidualDecisionBindingMismatch'],
  [{...choice,decisions:[chosen,chosen]},'functionalResidualDecisionBindingMismatch'],
  [{...choice,reviewFingerprint:'stale'},'functionalResidualDecisionsInvalid']
 ] as const){
  expect(()=>privateResidual.apply(invalid)).toThrow(code);
 }
 expect(privateResidual.apply(template)).toEqual(apply(template));
 expect(()=>apply({...choice,decisions:[{...chosen,action:'approve'}]})).toThrow('functionalResidualActionNotAuthorized');
 expect(()=>apply({...choice,decisions:[{...chosen,reason:''}]})).toThrow('functionalResidualActionNotAuthorized');
 expect(()=>apply({...choice,decisions:[{...chosen,recordFingerprint:'stale'}]})).toThrow('functionalResidualDecisionBindingMismatch');
 expect(()=>apply({...choice,decisions:[chosen,chosen]})).toThrow('functionalResidualDecisionBindingMismatch');
 expect(()=>apply({...choice,reviewFingerprint:'stale'})).toThrow('functionalResidualDecisionsInvalid');
 const changedReview={...residualBody,records:residual.records.map((r:any)=>({...r,context:'changed'}))};
 expect(()=>apply(choice,{...changedReview,fingerprint:digest(changedReview)})).toThrow('functionalResidualDecisionReviewStale');
 expect(apply({...choice,decisions:template.decisions.map((d:any)=>({...d,action:'keepPending',reviewer:'fixture',reason:'not enough evidence'}))}).summary).toMatchObject({decisionsRecorded:2,blockedRows:2,byAction:{keepPending:2}});
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const session=createAttributionDispositionSession(next,m,snapshots);
 const empty=session.apply();
 expect(empty).toMatchObject({summary:{observedPending:3,classified:1,unclassified:2,neutralDecisionsRecorded:0,residualDecisionsRecorded:0,neutralUndecidedOrPending:1,technicalEvidenceRetained:0,requiredSpecialistWork:0,residualBlocked:2,pendingAttributionWork:3},gate:{status:'blocked',reviewActionsRecorded:false},approval:false,complete:false,runtimeEligible:false,executable:false});
 const nt=session.templates.neutral,rt=session.templates.residual;
 expect(rt).toEqual(template);
 expect(session.residual.prepareDecisions()).toEqual(template);
 const nd={...nt,decisions:nt.decisions.map((d:any)=>({...d,disposition:'requireMechanicalSupport',reviewer:'fixture',reason:'specialist work'}))};
 const rd={...rt,decisions:rt.decisions.map((d:any)=>({...d,action:'keepPending',reviewer:'fixture',reason:'insufficient evidence'}))};
 const combined=session.apply(nd,rd);
 expect(combined).toMatchObject({summary:{neutralDecisionsRecorded:1,residualDecisionsRecorded:2,neutralUndecidedOrPending:0,requiredSpecialistWork:1,residualBlocked:2,pendingAttributionWork:3},gate:{status:'blocked',reviewActionsRecorded:true,blockers:[{code:'neutralSpecialistWorkPending',rows:1},{code:'unclassifiedAttributionEvidence',rows:2}]}});
 expect(JSON.stringify(combined)).not.toContain('PRIVATE-FIXTURE-CONTENT');
 expect(session.apply(nd,rd)).toEqual(combined);
 const bundle=session.prepareReviewBundle();
 expect(bundle).toMatchObject({approval:false,complete:false,runtimeEligible:false,neutral:{proposal:{summary:{rows:1,unclassified:2}},reviewGuide:{summary:{decisionsRecorded:0}}},residual:{review:{summary:{residual:2}}}});
 expect(bundle.neutral.decisionsTemplate.decisions.every((d:any)=>d.disposition===null)).toBe(true);
 expect(bundle.residual.decisionsTemplate.decisions.every((d:any)=>d.action===null)).toBe(true);
 const initialQueue=session.prepareWorkQueue(),work=session.prepareWorkQueue(nd,rd);
 expect(initialQueue.queue.summary).toMatchObject({rows:3,pending:3,retainedTechnical:0,byRoute:{editorialDisposition:1,residualEvidence:2}});
 expect(work.report).toEqual(combined);
 expect(work.queue).toMatchObject({bindings:{attributionDisposition:combined.fingerprint},summary:{rows:3,pending:3,byRoute:{mechanicalSupport:1,residualEvidence:2}},approval:false,runtimeEligible:false,complete:false});
 expect(work.queue.items.every((i:any)=>i.blocked&&i.approval===false&&i.executable===false)).toBe(true);
 // Compare each reused binding against an independent raw-record digest.
 for(const record of residual.records){
  const workItem=work.queue.items.find((i:any)=>i.rows.some((r:any)=>r.coordinate===record.coordinate));
  expect(workItem).toMatchObject({binding:digest(record),rows:[{coordinate:record.coordinate,inputFingerprint:record.inputFingerprint}]});
 }
 expect(new Set(work.queue.items.flatMap((i:any)=>i.rows.map((r:any)=>r.coordinate))).size).toBe(3);
 expect(JSON.stringify(work.queue.summary)).not.toContain('PRIVATE-FIXTURE-CONTENT');
 expect(session.prepareWorkQueue(nd,rd)).toEqual(work);
 const batch=bundle.neutral.decisionsTemplate;
 const bd={...batch,decisions:batch.decisions.map((d:any)=>({...d,disposition:'requireMechanicalSupport',reviewer:'fixture',reason:'specialist work'}))};
 expect(session.prepareWorkQueue(bd,rd)).toEqual(work);
 const specialistEmpty=session.prepareSpecialistInputs(),specialist=session.prepareSpecialistInputs(nd,rd);
 expect(specialistEmpty.specialistInputs.summary).toMatchObject({groups:0,rows:0,checksEstablished:0});
 expect(specialist.specialistInputs).toMatchObject({bindings:{workQueue:work.queue.fingerprint},summary:{groups:1,rows:1,byRoute:{mechanicalSupport:1},checksEstablished:0},approval:false,complete:false,runtimeEligible:false,executable:false});
 expect(specialist.specialistInputs.items[0]).toMatchObject({route:'mechanicalSupport',owner:'19C/19D',target:'mechanicalConsumerContract',records:[{value:support,inputFingerprint:digest(support)}],approval:false});
 expect(specialist.specialistInputs.items[0].checks.every((c:any)=>c.status==='pending')).toBe(true);
 expect(JSON.stringify(specialist.specialistInputs.summary)).not.toContain(file);
 expect(session.prepareSpecialistInputs(bd,rd)).toEqual(specialist);
 specialist.specialistInputs.items[0].records[0].value.pb=99;
 expect(session.prepareSpecialistInputs(nd,rd).specialistInputs.items[0].records[0].value).toEqual(support);
 const consultation={...nd,decisions:nd.decisions.map((d:any)=>({...d,disposition:'requireConsultation'}))};
 expect(session.prepareSpecialistInputs(consultation,rd).specialistInputs.items[0]).toMatchObject({route:'consultation',target:'privateConsultationProjection',owner:'19A/19B'});
 expect(session.prepareSpecialistInputs({...nd,decisions:nd.decisions.map((d:any)=>({...d,disposition:'keepPending'}))},rd).specialistInputs.summary.rows).toBe(0);
 expect(()=>session.apply({...nd,worksheetFingerprint:'stale'},rd)).toThrow('functionalNeutralDispositionDecisionsInvalid');
 expect(()=>session.apply(nd,{...rd,reviewFingerprint:'stale'})).toThrow('functionalResidualDecisionsInvalid');
 session.templates.neutral.decisions.length=0;
 session.templates.residual.decisions[0].recordFingerprint='tampered';
 session.residual.prepareDecisions().decisions.length=0;
 session.residual.prepared.residualReview.records.length=0;
 expect(session.residual.prepareDecisions()).toEqual(template);
 expect(session.prepareReviewBundle()).toEqual(bundle);
 expect(session.prepareWorkQueue(nd,rd)).toEqual(work);
 expect(session.apply(nd,rd)).toEqual(combined);
 expect(session.apply()).toEqual(empty);
 expect(report.summary).toMatchObject({rows:3,byStatus:{sourcePending:2,sharedSupportPending:1},byClassification:{classifiedNeutralSupport:1,unclassifiedAttributionEvidence:2},selected:false,approval:false,runtimeEligible:false});
 expect(report.records.find((r:any)=>r.kind==='unknownCollection')).toMatchObject({value:unknown,sourceId:JSON.stringify(['main',null]),ownership:'notEstablished',selected:false,executable:false});
 expect(report.records.find((r:any)=>r.kind==='cr')).toMatchObject({category:'challengeRatingSupport'});
 expect(JSON.stringify(report.summary)).not.toContain('PRIVATE-FIXTURE-CONTENT');
 expect(buildUnattributedEvidence(next,m,snapshots)).toEqual(report);
 const {buildInitialCatalogContract,publicInitialCatalogSummary}=require('../../scripts/5etools/functional-initial-catalog-contract');
 const before=buildInitialCatalogContract(next,m),after=buildInitialCatalogContract(next,m,undefined,undefined,undefined,report);
 expect(after.inventory.observedEvidence).toMatchObject({observedRows:11,selectedRows:7,selectedReviewAccessibleRows:5,excludedRows:1,unattributedPendingRows:3,verifiedUnattributedEvidenceRows:3,privatelyAccountedRows:8,remainingObservedRows:3,runtimeEligible:false});
 expect(after.inventory.consultation).toEqual(before.inventory.consultation);
 expect(after.readiness).toEqual(before.readiness);
 expect(JSON.stringify(publicInitialCatalogSummary(after))).not.toContain('PRIVATE-FIXTURE-CONTENT');
 const {fingerprint:rf,...rb}=report;
 const forged={...rb,records:rb.records.map((r:any)=>r.kind==='unknownCollection'?{...r,selected:true}:r)};
 expect(()=>buildInitialCatalogContract(next,m,undefined,undefined,undefined,{...forged,fingerprint:digest(forged)})).toThrow('functionalInitialCatalogUnattributedEvidenceMismatch');
 const missing={...rb,records:rb.records.slice(1)};
 expect(()=>buildInitialCatalogContract(next,m,undefined,undefined,undefined,{...missing,fingerprint:digest(missing)})).toThrow('functionalInitialCatalogUnattributedEvidenceMismatch');
 expect(m.counts).toMatchObject({sourcePending:2,sharedSupportPending:1,excluded:1});
 expect(()=>buildUnattributedEvidence(next,m,snapshots,{...w,fingerprint:'stale'})).toThrow('functionalUnattributedWorksheetMismatch');
 unknown[0]='Tampered';
 expect(()=>buildUnattributedEvidence(next,m,snapshots,w)).toThrow('functionalPendingMaterializationInputMismatch');
 expect(()=>buildAttributionEvidenceAndResidual(next,m,snapshots,w)).toThrow('functionalPendingMaterializationInputMismatch');
});

test('requires explicit bound disposition for neutral support and never retires mechanical support as technical evidence',()=>{
 const {prepareNeutralDisposition,applyNeutralDisposition,createNeutralDispositionSession}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),cr={_cr:'1',pb:2},sample={converterId:'fixture',format:'text',edition:'2024',text:'fixture'},file='data/msbcr.json',sampleFile='data/converter.json',blob='e'.repeat(40),sampleBlob='f'.repeat(40);
 const base={...plan.rows[0],origin:'main',index:0,rootArray:true,lane:'otherCollection',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sourcePending'};
 const rows=[{...base,path:file,blob,kind:'cr',valueFingerprint:digest(cr)},{...base,path:sampleFile,blob:sampleBlob,kind:'converterSample',valueFingerprint:digest(sample)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...rows]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs));
 const snapshots={main:{commit:next.commits.main,files:new Map([[file,blob],[sampleFile,sampleBlob]]),readJson:(p:string)=>p===file?{cr:[cr]}:{converterSample:[sample]}}};
 const {worksheet,decisionsTemplate}=prepareNeutralDisposition(next,result.manifest,snapshots);
 const apply=(doc:any)=>applyNeutralDisposition(next,result.manifest,snapshots,worksheet,doc);
 expect(apply(decisionsTemplate).summary).toMatchObject({observedPending:3,preserved:2,unclassified:1,undecidedRows:2,technicalEvidenceRows:0,requiredWorkRows:0});
 const mechanical=worksheet.candidates.find((g:any)=>g.role==='mechanicalSupport'),technical=worksheet.candidates.find((g:any)=>g.role==='technicalEvidence');
 const choose=(group:any,disposition:string)=>({...decisionsTemplate,decisions:[{groupId:group.groupId,rowFingerprint:group.rowFingerprint,disposition,reviewer:'fixture',reason:'explicit test only'}]});
 expect(()=>apply(choose(mechanical,'retainTechnicalEvidence'))).toThrow('functionalNeutralDispositionNotAuthorized');
 const report=apply(choose(technical,'retainTechnicalEvidence'));
 expect(report.summary).toMatchObject({undecidedRows:1,technicalEvidenceRows:1,requiredWorkRows:0});
 expect(report).toMatchObject({ownership:'notEstablished',semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
 expect(apply(choose(mechanical,'requireMechanicalSupport')).summary.requiredWorkRows).toBe(1);
 expect(()=>apply({...decisionsTemplate,worksheetFingerprint:'stale'})).toThrow('functionalNeutralDispositionDecisionsInvalid');
 expect(result.manifest.counts.sourcePending).toBe(2);
 expect(apply(choose(technical,'retainTechnicalEvidence'))).toEqual(report);
 const session=createNeutralDispositionSession(next,result.manifest,snapshots);
 expect(session.prepared).toEqual({worksheet,decisionsTemplate});
 expect(session.apply(decisionsTemplate)).toEqual(apply(decisionsTemplate));
 expect(session.apply(choose(technical,'retainTechnicalEvidence'))).toEqual(report);
 expect(()=>session.apply(choose(mechanical,'retainTechnicalEvidence'))).toThrow('functionalNeutralDispositionNotAuthorized');
 session.prepared.worksheet.candidates[0].allowedDispositions.push('exclude');
 expect(()=>session.apply(choose(technical,'exclude'))).toThrow('functionalNeutralDispositionNotAuthorized');
 const batches=session.prepareBatches(),proposal=batches.proposal,template=batches.decisionsTemplate;
 expect(proposal.summary).toMatchObject({batches:2,groups:2,rows:2,unclassified:1});
 const {prepareNeutralReviewGuide,prepareNeutralBatches,composeNeutralBatchDecisions}=require('../../scripts/5etools/functional-neutral-support-disposition');
 expect(batches).toEqual(prepareNeutralBatches(worksheet));
 const exported=session.prepareBatches();
 exported.proposal.batches[0].members[0].rowFingerprint='tampered';
 exported.decisionsTemplate.decisions[0].batchFingerprint='tampered';
 expect(()=>session.applyBatches(exported.proposal,template)).toThrow('functionalNeutralBatchProposalStale');
 expect(session.prepareBatches()).toEqual(batches);
 const guide=prepareNeutralReviewGuide(worksheet,proposal);
 expect(guide).toMatchObject({advisoryOnly:true,approval:false,runtimeEligible:false,summary:{rows:2,unclassified:1,decisionsRecorded:0,byRole:{technicalEvidence:{batches:1,groups:1,rows:1},mechanicalSupport:{batches:1,groups:1,rows:1}}}});
 expect(guide.recommendations.map((x:any)=>x.suggestedDisposition).sort()).toEqual(['requireMechanicalSupport','retainTechnicalEvidence']);
 expect(template.decisions.every((d:any)=>d.disposition===null)).toBe(true);
 expect(()=>session.applyBatches(proposal,guide)).toThrow('functionalNeutralBatchDecisionsInvalid');
 expect(()=>prepareNeutralReviewGuide(worksheet,{...proposal,fingerprint:'stale'})).toThrow('functionalNeutralBatchProposalStale');
 expect(session.applyBatches(proposal,template)).toEqual(apply(decisionsTemplate));
 const tech=proposal.batches.find((b:any)=>b.role==='technicalEvidence'),mech=proposal.batches.find((b:any)=>b.role==='mechanicalSupport');
 const selected={...template,decisions:template.decisions.map((d:any)=>d.batchId===tech.batchId?{...d,disposition:'retainTechnicalEvidence',reviewer:'fixture',reason:'explicit test only'}:d)};
 expect(session.applyBatches(proposal,selected)).toEqual(report);
 expect(session.applyBatches(proposal,selected)).toEqual(apply(composeNeutralBatchDecisions(worksheet,proposal,selected)));
 const mixed={...selected,individualDecisions:choose(mechanical,'requireMechanicalSupport').decisions};
 expect(session.applyBatches(proposal,mixed)).toEqual(apply(composeNeutralBatchDecisions(worksheet,proposal,mixed)));
 const invalidIndividual={...template,individualDecisions:choose(mechanical,'retainTechnicalEvidence').decisions};
 expect(()=>session.applyBatches(proposal,invalidIndividual)).toThrow('functionalNeutralDispositionNotAuthorized');
 expect(()=>composeNeutralBatchDecisions(worksheet,proposal,invalidIndividual)).toThrow('functionalNeutralDispositionNotAuthorized');
 const changedBatch=session.applyBatches(proposal,selected);changedBatch.summary.technicalEvidenceRows=99;
 expect(session.applyBatches(proposal,selected)).toEqual(report);
 expect(session.applyBatches(proposal,{...selected,individualDecisions:choose(mechanical,'requireMechanicalSupport').decisions}).summary).toMatchObject({technicalEvidenceRows:1,requiredWorkRows:1,undecidedRows:0});
 expect(()=>session.applyBatches(proposal,{...selected,individualDecisions:choose(technical,'retainTechnicalEvidence').decisions})).toThrow('functionalNeutralBatchDecisionBindingMismatch');
 expect(()=>session.applyBatches(proposal,{...template,decisions:[{batchId:mech.batchId,batchFingerprint:mech.fingerprint,disposition:'retainTechnicalEvidence',reviewer:'fixture',reason:'invalid'}]})).toThrow('functionalNeutralDispositionNotAuthorized');
 expect(()=>session.applyBatches({...proposal,fingerprint:'stale'},template)).toThrow('functionalNeutralBatchProposalStale');
 expect(()=>session.applyBatches(proposal,{...selected,decisions:[...selected.decisions,selected.decisions[0]]})).toThrow('functionalNeutralBatchDecisionBindingMismatch');
 const changed=session.apply(choose(technical,'retainTechnicalEvidence'));
 changed.summary.technicalEvidenceRows=99;
 changed.summary.byDisposition.retainTechnicalEvidence=99;
 changed.commits.main='tampered';
 changed.groups.find((g:any)=>g.decision).decision.reason='tampered';
 session.prepared.worksheet.commits.main='tampered';
 session.prepared.worksheet.candidates[0].rows[0].inputFingerprint='tampered';
 session.prepared.decisionsTemplate.decisions[0].rowFingerprint='tampered';
 expect(session.apply(choose(technical,'retainTechnicalEvidence'))).toEqual(report);
 const batchDetached=session.applyBatches(proposal,selected);
 batchDetached.commits.main='tampered';
 batchDetached.groups.find((g:any)=>g.decision).decision.reason='tampered';
 batchDetached.summary.byDisposition.retainTechnicalEvidence=99;
 expect(session.applyBatches(proposal,selected)).toEqual(report);
 // The private worksheet also owns its commit header rather than borrowing
 // the mutable plan object. Changing that object cannot invalidate its seal.
 const originalMain=next.commits.main,expectedDetached=JSON.parse(JSON.stringify(report));
 try{
  next.commits.main='tampered';
  expect(session.apply(choose(technical,'retainTechnicalEvidence'))).toEqual(expectedDetached);
  expect(session.applyBatches(proposal,selected)).toEqual(expectedDetached);
 }finally{next.commits.main=originalMain;}
 expect(session.prepareBatches()).toEqual(batches);
});

test('retains recovered unindexed mechanics as non-executable pending reference evidence',()=>{
 const {referenceUsage}=require('../../scripts/5etools/functional-reference-pack');
 const base={origin:'homebrew',sourceId:JSON.stringify(['homebrew','FIX']),path:'spell/fixture.json',blob:'d'.repeat(40),rootArray:true,index:0,lane:'unscannedEntity',attribution:'explicitRecord',disposition:'included',homebrewReview:{path:'spell/fixture.json',blob:'d'.repeat(40),activation:'review-required',distribution:'blocked',classification:'homebrew',identityBasis:'unindexedPhysicalDeclaration'}};
 expect(referenceUsage({...base,kind:'spell'})).toBeNull();
 expect(referenceUsage({...base,kind:'action'})).toBe('mechanicalReferencePending');
 expect(referenceUsage({...base,kind:'table'})).toBe('consultation');
 expect(referenceUsage({...base,kind:'itemProperty'})).toBe('definitionSupport');
 expect(referenceUsage({...base,kind:'spell',homebrewReview:undefined})).toBeNull();
 expect(referenceUsage({...base,kind:'spell',attribution:'uniqueIndexedFile'})).toBeNull();
});

test('incremental v3 reconstructs unchanged reference records with new plan bindings and carries changed content only',()=>{
 const {createIncrementalPackage,applyIncrementalPackage}=require('../../scripts/5etools/functional-incremental-package');
 const {compareReviewDirectories}=require('../../scripts/5etools/functional-review-reproduction');
 const a=fixture(),before=assembleReviewConversion(a.plan,[],stageImportV3,buildReferencePacks(a.plan,a.inputs));
 const changed=a.inputs.map(input=>input.descriptor.kind==='disease'?{descriptor:{...input.descriptor,valueFingerprint:digest({name:'Changed disease'})},value:{name:'Changed disease'}}:input);
 const descriptors=new Map(changed.map(input=>[JSON.stringify([input.descriptor.origin,input.descriptor.path,input.descriptor.kind,input.descriptor.index]),input.descriptor]));
 const {fingerprint,...oldBody}=a.plan,body={...oldBody,bindings:{...oldBody.bindings,scope:'new-scope'},rows:oldBody.rows.map(row=>descriptors.get(JSON.stringify([row.origin,row.path,row.kind,row.index]))??row)};
 const plan={...body,fingerprint:digest(body)},after=assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,changed));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-reference-rebind-')),base=path.join(dir,'base'),target=path.join(dir,'target'),update=path.join(dir,'update'),out=path.join(dir,'out'),bad=path.join(dir,'bad'),root=process.cwd();
 try{
  writePrivateReviewConversion(before,base,root);writePrivateReviewConversion(after,target,root);
  const c=createIncrementalPackage(a.plan,base,plan,target,update,root);
  expect(c).toMatchObject({schemaVersion:'dnd-upstream-incremental-review-package.v3',summary:{reuse:0,rebind:3,payload:1,removed:0,targetFiles:4}});
  expect(fs.readdirSync(update)).toHaveLength(3);
  expect(applyIncrementalPackage(a.plan,base,plan,update,out,root)).toMatchObject({impactVerified:true,manifestFingerprint:after.manifest.fingerprint});
  expect(compareReviewDirectories(target,out,plan).identicalBytes).toBe(true);
  const altered=JSON.parse(JSON.stringify(c)),entry=altered.files.find((f:any)=>f.operation==='rebind');
  entry.operation='payload';altered.summary.rebind--;altered.summary.payload++;
  const {fingerprint:old,...forged}=altered;
  fs.writeFileSync(path.join(update,'update.json'),JSON.stringify({...forged,fingerprint:digest(forged)}));
  expect(()=>applyIncrementalPackage(a.plan,base,plan,update,bad,root)).toThrow('functionalIncrementalPackageBindingMismatch');
  expect(fs.existsSync(bad)).toBe(false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('preserves reviewed canonical conversion gaps as reference-only without clearing pending obligations',()=>{
 const {reviewFallbackCoordinates}=require('../../scripts/5etools/functional-homebrew-physical-route');
 const root='spell/fixture.json',blob='d'.repeat(40),sourceId=JSON.stringify(['homebrew','BREW']);
 const binding={sourceId:'fixture-brew',path:root,blob,rulesEra:'2014',classification:'homebrew',activation:'review-required',distribution:'blocked'};
 const values=[{name:'Unmapped School',source:'BREW',school:'CUSTOM'},{name:'Not Reviewed',source:'BREW'},{name:'Excluded',source:'BREW'},{name:'Ordinary Definition',source:'BREW',abbreviation:'X'}];
 const rows=values.map((value,index)=>({origin:'homebrew',path:root,blob,kind:index===3?'itemType':'spell',index,rootArray:true,lane:'resolverEntity',sourceId,attribution:'explicitRecord',disposition:index===2?'excluded':'included',valueFingerprint:digest(value),...(index!==1?{homebrewReview:binding}:{})}));
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits,bindings:{corpus:'fixture',scope:'fixture'},rows},plan={...body,fingerprint:digest(body)};
 const inputs=rows.filter(r=>r.disposition==='included').map(r=>({descriptor:r,value:values[r.index]}));
 const k=JSON.stringify(['homebrew',root,'spell',0]);
 const fallbackCoordinates=reviewFallbackCoordinates(plan,new Set(),{canonical:true});
 expect([...fallbackCoordinates]).toEqual([k]);
 expect(reviewFallbackCoordinates(plan,new Set([k]),{canonical:true}).size).toBe(0);
 const refs=buildReferencePacks(plan,inputs,{fallbackCoordinates});
 const result=assembleReviewConversion(plan,[],stageImportV3,refs,{preserveCanonicalFallback:true});
 expect(result.manifest).toMatchObject({canonicalFallback:'inputBound',counts:{homebrewPending:2,definitionSupportReview:1,mechanicalReferencePending:0,referenceRecords:2,exportedItems:0},complete:false,runtimeEligible:false});
 const l=result.manifest.ledger.find((r:any)=>r.coordinate===k);
 expect(l).toMatchObject({status:'homebrewPending',outputs:[],referenceOutput:{usage:'mechanicalReferencePending'},pendingWork:[{code:'homebrewPending',owner:'19A.3'}]});
 const index=createReferenceIndex(plan,refs,{fallbackCoordinates});
 const found=index.search({query:'Unmapped School'}).results[0];
 expect(index.get(found.id)).toMatchObject({mechanicallyExecutable:false,content:values[0],provenance:{canonicalConversionFallback:true}});
 expect(index.search({query:'Not Reviewed'}).total).toBe(0);
 expect(()=>assembleReviewConversion(plan,[],stageImportV3,refs)).toThrow('functionalReferenceRecordInvalid');
 expect(()=>assembleReviewConversion(plan,[],stageImportV3,buildReferencePacks(plan,inputs),{preserveCanonicalFallback:true})).toThrow('functionalReferenceCoverageMismatch');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-canonical-fallback-')),out=path.join(dir,'review');
 try{
  writePrivateReviewConversion(result,out,process.cwd());
  const {verifyReviewDirectory}=require('../../scripts/5etools/functional-review-readback');
  const options={expectedFingerprint:result.manifest.fingerprint};
  const baseline=verifyReviewDirectory(out,plan,options),phases:string[]=[];
  const observed=verifyReviewDirectory(out,plan,{...options,observePhase:(phase:string)=>phases.push(phase)});
  expect(observed.summary).toMatchObject({references:2,items:0,inputBound:true,runtimeEligible:false});
  expect(observed.summary).toEqual(baseline.summary);
  expect(observed.manifest).toEqual(baseline.manifest);
  expect(observed.report).toEqual(baseline.report);
  expect(observed.dependencies).toEqual(baseline.dependencies);
  expect(phases).toEqual(['manifestLedger','canonicalPacks','referencePacks','includeAndOptionalOwners','deckCardAndVariantIndex','pendingReport','rawAndTypedDependencies','collectionContext','publicationAccessContext','residualContractContext','originGrantContext','classChoiceContext','derivedCreatureContext','itemMechanicalContext','completed']);
  const invalidPhases:string[]=[];
  expect(()=>verifyReviewDirectory(out,plan,{expectedFingerprint:'stale',observePhase:(phase:string)=>invalidPhases.push(phase)})).toThrow('functionalReadbackManifestInvalid');
  expect(invalidPhases).toEqual(['manifestLedger']);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('isolated physical source never becomes a canonical or definition endpoint',()=>{
 const {isRecoveredPhysicalRoot,isRecoveredCanonicalRoot,isIsolatedPhysicalRoot,physicalFallbackCoordinates}=require('../../scripts/5etools/functional-homebrew-physical-route');
 const {referenceUsage}=require('../../scripts/5etools/functional-reference-pack');
 const root='spell/isolated-fixture.json',blob='d'.repeat(40),sourceId=JSON.stringify(['homebrew','FIX']);
 const binding={sourceId:'fixture-brew',path:root,blob,rulesEra:'unknown',classification:'homebrew',activation:'review-required',distribution:'blocked',identityBasis:'isolatedPhysicalDeclaration'};
 const values=[{name:'Private Spell',source:'FIX'},{name:'Private Definition',source:'FIX',abbreviation:'FIX'}];
 const rows=values.map((value,index)=>({origin:'homebrew',path:root,blob,kind:index?'itemType':'spell',index:0,rootArray:true,lane:'unscannedEntity',sourceId,attribution:'explicitRecord',disposition:'included',valueFingerprint:digest(value),homebrewReview:binding}));
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits,bindings:{corpus:'fixture',scope:'fixture'},rows},plan={...body,fingerprint:digest(body)};
 for(const r of rows){
  expect(isIsolatedPhysicalRoot(r)).toBe(true);
  expect(isRecoveredPhysicalRoot(r)).toBe(false);
  expect(isRecoveredCanonicalRoot(r)).toBe(false);
  expect(referenceUsage(r)).toBeNull();
 }
 const fallbackCoordinates=physicalFallbackCoordinates(plan,new Set());
 const refs=buildReferencePacks(plan,rows.map((descriptor,i)=>({descriptor,value:values[i]})),{fallbackCoordinates});
 expect(refs.flatMap((p:any)=>p.records).every((r:any)=>r.usage==='mechanicalReferencePending'&&r.mechanicallyExecutable===false&&r.provenance.isolatedIdentityReview===true)).toBe(true);
 const result=assembleReviewConversion(plan,[],stageImportV3,refs,{preservePhysicalFallback:true});
 expect(result.manifest.counts).toMatchObject({homebrewPending:2,definitionSupportReview:0,mechanicalReferencePending:0,referenceRecords:2,exportedItems:0});
 expect(result.manifest.ledger.every((r:any)=>r.status==='homebrewPending'&&!r.outputs.length&&r.referenceOutput.usage==='mechanicalReferencePending')).toBe(true);
});


test('classifies exact unowned Homebrew index and declaration support without assigning ownership',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {prepareNeutralDisposition}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),file='spell/shared.json',index='_generated/index-sources.json';
 const meta={sources:[{json:'A',full:'A'},{json:'B',full:'B'}],edition:'classic',dependencies:{spell:['PHB']}};
 const data:Record<string,any>={[index]:{A:file,B:'spell/missing.json'},[file]:{_meta:meta}};
 const base={origin:'homebrew',blob,index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['homebrew',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const added=[{...base,path:index,kind:'A',valueFingerprint:digest(file)},{...base,path:index,kind:'B',valueFingerprint:digest(data[index].B)},{...base,path:file,kind:'_meta',valueFingerprint:digest(meta)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...added]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs));
 const homebrew={commit:commits.homebrew,files:new Map([[index,blob],[file,blob]]),readJson:(p:string)=>data[p]};
 const snapshots={homebrew};
 expect(classifyNeutralSupport(added[0],file,homebrew)).toBe('homebrewSourceIndexSupport');
 expect(classifyNeutralSupport(added[1],data[index].B,homebrew)).toBeNull();
 const invalidPaths=['/spell/shared.json','spell/../shared.json','spell//shared.json','spell'+String.fromCharCode(92)+'shared.json'];
 for(const invalid of invalidPaths){
  const snapshot={...homebrew,files:new Map([...homebrew.files,[invalid,blob]])};
  expect(classifyNeutralSupport(added[0],invalid,snapshot)).toBeNull();
  expect(classifyNeutralSupport({...added[2],path:invalid},meta,snapshot)).toBeNull();
 }
 expect(classifyNeutralSupport({...added[2],path:'_generated/shared.json'},meta,homebrew)).toBeNull();
 expect(classifyNeutralSupport({...added[2],path:'shared.json'},meta,homebrew)).toBeNull();
 expect(classifyNeutralSupport(added[2],meta,homebrew)).toBe('homebrewSharedDeclarationSupport');
 expect(classifyNeutralSupport(added[2],{sources:[{json:''}]},homebrew)).toBeNull();
 expect(classifyNeutralSupport({...added[2],sourceId:JSON.stringify(['homebrew','A'])},meta,homebrew)).toBeNull();
 const neutral=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(neutral.summary).toMatchObject({preserved:2,byCategory:{homebrewSourceIndexSupport:1,homebrewSharedDeclarationSupport:1}});
 expect(neutral.records.every((r:any)=>r.sourceId===base.sourceId&&r.mechanicallyExecutable===false)).toBe(true);
 expect(result.manifest.counts.sharedSupportPending).toBe(4);
 const prepared=prepareNeutralDisposition(next,result.manifest,snapshots,neutral);
 expect(prepared.worksheet.candidates.every((g:any)=>g.role==='dependencySupport'&&g.allowedDispositions.includes('requireDependencySupport')&&!g.allowedDispositions.includes('retainTechnicalEvidence'))).toBe(true);
 data[index].A='spell/changed.json';
 expect(()=>buildNeutralSupportEvidence(next,result.manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});


test('qualifies generated Homebrew metadata, property and timestamp support without inferring ownership',()=>{
 const {classifyNeutralSupport}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const file='spell/fixture.json',snapshot={files:new Map([[file,'d'.repeat(40)]])};
 const base={origin:'homebrew',sourceId:JSON.stringify(['homebrew',null]),attribution:'unattributed',disposition:'sharedSupportPending',lane:'supportMetadata',rootArray:false,index:null};
 const meta={...base,path:'_generated/index-meta.json',kind:'fixture.json'};
 const props={...base,path:'_generated/index-props.json',kind:'spell'};
 const times={...base,path:'_generated/index-timestamps.json',kind:file};
 expect(classifyNeutralSupport(meta,{n:['Fixture'],a:['FIX'],e:0},snapshot)).toBe('homebrewMetadataIndexSupport');
 expect(classifyNeutralSupport(meta,{n:['Fixture'],a:['FIX'],e:1,s:'wip',p:1},snapshot)).toBe('homebrewMetadataIndexSupport');
 expect(classifyNeutralSupport(meta,{n:['Fixture'],a:['FIX'],e:2},snapshot)).toBeNull();
 expect(classifyNeutralSupport({...meta,kind:'spell/fixture.json'},{n:['Fixture'],a:['FIX'],e:0},snapshot)).toBeNull();
 expect(classifyNeutralSupport(props,{[file]:'spell'},snapshot)).toBe('homebrewPropertyIndexSupport');
 expect(classifyNeutralSupport(props,{[file]:'item'},snapshot)).toBeNull();
 expect(classifyNeutralSupport(props,{'spell/missing.json':'spell'},snapshot)).toBeNull();
 expect(classifyNeutralSupport(times,{a:0,m:100,p:50},snapshot)).toBe('homebrewTimestampIndexSupport');
 expect(classifyNeutralSupport(times,{a:0,m:-1},snapshot)).toBeNull();
 expect(classifyNeutralSupport(times,{a:0},snapshot)).toBeNull();
 expect(classifyNeutralSupport({...times,kind:'spell/missing.json'},{a:0,m:100},snapshot)).toBeNull();
 expect(classifyNeutralSupport({...times,sourceId:JSON.stringify(['homebrew','FIX'])},{a:0,m:100},snapshot)).toBeNull();
});


test('classifies observed source-neutral Main collections by exact path, lane and record shape',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {prepareNeutralDisposition}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40);
 const changes={ver:'1.0.0',date:'2020-01-01',txt:'Fixture release'},trinket='A fixture trinket',feature={name:'Fixture feature',example:'Example',effect:'Effect',hp:'10'},index={id:0,b:1,s:2,p:3,h:'Fixture'};
 const files:Record<string,any>={'data/changelog.json':[changes],'data/life.json':{lifeTrinket:[trinket]},'data/monsterfeatures.json':{monsterfeatures:[feature]},'data/generated/bookref-dmscreen-index.json':{data:[index]}};
 const base={origin:'main',blob,index:0,rootArray:true,lane:'otherCollection',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sourcePending'};
 const extra=[['data/changelog.json','$root',changes,'changelogTechnicalSupport'],['data/life.json','lifeTrinket',trinket,'lifeTrinketSupport'],['data/monsterfeatures.json','monsterfeatures',feature,'creatureFeatureParameterSupport'],['data/generated/bookref-dmscreen-index.json','data',index,'dmScreenIndexSupport']] as const;
 const rows=extra.map(([path,kind,value,category])=>{
  const row={...base,path,kind,valueFingerprint:digest(value)};
  expect(classifyNeutralSupport(row,value)).toBe(category);
  expect(classifyNeutralSupport({...row,path:'data/unrelated.json'},value)).toBeNull();
  expect(classifyNeutralSupport({...row,sourceId:JSON.stringify(['main','FIX'])},value)).toBeNull();
  expect(classifyNeutralSupport(row,null)).toBeNull();
  return row;
 });
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...rows]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs));
 const snapshots={main:{commit:commits.main,files:new Map(Object.keys(files).map(p=>[p,blob])),readJson:(p:string)=>p==='data/reference-fixture.json'?{_meta:{sources:['Fixture']}}:files[p]}};
 snapshots.main.files.set('data/reference-fixture.json','d'.repeat(40));
 const neutral=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(neutral.summary).toMatchObject({preserved:4,byCategory:{changelogTechnicalSupport:1,lifeTrinketSupport:1,creatureFeatureParameterSupport:1,dmScreenIndexSupport:1}});
 const raw=buildUnattributedEvidence(next,result.manifest,snapshots);
 expect(raw.summary.byClassification.classifiedNeutralSupport).toBe(4);
 expect(raw.records.find((r:any)=>r.kind==='lifeTrinket').value).toBe(trinket);
 const prepared=prepareNeutralDisposition(next,result.manifest,snapshots,neutral);
 expect(prepared.worksheet.candidates.filter((g:any)=>g.allowedDispositions.includes('retainTechnicalEvidence')).map((g:any)=>g.category)).toEqual(['changelogTechnicalSupport']);
 expect(result.manifest.counts.sourcePending).toBe(4);
 expect(classifyNeutralSupport(rows[0],{...changes,source:'FIX'})).toBeNull();
 expect(classifyNeutralSupport(rows[2],{...feature,hp:10})).toBeNull();
 expect(classifyNeutralSupport(rows[3],{...index,p:'3'})).toBeNull();
 files['data/life.json'].lifeTrinket[0]='Tampered';
 expect(()=>buildNeutralSupportEvidence(next,result.manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});


test('retains exact Main file indices and generated lookup evidence without inferring source or access',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {prepareNeutralDisposition}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),target='data/spells/spells-fixture.json';
 const subclasses={Wizard:{FIX:{School:{name:'Fixture School',isReprinted:false}}}};
 const spells={'fixture spell':{class:{FIX:{Wizard:true}}}};
 const meta={name:{'1':'Fixture'},id:{'1':'fixture'},section:{'1':'Fixture section'}};
 const data:Record<string,any>={'data/spells/index.json':{FIX:'spells-fixture.json'},'data/generated/gendata-subclass-lookup.json':{FIX:subclasses},'data/generated/gendata-spell-source-lookup.json':{fix:spells},'data/generated/bookref-dmscreen-index.json':{_meta:meta},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const snapshot={commit:commits.main,files:new Map([...Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string]),[target,blob]]),readJson:(p:string)=>data[p]};
 const base={origin:'main',blob,index:null,rootArray:false,lane:'supportValue',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const extra=[['data/spells/index.json','FIX','spells-fixture.json','mainFileIndexSupport'],['data/generated/gendata-subclass-lookup.json','FIX',subclasses,'mainSubclassLookupSupport'],['data/generated/gendata-spell-source-lookup.json','fix',spells,'mainSpellAccessLookupSupport'],['data/generated/bookref-dmscreen-index.json','_meta',meta,'dmScreenMetadataSupport']] as const;
 const rows=extra.map(([path,kind,value,category])=>{
  const row={...base,path,kind,lane:kind==='_meta'?'supportMetadata':'supportValue',valueFingerprint:digest(value)};
  expect(classifyNeutralSupport(row,value,snapshot)).toBe(category);
  expect(classifyNeutralSupport({...row,sourceId:JSON.stringify(['main','FIX'])},value,snapshot)).toBeNull();
  return row;
 });
 expect(classifyNeutralSupport(rows[0],'../spells-fixture.json',snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],'spells-missing.json',snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[1],{Wizard:{FIX:{School:{name:'Fixture',isReprinted:'false'}}}},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[2],{'fixture spell':{unknown:{FIX:{Wizard:true}}}},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[3],{...meta,section:{'0':'Fixture'}},snapshot)).toBeNull();
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...rows]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)),snapshots={main:snapshot};
 const neutral=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(neutral.summary).toMatchObject({preserved:4,byCategory:{mainFileIndexSupport:1,mainSubclassLookupSupport:1,mainSpellAccessLookupSupport:1,dmScreenMetadataSupport:1}});
 expect(buildUnattributedEvidence(next,result.manifest,snapshots).summary.byClassification.classifiedNeutralSupport).toBe(4);
 expect(result.manifest.counts.sharedSupportPending).toBe(5);
 const prepared=prepareNeutralDisposition(next,result.manifest,snapshots,neutral);
 expect(prepared.worksheet.candidates.every((g:any)=>!g.allowedDispositions.includes('retainTechnicalEvidence'))).toBe(true);
 expect(prepared.worksheet.candidates.filter((g:any)=>g.role==='dependencySupport')).toHaveLength(3);
 data['data/spells/index.json'].FIX='spells-missing.json';
 expect(()=>buildNeutralSupportEvidence(next,result.manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});


test('preserves observed Main file metadata declarations without assigning ownership or resolving targets',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {prepareNeutralDisposition}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40);
 const monster={dependencies:{monster:['FIX']},internalCopies:['monster'],otherSources:{monster:{FIX:'OTHER'}}};
 const cls={dependencies:{class:['fixture-class'],subclassFeature:['fixture-class']}};
 const variant={internalCopies:['magicvariant']};
 const data:Record<string,any>={'data/bestiary/bestiary-fixture.json':{_meta:monster},'data/class/class-fixture.json':{_meta:cls},'data/magicvariants.json':{_meta:variant},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const snapshot={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const base={origin:'main',blob,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const extra=[['data/bestiary/bestiary-fixture.json',monster],['data/class/class-fixture.json',cls],['data/magicvariants.json',variant]] as const;
 const rows=extra.map(([path,value])=>{
  const row={...base,path,valueFingerprint:digest(value)};
  expect(classifyNeutralSupport(row,value,snapshot)).toBe('mainFileMetadataSupport');
  expect(classifyNeutralSupport({...row,sourceId:JSON.stringify(['main','FIX'])},value,snapshot)).toBeNull();
  return row;
 });
 expect(classifyNeutralSupport({...rows[0],path:'data/spells/spells-fixture.json'},monster,snapshot)).toBeNull();
 expect(classifyNeutralSupport({...rows[0],lane:'supportValue'},monster,snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],{...monster,sources:[{json:'FIX'}]},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],{dependencies:{class:['FIX']}},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],{dependencies:{monster:[]}},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],{otherSources:{monster:{FIX:42}}},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],{internalCopies:['monster','spell']},snapshot)).toBeNull();
 expect(classifyNeutralSupport(rows[0],{},snapshot)).toBeNull();
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...rows]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)),snapshots={main:snapshot};
 const neutral=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(neutral.summary).toMatchObject({preserved:3,byCategory:{mainFileMetadataSupport:3}});
 expect(neutral.records.every((r:any)=>r.activation==='review-required'&&r.mechanicallyExecutable===false)).toBe(true);
 expect(buildUnattributedEvidence(next,result.manifest,snapshots).summary.byClassification.classifiedNeutralSupport).toBe(3);
 expect(result.manifest.counts.sharedSupportPending).toBe(4);
 const prepared=prepareNeutralDisposition(next,result.manifest,snapshots,neutral);
 expect(prepared.worksheet.candidates.every((g:any)=>g.role==='dependencySupport'&&g.allowedDispositions.includes('requireDependencySupport')&&!g.allowedDispositions.includes('retainTechnicalEvidence'))).toBe(true);
 data['data/class/class-fixture.json']._meta={dependencies:{class:['tampered']}};
 expect(()=>buildNeutralSupportEvidence(next,result.manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});


test('aggregates residual support by bounded structural labels without leaking raw names or values',()=>{
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),file='data/bestiary/bestiary-private-fixture.json';
 const meta={dependencies:{monster:['private-source']},privateField:'private-value'};
 const base={origin:'main',blob,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const row={...base,path:file,valueFingerprint:digest(meta)};
 const data:Record<string,any>={[file]:{_meta:meta},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const snapshots={main:{commit:commits.main,files:new Map([[file,blob],['data/reference-fixture.json','d'.repeat(40)]]),readJson:(p:string)=>data[p]}};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,row]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs));
 const evidence=buildUnattributedEvidence(next,result.manifest,snapshots);
 expect(evidence.summary.residualByStructure[JSON.stringify(['main','fileMetadata','bestiary','object',['dependencies:object','other']])]).toBe(1);
 expect(Object.values(evidence.summary.residualByStructure).reduce((n:any,v:any)=>n+v,0)).toBe(evidence.summary.byClassification.unclassifiedAttributionEvidence);
 expect(JSON.stringify(evidence.summary)).not.toContain('private-');
 expect(JSON.stringify(evidence.summary)).not.toContain('privateField');
 expect(evidence.records.find((r:any)=>r.path===file).value).toEqual(meta);
});


test('classifies observed extended Main copy metadata and preserves nonempty Brew display-name whitespace',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {plan,inputs}=fixture(),blob='e'.repeat(40);
 const cases=[
  ['data/bestiary/fluff-bestiary-fixture.json','monsterFluff'],
  ['data/class/fluff-class-fixture.json','subclassFluff'],
  ['data/fluff-races.json','raceFluff'],['data/fluff-backgrounds.json','backgroundFluff'],
  ['data/fluff-items.json','itemFluff'],['data/fluff-feats.json','featFluff'],
  ['data/fluff-objects.json','objectFluff'],['data/fluff-recipes.json','recipeFluff'],
  ['data/items-base.json','itemType'],['data/items.json','item'],['data/races.json','race'],
  ['data/backgrounds.json','background'],['data/deities.json','deity'],['data/foundry-races.json','raceFeature']
 ] as const;
 const base={origin:'main',blob,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const data:Record<string,any>={'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const rows=cases.map(([path,kind])=>{
  const value={internalCopies:[kind]},row={...base,path,valueFingerprint:digest(value)};
  data[path]={_meta:value};
  expect(classifyNeutralSupport(row,value)).toBe('mainFileMetadataSupport');
  expect(classifyNeutralSupport(row,{internalCopies:[kind,'unobservedKind']})).toBeNull();
  expect(classifyNeutralSupport({...row,path:'data/unknown.json'},value)).toBeNull();
  return row;
 });
 const brewPath='_generated/index-meta.json',meta={n:[' Fixture display name '],a:['Fixture author'],e:1};
 const brewRow={...base,origin:'homebrew',sourceId:JSON.stringify(['homebrew',null]),path:brewPath,kind:'fixture.json',valueFingerprint:digest(meta)};
 const other={...brewRow,path:'spell/private-file.json',kind:'$schema',lane:'supportValue',valueFingerprint:digest('private-schema')};
 expect(classifyNeutralSupport(brewRow,meta)).toBe('homebrewMetadataIndexSupport');
 expect(classifyNeutralSupport(brewRow,{...meta,n:['  ']})).toBeNull();
 expect(classifyNeutralSupport(brewRow,{...meta,a:[' Fixture author ']})).toBeNull();
 const main={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const homebrew={commit:commits.homebrew,files:new Map([[brewPath,blob],[other.path,blob]]),readJson:(p:string)=>p===brewPath?{'fixture.json':meta}:{$schema:'private-schema'}};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...rows,brewRow,other]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)),snapshots={main,homebrew};
 const neutral=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(neutral.summary).toMatchObject({preserved:15,byCategory:{mainFileMetadataSupport:14,homebrewMetadataIndexSupport:1}});
 expect(neutral.records.find((r:any)=>r.path===brewPath).content).toEqual(meta);
 const unowned=buildUnattributedEvidence(next,result.manifest,snapshots);
 expect(unowned.summary.brewResidualRoot[JSON.stringify(['spell','$schema','value','string'])]).toBe(1);
 expect(JSON.stringify(unowned.summary)).not.toContain('private-');
 expect(unowned.summary.byClassification.classifiedNeutralSupport).toBe(15);
});


test('preserves observed Main metadata and exact Brew schema declarations as non-executable evidence',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {prepareNeutralDisposition}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40);
 const cases=[['data/bestiary/legendarygroups.json','legendaryGroup'],['data/bestiary/template.json','monsterTemplate'],['data/decks.json','deck']] as const;
 const base={origin:'main',blob,kind:'_meta',index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['main',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const data:Record<string,any>={'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const rows=cases.map(([path,kind])=>{
  const value={internalCopies:[kind]},row={...base,path,valueFingerprint:digest(value)};
  data[path]={_meta:value};
  expect(classifyNeutralSupport(row,value)).toBe('mainFileMetadataSupport');
  expect(classifyNeutralSupport(row,{internalCopies:[kind,'spell']})).toBeNull();
  return row;
 });
 const uri='https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json',brewPath='class/fixture.json';
 const schemaRow={...base,origin:'homebrew',sourceId:JSON.stringify(['homebrew',null]),path:brewPath,kind:'$schema',lane:'supportValue',valueFingerprint:digest(uri)};
 expect(classifyNeutralSupport(schemaRow,uri)).toBe('homebrewSchemaDeclarationSupport');
 expect(classifyNeutralSupport(schemaRow,uri.replace('/brew-fast/','/brew/'))).toBe('homebrewSchemaDeclarationSupport');
 expect(classifyNeutralSupport(schemaRow,uri+'?fixture')).toBeNull();
 expect(classifyNeutralSupport(schemaRow,'https://example.com/schema.json')).toBeNull();
 expect(classifyNeutralSupport({...schemaRow,path:'_generated/fixture.json'},uri)).toBeNull();
 expect(classifyNeutralSupport({...schemaRow,path:'class/../fixture.json'},uri)).toBeNull();
 expect(classifyNeutralSupport({...schemaRow,lane:'supportMetadata'},uri)).toBeNull();
 expect(classifyNeutralSupport({...schemaRow,sourceId:JSON.stringify(['homebrew','FIX'])},uri)).toBeNull();
 const main={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const brewData={$schema:uri},homebrew={commit:commits.homebrew,files:new Map([[brewPath,blob]]),readJson:()=>brewData};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...rows,schemaRow]},next={...extended,fingerprint:digest(extended)};
 const result=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)),snapshots={main,homebrew};
 const neutral=buildNeutralSupportEvidence(next,result.manifest,snapshots);
 expect(neutral.summary).toMatchObject({preserved:4,byCategory:{mainFileMetadataSupport:3,homebrewSchemaDeclarationSupport:1}});
 expect(neutral.records.find((r:any)=>r.path===brewPath)).toMatchObject({content:uri,activation:'review-required',mechanicallyExecutable:false});
 expect(buildUnattributedEvidence(next,result.manifest,snapshots).summary.byClassification.classifiedNeutralSupport).toBe(4);
 const prepared=prepareNeutralDisposition(next,result.manifest,snapshots,neutral);
 expect(prepared.worksheet.candidates.find((g:any)=>g.category==='homebrewSchemaDeclarationSupport')).toMatchObject({role:'technicalEvidence',allowedDispositions:expect.arrayContaining(['retainTechnicalEvidence'])});
 brewData.$schema='https://example.com/changed.json';
 expect(()=>buildNeutralSupportEvidence(next,result.manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});


test('verifies physical Main index targets against raw roots and ledger without resolving source identity',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),index='data/spells/index.json',target='data/spells/spells-fixture.json',value={name:'Private target spell',source:'FIX'};
 const base={...plan.rows[8],path:index,blob,kind:'FIX',lane:'supportValue',attribution:'unattributed',valueFingerprint:digest('spells-fixture.json')};
 const endpoint={...plan.rows[4],path:target,blob,sourceId:JSON.stringify(['main','FIX']),disposition:'sourcePending',valueFingerprint:digest(value)};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,base,endpoint]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[index]:{FIX:'spells-fixture.json'},[target]:{spell:[value]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map([[index,blob],[target,blob],['data/reference-fixture.json','d'.repeat(40)]]),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main});
 const doc={...session.templates.neutral,decisions:session.templates.neutral.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify file endpoint'}))};
 expect(session.prepareMainFileIndexEvidence().mainFileIndexEvidence.summary.rows).toBe(0);
 const result=session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence;
 expect(result).toMatchObject({summary:{rows:1,physicalEndpointsVerified:1,physicalEndpointsPending:0,uniqueTargets:1,byFamily:{spells:1},targetKinds:{spell:1},semanticEndpointsResolved:0},ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,runtimeEligible:false});
 expect(result.records[0].target).toMatchObject({path:target,blob,status:'physicalEndpointVerified',observations:[{kind:'spell',inputFingerprint:digest(value),sourceId:endpoint.sourceId,ledgerStatus:'sourcePending'}]});
 expect(JSON.stringify(result.summary)).not.toContain(target);
 expect(JSON.stringify(result.summary)).not.toContain('Private target spell');
 expect(session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence).toEqual(result);
 data[target].spell.push({name:'Unobserved'});
 expect(session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence.summary).toMatchObject({physicalEndpointsVerified:0,physicalEndpointsPending:1,byStatus:{targetPlanCoverageMissing:1}});
 data[target].spell[0]={name:'Tampered'};
 expect(()=>session.prepareMainFileIndexEvidence(doc)).toThrow('functionalMainFileIndexTargetMismatch');
 data[target].spell=[value];main.files.delete(target);
 expect(session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence.summary.byStatus).toEqual({targetMissing:1});
});


test('verifies Main metadata scopes through exact index keys and local roots without executing copies',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),index='data/bestiary/index.json',local='data/bestiary/bestiary-fixture.json',target='data/bestiary/bestiary-target.json';
 const meta={dependencies:{monster:['TARGET','ABSENT']},internalCopies:['monster'],otherSources:{monster:{TARGET:'LOCAL'}}};
 const localValue={name:'Private fixture creature',source:'LOCAL',_copy:{name:'Base',source:'TARGET'}},targetValue={name:'Private target',source:'TARGET'};
 const base={...plan.rows[8],blob,attribution:'unattributed'};
 const idx=(kind:string,value:string)=>({...base,path:index,kind,lane:'supportValue',valueFingerprint:digest(value)});
 const root=(p:string,source:string,value:unknown)=>({...plan.rows[4],path:p,blob,kind:'monster',sourceId:JSON.stringify(['main',source]),disposition:'sourcePending',valueFingerprint:digest(value)});
 const extra=[{...base,path:local,valueFingerprint:digest(meta)},idx('TARGET','bestiary-target.json'),idx('LOCAL','bestiary-fixture.json'),root(local,'LOCAL',localValue),root(target,'TARGET',targetValue)];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[index]:{TARGET:'bestiary-target.json',LOCAL:'bestiary-fixture.json'},[local]:{_meta:meta,monster:[localValue]},[target]:{monster:[targetValue]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map([[index,blob],[local,blob],[target,blob],['data/reference-fixture.json','d'.repeat(40)]]),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),template=session.templates.neutral;
 const doc={...template,decisions:template.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify declared scope'}))};
 expect(session.prepareMainMetadataEvidence().mainMetadataEvidence.summary.rows).toBe(0);
 const result=session.prepareMainMetadataEvidence(doc).mainMetadataEvidence;
 expect(result).toMatchObject({summary:{rows:1,declarations:4,physicalScopesVerified:3,physicalScopesPending:1,copyOccurrences:1,byRelation:{dependency:2,internalCopyScope:1,otherSourcePair:1},byStatus:{physicalScopeVerified:3,indexKeyMissing:1},semanticEndpointsResolved:0,copyTransformsExecuted:0},ownership:'notEstablished',semanticClosure:'notEstablished',runtimeEligible:false});
 expect(result.records[0].relations.find((r:any)=>r.relation==='internalCopyScope').target.observations[0]).toMatchObject({hasCopy:true,ledgerStatus:'sourcePending'});
 expect(JSON.stringify(result.summary)).not.toContain('Private fixture creature');
 expect(session.prepareMainMetadataEvidence(doc).mainMetadataEvidence).toEqual(result);
 data[target].monster.push({name:'Unobserved'});
 expect(session.prepareMainMetadataEvidence(doc).mainMetadataEvidence.summary.byStatus).toMatchObject({targetPlanCoverageMissing:1,otherSourcePairPending:1});
 data[target].monster[0]={name:'Tampered'};
 expect(()=>session.prepareMainMetadataEvidence(doc)).toThrow('functionalMainMetadataTargetMismatch');
});


test('verifies Brew index source declarations and exact property coverage without assigning identity',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),sourceIndex='_generated/index-sources.json',propsIndex='_generated/index-props.json',file='spell/fixture.json';
 const meta={sources:[{json:'FIX',full:'Private source'},{json:'DUP'},{json:'DUP'}],includes:{feat:['OTHER']}},value={name:'Private spell',source:'FIX'},hiddenFile='spell/unlisted-fixture.json',hiddenMeta={sources:[{json:'HIDDEN'}],unlisted:true};
 const base={origin:'homebrew',blob,index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['homebrew',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const idx=(p:string,kind:string,v:unknown)=>({...base,path:p,kind,valueFingerprint:digest(v)});
 const props={[file]:'spell'};
 const extra=[idx(sourceIndex,'FIX',file),idx(sourceIndex,'ABSENT',file),idx(sourceIndex,'DUP',file),idx(propsIndex,'spell',props),idx(propsIndex,'item',props),idx(propsIndex,'feat',props),idx(file,'_meta',meta),idx(hiddenFile,'_meta',hiddenMeta),{...plan.rows[4],origin:'homebrew',path:file,blob,sourceId:JSON.stringify(['homebrew','FIX']),disposition:'sourcePending',valueFingerprint:digest(value)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[sourceIndex]:{FIX:file,ABSENT:file,DUP:file},[propsIndex]:{spell:props,item:props,feat:props},[file]:{_meta:meta,spell:[value]},[hiddenFile]:{_meta:hiddenMeta}};
 const homebrew={commit:commits.homebrew,files:new Map(Object.keys(data).map(p=>[p,blob] as [string,string])),readJson:(p:string)=>data[p]};
 const main={commit:commits.main,files:new Map([['data/reference-fixture.json','d'.repeat(40)]]),readJson:()=>({_meta:{sources:['Fixture']}})};
 const session=createAttributionDispositionSession(next,manifest,{main,homebrew}),template=session.templates.neutral;
 const doc={...template,decisions:template.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify physical index'}))};
 expect(session.prepareBrewIndexEvidence().brewIndexEvidence.summary.rows).toBe(0);
 const result=session.prepareBrewIndexEvidence(doc).brewIndexEvidence;
 expect(result).toMatchObject({summary:{rows:6,edges:6,physicalEdgesVerified:2,physicalEdgesPending:4,uniqueTargets:1,verifiedRoots:2,includeDeclarationsVerified:1,indexEvidenceVerified:3,indexEvidencePending:3,byRelation:{sourceDeclaration:3,propertyPresence:3},byStatus:{physicalSourceDeclarationVerified:1,sourceDeclarationMissing:1,sourceDeclarationAmbiguous:1,physicalPropertyVerified:1,propertyMissing:1,includeDeclarationVerified:1},semanticEndpointsResolved:0},ownership:'notEstablished',approval:false,runtimeEligible:false,executable:false});
 expect(JSON.stringify(result.summary)).not.toContain(file);
 expect(JSON.stringify(result)).not.toContain('Private spell');
 expect(session.prepareBrewIndexEvidence(doc).brewIndexEvidence).toEqual(result);
 expect(session.prepareBrewSharedDeclarationEvidence().brewSharedDeclarationEvidence.summary.rows).toBe(0);
 const shared=session.prepareBrewSharedDeclarationEvidence(doc).brewSharedDeclarationEvidence;
 expect(shared).toMatchObject({summary:{rows:2,declarations:4,physicalDeclarationsVerified:1,physicalDeclarationsPending:3,unlistedDeclarationsVerified:1,indexEvidenceVerified:2,indexEvidencePending:2,byStatus:{physicalSharedDeclarationVerified:1,localDeclarationAmbiguous:2,unlistedDeclarationVerified:1},semanticEndpointsResolved:0},ownership:'notEstablished',runtimeEligible:false});
 expect(result.records.flatMap((r:any)=>r.relations).find((e:any)=>e.status==='includeDeclarationVerified')).toMatchObject({target:{rootCount:0},includeDeclaration:{sourceCount:1,collectionMaterialized:false}});
 expect(shared.records.flatMap((r:any)=>r.relations).find((e:any)=>e.status==='unlistedDeclarationVerified')).toMatchObject({localMatches:1,localWitness:{inputFingerprint:digest(hiddenMeta)},runtimeEligible:false});
 expect(JSON.stringify(shared.summary)).not.toContain(file);
 expect(session.prepareBrewSharedDeclarationEvidence(doc).brewSharedDeclarationEvidence).toEqual(shared);
 data[sourceIndex].FIX='spell/changed.json';
 expect(()=>session.prepareBrewSharedDeclarationEvidence(doc)).toThrow('functionalBrewSharedIndexMismatch');
 data[sourceIndex].FIX=file;
 data[file].spell.push({name:'Unobserved'});
 expect(session.prepareBrewIndexEvidence(doc).brewIndexEvidence.summary.byStatus.targetPlanCoverageMissing).toBe(1);
 data[file].spell[0]={name:'Tampered'};
 expect(()=>session.prepareBrewIndexEvidence(doc)).toThrow('functionalBrewIndexTargetMismatch');
});


test('verifies exact Main fluff dependency index and keeps empty targets explicit',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),index='data/bestiary/fluff-index.json',local='data/bestiary/fluff-bestiary-fixture.json',target='data/bestiary/fluff-bestiary-target.json',empty='data/bestiary/fluff-bestiary-empty.json';
 const meta={dependencies:{monsterFluff:['TARGET']}},value={name:'Fixture fluff',source:'TARGET'},base={...plan.rows[8],blob,attribution:'unattributed'};
 const idx=(kind:string,v:string)=>({...base,path:index,kind,lane:'supportValue',valueFingerprint:digest(v)});
 const extra=[{...base,path:local,valueFingerprint:digest(meta)},idx('TARGET','fluff-bestiary-target.json'),idx('EMPTY','fluff-bestiary-empty.json'),{...plan.rows[4],path:target,blob,kind:'monsterFluff',sourceId:JSON.stringify(['main','TARGET']),disposition:'sourcePending',valueFingerprint:digest(value)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[index]:{TARGET:'fluff-bestiary-target.json',EMPTY:'fluff-bestiary-empty.json'},[local]:{_meta:meta},[target]:{monsterFluff:[value]},[empty]:{monsterFluff:[]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),template=session.templates.neutral;
 const doc={...template,decisions:template.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify fluff index'}))};
 expect(session.prepareMainMetadataEvidence(doc).mainMetadataEvidence.summary).toMatchObject({rows:1,declarations:1,physicalScopesVerified:1,physicalScopesPending:0,semanticEndpointsResolved:0});
 expect(session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence.summary).toMatchObject({rows:2,physicalEndpointsVerified:1,physicalEndpointsPending:1,pendingByFamily:{'["creatureFluff","targetNoExpectedRoots","expectedKindPresent"]':1}});
});


test('checks Main lookup candidates by exact qualified identity, not grants or redirect equivalence',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),p='data/lookup-fixture.json';
 const foundryClass='data/class/foundry.json',foundrySpell='data/spells/foundry.json';
 const cls={name:'Wizard',source:'FIX'},sub={name:'Fixture School',shortName:'School',source:'FIX',classSource:'FIX',className:'Wizard'},spell={name:'Private Spell',source:'FIX'};
 const sc='data/generated/gendata-subclass-lookup.json',sp='data/generated/gendata-spell-source-lookup.json',ss='data/spells/sources.json',tags='data/generated/gendata-tag-redirects.json';
 const race={name:'Folk (Coast)',source:'FIX'},sr={name:'Wave',source:'FIX',raceName:race.name,raceSource:'FIX'},unnamed={source:'FIX',raceName:race.name,raceSource:'FIX'},orphan={name:'Wave',source:'FIX',raceName:'Missing Folk',raceSource:'FIX'},unicode={name:'Écho',source:'FIX'},variant={name:'Private Variant',inherits:{source:'FIX'}};
 const subLookup={Wizard:{FIX:{School:{name:'Fixture School'}}}},access={'private spell':{class:{FIX:{Wizard:true,Missing:true,Ambiguous:true}},subclass:{FIX:subLookup},race:{FIX:{'Folk (Coast; Wave)':{baseName:race.name,baseSource:'FIX'},'Folk (Coast)':{baseName:race.name,baseSource:'FIX'},'Wrong':{baseName:race.name,baseSource:'FIX'},'Missing Folk (Wave)':{baseName:'Missing Folk',baseSource:'FIX'}}}}},sourceAccess={'Private Spell':{class:[{name:'Wizard',source:'FIX'}]}},redirect={'old_fix':'private%20spell_fix','bad_fix':'missing_fix','unicode_fix':'%c3%a9cho_fix'},itemRedirect={'old_fix':'private%20variant_fix','group_fix':'fixture%20group_fix','generated_fix':'shiny%20fixture%20blade_fix'};
 const base={...plan.rows[8],blob,attribution:'unattributed',lane:'supportValue'};
 const index=(path:string,kind:string,value:unknown)=>({...base,path,kind,valueFingerprint:digest(value)});
 const root=(kind:string,value:unknown)=>({...plan.rows[4],path:p,kind,blob,disposition:'sourcePending',valueFingerprint:digest(value)});
 const a1={name:'Ambiguous',source:'FIX',entries:['one']},a2={name:'Ambiguous',source:'FIX',entries:['two']};
 const vttCls={...cls,migrationVersion:1,advancement:[]},vttOnly={name:'Missing',source:'FIX',migrationVersion:1,advancement:[]},vttSub={...sub,migrationVersion:1,advancement:[]},vttSpell={...spell,migrationVersion:1,system:{}};
 const projection=(path:string,kind:string,value:unknown,index=0)=>({...root(kind,value),path,index,lane:'unscannedEntity'});
 const group={name:'Fixture Group',source:'FIX'},baseItem={name:'Fixture Blade',source:'FIX',weapon:true,edition:'one'},templateItem={name:'Shiny Template',requires:[{weapon:true}],inherits:{namePrefix:'Shiny ',source:'FIX'}};
 const extra=[index(sc,'FIX',subLookup),index(sp,'fix',access),index(ss,'PHB',sourceAccess),index(tags,'spells.html',redirect),index(tags,'items.html',itemRedirect),root('race',race),root('subrace',sr),{...root('subrace',orphan),index:1},{...root('subrace',unnamed),index:2},{...root('itemGroup',group),path:'data/items.json'},{...root('baseitem',baseItem),path:'data/items-base.json'},{...root('magicvariant',templateItem),path:'data/magicvariants.json'},root('magicvariant',variant),{...root('spell',unicode),index:1},root('class',cls),{...root('class',a1),index:1},{...root('class',a2),index:2},root('subclass',sub),root('spell',spell),projection(foundryClass,'class',vttCls),projection(foundryClass,'class',vttOnly,1),projection(foundryClass,'subclass',vttSub),projection(foundrySpell,'spell',vttSpell)];
 // Keep the source index declaration on a recognized key, and bind its
 // physical spell endpoint to that exact source separately.
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[p]:{class:[cls,a1,a2],subclass:[sub],spell:[spell,unicode],race:[race],subrace:[sr,orphan,unnamed],magicvariant:[variant]},'data/items.json':{itemGroup:[group]},'data/items-base.json':{baseitem:[baseItem]},'data/magicvariants.json':{magicvariant:[templateItem]},[foundryClass]:{class:[vttCls,vttOnly],subclass:[vttSub]},[foundrySpell]:{spell:[vttSpell]},[sc]:{FIX:subLookup},[sp]:{fix:access},[ss]:{PHB:sourceAccess},[tags]:{'spells.html':redirect,'items.html':itemRedirect},'data/reference-fixture.json':{_meta:{sources:['Fixture']},table:[{name:'Fixture table',rows:[[1,'Fixture']]}],itemProperty:[{abbreviation:'FIX',entries:['Fixture definition']}],disease:[{name:'Fixture disease',entries:['Fixture']}],spell:[{name:'Fixture spell'}]}};
 const main={commit:commits.main,files:new Map(Object.keys(data).map(k=>[k,k==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(k:string)=>data[k]};
 const session=createAttributionDispositionSession(next,manifest,{main}),template=session.templates.neutral;
 const doc={...template,decisions:template.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify lookup'}))};
 expect(session.prepareMainLookupEvidence().mainLookupEvidence.summary.rows).toBe(0);
 const result=session.prepareMainLookupEvidence(doc).mainLookupEvidence;
 expect(result).toMatchObject({summary:{rows:5,edges:18,physicalCandidatesVerified:11,physicalCandidatesPending:7,projectionAffectedEdges:7,projectionSeparatedEdges:6,projectionByKind:{class:2,subclass:1,spell:1},semanticEndpointsResolved:0,grantsEstablished:0},ownership:'notEstablished',semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 expect(result.summary.byStatus).toMatchObject({physicalIdentityCandidateVerified:11,identityMissing:2,projectionOnlyPending:1,identityAmbiguous:1,variantIdentityPending:1,parentIdentityPending:1,derivedIdentityPending:1});
 const relations=result.records.flatMap((r:any)=>r.relations);
 const parent=relations.find((r:any)=>r.relation==='subclassLookup');
 expect(parent).toMatchObject({status:'physicalIdentityCandidateVerified',matches:[{role:'ruleCandidate'}],auxiliaryMatches:[{role:'foundryProjection'}],parent:{matches:[{role:'ruleCandidate'}],auxiliaryMatches:[{role:'foundryProjection'}]}});
 expect(relations.find((r:any)=>r.status==='projectionOnlyPending')).toMatchObject({matches:[],auxiliaryMatches:[{role:'foundryProjection'}]});
 expect(relations.find((r:any)=>r.status==='identityAmbiguous')).toMatchObject({matches:[{role:'ruleCandidate'},{role:'ruleCandidate'}],auxiliaryMatches:[]});
 expect(relations.find((r:any)=>r.claim.target==='Folk (Coast; Wave)')).toMatchObject({status:'physicalIdentityCandidateVerified',matches:[{kind:'subrace'}],parent:{matches:[{kind:'race'}]}});
 expect(relations.find((r:any)=>r.claim.target==='Wrong')).toMatchObject({status:'variantIdentityPending',matches:[]});
 expect(relations.find((r:any)=>r.claim.target==='Missing Folk (Wave)')).toMatchObject({status:'parentIdentityPending',matches:[{kind:'subrace'}]});
 expect(relations.find((r:any)=>r.claim.hash==='%c3%a9cho_fix')).toMatchObject({status:'physicalIdentityCandidateVerified',matches:[{kind:'spell'}]});
 expect(relations.find((r:any)=>r.claim.hash==='private%20variant_fix')).toMatchObject({status:'physicalIdentityCandidateVerified',matches:[{kind:'magicvariant'}]});
 expect(relations.find((r:any)=>r.claim.target==='Folk (Coast)')).toMatchObject({status:'physicalIdentityCandidateVerified',matches:[{kind:'subrace'}]});
 expect(relations.find((r:any)=>r.claim.hash==='fixture%20group_fix')).toMatchObject({status:'physicalIdentityCandidateVerified',matches:[{kind:'itemGroup'}]});
 expect(relations.find((r:any)=>r.claim.hash==='shiny%20fixture%20blade_fix')).toMatchObject({status:'derivedIdentityPending',matches:[],derivedMatches:[{base:{kind:'baseitem'},template:{kind:'magicvariant'}}]});
 expect(result.summary).toMatchObject({derivedRedirectCandidates:1,derivedRedirectUnique:1,derivedRedirectAmbiguous:0,derivedOutputByStatus:{readbackNotProvided:1},endpointEvidenceByStatus:{physicalRootWitness:11,endpointEvidencePending:7},endpointEvidenceVerified:11,endpointEvidencePending:7});
 expect(result.summary.redirectByPage).toEqual({'spells.html':3,'items.html':3});
 expect(result.summary.redirectPendingByPage).toEqual({[JSON.stringify(['spells.html','identityMissing'])]:1,[JSON.stringify(['items.html','derivedIdentityPending'])]:1});
 expect(JSON.stringify(result.summary)).not.toContain('Private Spell');
 expect(session.prepareMainLookupEvidence(doc).mainLookupEvidence).toEqual(result);
 data[p].spell[0]={name:'Tampered',source:'FIX'};
 expect(()=>session.prepareMainLookupEvidence(doc)).toThrow('functionalPendingMaterializationInputMismatch');
});


test('verifies generated DM screen navigation and repeated Quick Reference without granting runtime consultation',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),index='data/generated/bookref-dmscreen-index.json',dm='data/generated/bookref-dmscreen.json',quick='data/generated/bookref-quick.json';
 const meta={id:{'1':'bookref-quick','2':'bookref-dmscreen'},name:{'1':'Quick','2':'DM'},section:{'1':'Fixture section','2':'Other section'}};
 const qRef={name:'Quick',id:'bookref-quick',contents:[{name:'Fixture section',headers:['Private heading']}]},dRef={name:'DM',id:'bookref-dmscreen',contents:[{name:'Other section',headers:['Other heading']}]};
 const qData=[{type:'entries',entries:[{type:'section',name:'Private heading',entries:['Private prose']}]}],dData=[{type:'entries',entries:[{type:'section',name:'Other heading',entries:['Other prose']}]}];
 const ref={'bookref-quick':qRef,'bookref-dmscreen':dRef},data={'bookref-quick':qData,'bookref-dmscreen':dData},qr={'bookref-quick':qRef},qd={'bookref-quick':qData};
 const links=[{id:1,b:1,s:1,p:0,h:'Private heading'},{id:2,b:1,s:1,p:0,h:'Missing heading'}];
 const base={...plan.rows[8],blob,attribution:'unattributed'};
 const row=(p:string,kind:string,value:unknown)=>({...base,path:p,kind,lane:kind==='_meta'?'supportMetadata':'supportValue',valueFingerprint:digest(value)});
 const extra=[row(index,'_meta',meta),row(dm,'reference',ref),row(dm,'data',data),row(quick,'reference',qr),row(quick,'data',qd),...links.map((v,i)=>({...base,path:index,kind:'data',lane:'otherCollection',index:i,rootArray:true,disposition:'sourcePending',valueFingerprint:digest(v)}))];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const raw:Record<string,any>={[index]:{_meta:meta,data:links},[dm]:{reference:ref,data},[quick]:{reference:qr,data:qd},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map(Object.keys(raw).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>raw[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),template=session.templates.neutral,worksheet=session.neutral.prepared.worksheet;
 const doc={...template,decisions:template.decisions.map((d:any)=>({...d,disposition:worksheet.candidates.find((g:any)=>g.groupId===d.groupId).role==='dependencySupport'?'requireDependencySupport':'requireConsultation',reviewer:'fixture',reason:'verify navigation'}))};
 expect(session.prepareMainNavigationEvidence().mainNavigationEvidence.summary.rows).toBe(0);
 const result=session.prepareMainNavigationEvidence(doc).mainNavigationEvidence;
 expect(result).toMatchObject({summary:{rows:7,edges:12,physicalNavigationVerified:11,physicalNavigationPending:1,byRelation:{metadataVolume:2,metadataSection:2,dmScreenNavigation:2,publicationVolume:6},byStatus:{physicalNavigationVerified:11,indexHeaderMismatch:1},consultationRuntimeEstablished:0},ownership:'notEstablished',approval:false,runtimeEligible:false});
 expect(JSON.stringify(result.summary)).not.toContain('Private heading');
 expect(JSON.stringify(result)).not.toContain('Private prose');
 expect(session.prepareMainNavigationEvidence(doc).mainNavigationEvidence).toEqual(result);
 raw[quick].data={'bookref-quick':[{type:'entries',entries:[]}]};
 expect(()=>session.prepareMainNavigationEvidence(doc)).toThrow('functionalPendingMaterializationInputMismatch');
});


test('checks Brew metadata basename uniqueness and exact source declarations without runtime authorization',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),mi='_generated/index-meta.json',ti='_generated/index-timestamps.json',file='spell/fixture.json';
 const v={n:['Private name'],a:['FIX'],e:1,p:1,s:'wip'},t={a:12,m:34,p:86400},m={sources:[{json:'FIX',full:'Private name',abbreviation:'FIX',partnered:true,dateReleased:'1970-01-02'}],edition:'one',status:'wip',dateAdded:12,dateLastModified:34};
 const base={origin:'homebrew',blob,index:null,rootArray:false,lane:'supportMetadata',sourceId:JSON.stringify(['homebrew',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const row=(path:string,kind:string,value:unknown)=>({...base,path,kind,valueFingerprint:digest(value)});
 const extra=[row(mi,'fixture.json',v),row(ti,file,t),row(file,'_meta',m)];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const raw:Record<string,any>={[mi]:{'fixture.json':v},[ti]:{[file]:t},[file]:{_meta:m}};
 const homebrew={commit:commits.homebrew,files:new Map(Object.keys(raw).map(p=>[p,blob] as [string,string])),readJson:(p:string)=>raw[p]};
 const main={commit:commits.main,files:new Map([['data/reference-fixture.json','d'.repeat(40)]]),readJson:()=>({_meta:{sources:['Fixture']}})};
 const session=createAttributionDispositionSession(next,manifest,{main,homebrew}),template=session.templates.neutral,worksheet=session.neutral.prepared.worksheet;
 const doc={...template,decisions:template.decisions.map((d:any)=>({...d,disposition:worksheet.candidates.find((g:any)=>g.groupId===d.groupId).category==='homebrewMetadataIndexSupport'?'requireConsultation':'keepPending',reviewer:'fixture',reason:'verify metadata'}))};
 expect(session.prepareBrewMetadataEvidence().brewMetadataEvidence.summary.rows).toBe(0);
 const result=session.prepareBrewMetadataEvidence(doc).brewMetadataEvidence;
 expect(result).toMatchObject({summary:{rows:1,physicalMetadataVerified:1,physicalMetadataPending:0,fields:9,fieldsVerified:9,fieldsPending:0,byStatus:{physicalMetadataVerified:1},consultationRuntimeEstablished:0},ownership:'notEstablished',approval:false,runtimeEligible:false});
 expect(JSON.stringify(result.summary)).not.toContain('Private name');
 expect(JSON.stringify(result)).not.toContain('Private name');
 expect(session.prepareBrewMetadataEvidence(doc).brewMetadataEvidence).toEqual(result);
 homebrew.files.set('item/fixture.json',blob);
 expect(session.prepareBrewMetadataEvidence(doc).brewMetadataEvidence.summary.byStatus).toEqual({basenameAmbiguous:1});
 homebrew.files.delete('item/fixture.json');
 raw[file]._meta={...m,dateAdded:13};
 expect(()=>session.prepareBrewMetadataEvidence(doc)).toThrow('functionalPendingMaterializationInputMismatch');
});


test('verifies Brew publication timestamp from latest valid source release date, never the partnered flag',()=>{
 const {publicationTimestampStatus}=require('../../scripts/5etools/functional-brew-metadata-evidence');
 const sources=[{dateReleased:'1970-01-02'},{dateReleased:'1970-01-03'},{}];
 expect(publicationTimestampStatus(sources,{p:172800})).toBe('fieldVerified');
 expect(publicationTimestampStatus([...sources].reverse(),{p:172800})).toBe('fieldVerified');
 expect(publicationTimestampStatus(sources,{p:86400})).toBe('fieldMismatch');
 expect(publicationTimestampStatus(sources,{})).toBe('fieldMismatch');
 expect(publicationTimestampStatus([{}],{p:1})).toBe('fieldMismatch');
 expect(publicationTimestampStatus([{}],{})).toBeNull();
 expect(publicationTimestampStatus([{dateReleased:'1970-01-01'}],{p:0})).toBe('fieldVerified');
 expect(publicationTimestampStatus([{dateReleased:'2024-02-30'}],{p:0})).toBe('fieldContractPending');
 expect(publicationTimestampStatus([{dateReleased:'2024-02-29T00:00:00'}],{p:0})).toBe('fieldContractPending');
 expect(publicationTimestampStatus([...sources,{dateReleased:123}],{p:172800})).toBe('fieldContractPending');
});


test('derives only qualified specific variant names and sources without materializing item mechanics',()=>{
 const {specificVariantIdentity}=require('../../scripts/5etools/functional-main-variant-hash-evidence');
 const base={name:'Fixture Blade',source:'FIX',edition:'one',weapon:true,property:['A','B']};
 const variant={name:'Fixture Template',requires:[{weapon:true,property:['B','C']}],excludes:{property:'Z'},inherits:{nameRemove:' Blade',namePrefix:'Shiny ',nameSuffix:' Sword',source:'OTHER'}};
 expect(specificVariantIdentity(base,variant)).toEqual({name:'Shiny Fixture Sword',source:'OTHER'});
 expect(specificVariantIdentity({...base,edition:'classic'},variant)).toBeNull();
 expect(specificVariantIdentity({...base,packContents:[]},variant)).toBeNull();
 expect(specificVariantIdentity({...base,property:['A']},variant)).toBeNull();
 expect(specificVariantIdentity({...base,property:['B','Z']},variant)).toBeNull();
 expect(specificVariantIdentity(base,{...variant,requires:[{weapon:{nested:true}}]})).toBeNull();
 expect(specificVariantIdentity(base,{...variant,_copy:{name:'Other'}})).toBeNull();
 expect(specificVariantIdentity(base,{...variant,inherits:{...variant.inherits,name:'Override'}})).toBeNull();
 expect(specificVariantIdentity(base,{...variant,edition:'classic'})).toBeNull();
 expect(specificVariantIdentity(base,{...variant,inherits:{...variant.inherits,edition:'one'}})).toEqual({name:'Shiny Fixture Sword',source:'OTHER'});
});


test('binds a derived Main redirect to exact template/base output provenance, without resolving semantics',()=>{
 const {buildVariantOutputIndex,bindVariantOutputs}=require('../../scripts/5etools/functional-main-variant-output-evidence');
 const template={origin:'main',path:'data/magicvariants.json',kind:'magicvariant',index:0,blob:'a'.repeat(40),sourceId:JSON.stringify(['main','FIX']),valueFingerprint:'template-fp'},base={origin:'main',path:'data/items-base.json',kind:'baseitem',index:2,blob:'b'.repeat(40),sourceId:JSON.stringify(['main','BASE']),valueFingerprint:'base-fp'};
 const tc=JSON.stringify(['main',template.path,template.kind,0]),bc=JSON.stringify(['main',base.path,base.kind,2]),entityKey=JSON.stringify(['magicvariant','FIX','fixture']);
 const item={id:'variant-fixture',kind:'magicItem',name:'Shiny Blade',source:{id:'upstream:main:FIX',status:'needsReview'},provenance:{origin:'5etools',path:template.path,index:0,blob:template.blob,commit:commits.main,sourceCode:'FIX',entityKey},metadata:{variantTemplateKey:entityKey,variantBase:{path:base.path,index:2,blob:base.blob,name:'Blade',source:'BASE'}},payload:{mechanics:{upstreamItem:{name:'Shiny Blade',source:'FIX'},baseItem:{name:'Blade',source:'BASE'}}}};
 const plan={fingerprint:'plan-fp',commits,rows:[template,base]},pack={id:'pack-fixture',items:[item]},manifest={fingerprint:'manifest-fp',bindings:{inputPlan:plan.fingerprint},ledger:[{coordinate:tc,inputFingerprint:template.valueFingerprint,status:'partialReview',outputs:[{id:item.id,packId:pack.id,fingerprint:digest(item)}]},{coordinate:bc,inputFingerprint:base.valueFingerprint,status:'convertedReview',outputs:[]}]};
 const index=buildVariantOutputIndex(plan,manifest,[pack]),find=bindVariantOutputs(plan,manifest,index),pair={template:{coordinate:tc},base:{coordinate:bc},name:'Shiny Blade',source:'FIX',baseName:'Blade',baseSource:'BASE'};
 expect(find(pair,'shiny%20blade_fix')).toMatchObject([{id:item.id,ledgerStatus:'partialReview',outputFingerprint:digest(item)}]);
 expect(find({...pair,base:{coordinate:tc}},'shiny%20blade_fix')).toEqual([]);
 expect(find({...pair,baseName:'Other'},'shiny%20blade_fix')).toEqual([]);
 expect(find(pair,'other_fix')).toEqual([]);
 expect(()=>bindVariantOutputs(plan,{...manifest,fingerprint:'different'},index)).toThrow('functionalVariantOutputBindingMismatch');
 expect(()=>bindVariantOutputs(plan,manifest,{...index,records:[]})).toThrow('functionalVariantOutputBindingMismatch');
 expect(()=>buildVariantOutputIndex(plan,manifest,[{...pack,items:[{...item,name:'Tampered'}]}])).toThrow('functionalVariantOutputBindingMismatch');
});


test('verifies empty Main bestiary scope through exact otherSources declarations without materialization',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),index='data/bestiary/index.json',empty='data/bestiary/bestiary-empty.json',target='data/bestiary/bestiary-target.json';
 const meta={otherSources:{monster:{TARGET:'EMPTY'}}},value={name:'Private fixture creature',source:'TARGET',otherSources:[{source:'EMPTY'}],_copy:{name:'Other',source:'TARGET'}};
 const base={...plan.rows[8],blob,attribution:'unattributed'};
 const idx=(kind:string,v:string)=>({...base,path:index,kind,lane:'supportValue',valueFingerprint:digest(v)});
 const extra=[idx('EMPTY','bestiary-empty.json'),idx('TARGET','bestiary-target.json'),{...base,path:empty,kind:'_meta',lane:'supportMetadata',valueFingerprint:digest(meta)},{...plan.rows[4],path:target,blob,kind:'monster',sourceId:JSON.stringify(['main','TARGET']),disposition:'sourcePending',valueFingerprint:digest(value)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[index]:{EMPTY:'bestiary-empty.json',TARGET:'bestiary-target.json'},[empty]:{_meta:meta,monster:[]},[target]:{monster:[value]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),doc={...session.templates.neutral,decisions:session.templates.neutral.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify empty scope'}))};
 const result=session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence;
 expect(result.summary).toMatchObject({rows:2,physicalEndpointsVerified:1,physicalEndpointsPending:1,indexEvidenceVerified:2,indexEvidencePending:0,emptyScopeByStatus:{otherSourcesDeclarationVerified:1},semanticEndpointsResolved:0});
 expect(result.records.find((r:any)=>r.indexKey==='EMPTY')).toMatchObject({target:{status:'targetNoExpectedRoots',expectedRoots:0},emptyScope:{status:'otherSourcesDeclarationVerified',rawMatches:1,collectionMaterialized:false,copyTransformsExecuted:0,declarations:[{matches:[{inputFingerprint:digest(value)}]}]},runtimeEligible:false});
 expect(JSON.stringify(result.summary)).not.toContain('Private fixture creature');
 expect(session.prepareMainFileIndexEvidence(doc).mainFileIndexEvidence).toEqual(result);
 data[target].monster[0]={...value,otherSources:[]};
 expect(()=>session.prepareMainFileIndexEvidence(doc)).toThrow('functionalMainFileIndexTargetMismatch');
});


test('preserves only exact root Brew npm tooling fields as technical evidence',()=>{
 const {classifyNeutralSupport,buildNeutralSupportEvidence}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const {buildUnattributedEvidence}=require('../../scripts/5etools/functional-unattributed-evidence');
 const {prepareNeutralDisposition}=require('../../scripts/5etools/functional-neutral-support-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),pkg='package.json',lock='package-lock.json';
 const base={origin:'homebrew',blob,index:null,rootArray:false,lane:'supportValue',sourceId:JSON.stringify(['homebrew',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 const pkgValue={name:'homebrew',version:'1.0.0',description:'Private fixture tooling',type:'module',private:true,scripts:{build:'fixture-not-executed'},repository:{type:'git',url:'fixture'},author:'Fixture',license:'MIT',bugs:{url:'fixture'},homepage:'fixture',devDependencies:{fixture:'1.0.0'}};
 const lockValue={name:'homebrew',version:'1.0.0',lockfileVersion:2,requires:true,packages:{'':{name:'homebrew',version:'1.0.0'},'node_modules/fixture':{version:'1.0.0'}},dependencies:{fixture:{version:'1.0.0'}}};
 const row=(path:string,kind:string,value:unknown)=>({...base,path,kind,valueFingerprint:digest(value)});
 const extra=[...Object.entries(pkgValue).map(([k,v])=>row(pkg,k,v)),...Object.entries(lockValue).map(([k,v])=>row(lock,k,v)),row(pkg,'unexpected','Private residual')];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const raw:Record<string,any>={[pkg]:{...pkgValue,unexpected:'Private residual'},[lock]:lockValue};
 const homebrew={commit:commits.homebrew,files:new Map([[pkg,blob],[lock,blob]]),readJson:(p:string)=>raw[p]},main={commit:commits.main,files:new Map([['data/reference-fixture.json','d'.repeat(40)]]),readJson:()=>({_meta:{sources:['Fixture']}})},snapshots={main,homebrew};
 expect(classifyNeutralSupport(row(pkg,'name','homebrew'),'homebrew')).toBe('homebrewNpmToolingSupport');
 expect(classifyNeutralSupport(row(pkg,'name','other'),'other')).toBeNull();
 expect(classifyNeutralSupport(row('collection/package.json','name','homebrew'),'homebrew')).toBeNull();
 expect(classifyNeutralSupport(row(pkg,'private',false),false)).toBeNull();
 expect(classifyNeutralSupport(row(lock,'lockfileVersion',3),3)).toBeNull();
 expect(classifyNeutralSupport(row(lock,'packages',{}),{})).toBeNull();
 const evidence=buildNeutralSupportEvidence(next,manifest,snapshots);
 expect(evidence.summary.byCategory.homebrewNpmToolingSupport).toBe(18);
 // The shared fixture already contains one unclassified Main metadata
 // row. The extra unknown Brew field must remain a separate residual.
 expect(evidence.summary.remainingUnclassifiedForNeutralSupport).toBe(2);
 const attribution=buildUnattributedEvidence(next,manifest,snapshots);
 expect(attribution.summary.byClassification).toMatchObject({classifiedNeutralSupport:18,unclassifiedAttributionEvidence:2});
 expect(attribution.records.filter((r:any)=>r.classification==='unclassifiedAttributionEvidence').map((r:any)=>r.coordinate).sort()).toEqual([
  JSON.stringify(['main','data/reference-fixture.json','_meta',null]),
  JSON.stringify(['homebrew',pkg,'unexpected',null])
 ].sort());
 const prepared=prepareNeutralDisposition(next,manifest,snapshots,evidence);
 expect(prepared.worksheet.candidates.filter((g:any)=>g.category==='homebrewNpmToolingSupport')).toHaveLength(18);
 expect(prepared.worksheet.candidates.every((g:any)=>g.role==='technicalEvidence'&&g.allowedDispositions.includes('retainTechnicalEvidence'))).toBe(true);
 expect(JSON.stringify(evidence.summary)).not.toContain('Private fixture tooling');
 raw[pkg].scripts={build:'tampered'};
 expect(()=>buildNeutralSupportEvidence(next,manifest,snapshots)).toThrow('functionalNeutralSupportInputMismatch');
});


test('classifies Brew validation-only metadata without treating it as runtime dependency',()=>{
 const {classifyNeutralSupport}=require('../../scripts/5etools/functional-neutral-support-evidence');
 const r={origin:'homebrew',path:'class/fixture.json',kind:'_test',lane:'supportMetadata',rootArray:false,index:null,sourceId:JSON.stringify(['homebrew',null]),attribution:'unattributed',disposition:'sharedSupportPending'};
 expect(classifyNeutralSupport(r,{references:['FIX']})).toBe('homebrewTestMetadataSupport');
 expect(classifyNeutralSupport(r,{additionalImageSources:['FIX']})).toBe('homebrewTestMetadataSupport');
 expect(classifyNeutralSupport(r,{references:['FIX','FIX']})).toBeNull();
 expect(classifyNeutralSupport(r,{dependencies:['FIX']})).toBeNull();
 expect(classifyNeutralSupport({...r,kind:'_meta'},{references:['FIX']})).toBeNull();
});
test('consolidates specialist reports by exact row binding without approving semantics',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {buildSpecialistCoverage}=require('../../scripts/5etools/functional-specialist-coverage');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),index='data/spells/index.json',target='data/spells/spells-fixture.json',value={name:'Private target spell',source:'FIX'};
 const base={...plan.rows[8],path:index,blob,kind:'FIX',lane:'supportValue',attribution:'unattributed',valueFingerprint:digest('spells-fixture.json')};
 const endpoint={...plan.rows[4],path:target,blob,sourceId:JSON.stringify(['main','FIX']),disposition:'sourcePending',valueFingerprint:digest(value)};
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,base,endpoint]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[index]:{FIX:'spells-fixture.json'},[target]:{spell:[value]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map([[index,blob],[target,blob],['data/reference-fixture.json','d'.repeat(40)]]),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),doc={...session.templates.neutral,decisions:session.templates.neutral.decisions.map((d:any)=>({...d,disposition:'requireDependencySupport',reviewer:'fixture',reason:'verify endpoint'}))};
 const result=session.prepareSpecialistObligations(doc),report=result.specialistCoverage;
 expect(result.specialistObligations.summary).toMatchObject({rows:1,obligations:3,structuralPendingRows:0,byOwner:{'19A':2,'19D':1},semanticChecksEstablished:0,runtimeChecksEstablished:0});
 expect(result.specialistObligations.transition).toEqual({gate19A:'blocked',gate19B:'notAuthorized'});
 expect(result.specialistObligations.records[0].obligations.every((o:any)=>o.status==='pending')).toBe(true);
 expect(report.summary).toMatchObject({rows:1,structuralReportRows:1,verifierPendingRows:0,semanticChecksEstablished:0,runtimeChecksEstablished:0,verifiers:{mainFileIndexEvidence:{rows:1,unit:'rows',verified:1,pending:0,total:1}}});
 expect(report.records[0]).toMatchObject({status:'structuralReportPresent',category:'mainFileIndexSupport',semanticClosure:'notEstablished',runtimeEligible:false});
 const {assembleAttributionExecution}=require('../../scripts/5etools/functional-attribution-execution');
 const execution=assembleAttributionExecution(next,manifest,result);
 expect(execution.summary).toMatchObject({specialistRows:1,structuralReportRows:1,verifierPendingRows:0,obligations:3,semanticChecksEstablished:0,runtimeChecksEstablished:0});
 expect(execution.summary.attributionRows).toBe(manifest.counts.sourcePending+manifest.counts.sharedSupportPending);
 expect(execution.summary.editorialOrResidualRows+execution.summary.technicalEvidenceRows+execution.summary.specialistRows).toBe(execution.summary.attributionRows);
 expect(execution.transition).toEqual({gate19A:'blocked',gate19B:'notAuthorized'});
 expect(execution.approval).toBe(false);
 expect(JSON.stringify(execution.summary)).not.toContain('Private target spell');
 expect(assembleAttributionExecution(next,manifest,session.prepareSpecialistObligations(doc))).toEqual(execution);
 const empty=assembleAttributionExecution(next,manifest,session.prepareSpecialistObligations());
 expect(empty.summary).toMatchObject({specialistRows:0,technicalEvidenceRows:0,pendingAttributionRows:execution.summary.attributionRows});
 expect(()=>assembleAttributionExecution(next,manifest,{...result,report:empty.report})).toThrow('functionalAttributionExecutionBindingMismatch');
 const forged=JSON.parse(JSON.stringify(result));const q=forged.queue.items[0];
 q.rows[0].inputFingerprint='forged';
 const {fingerprint:oldItem,...itemBody}=q;q.fingerprint=digest(itemBody);
 const {fingerprint:oldQueue,...queueBody}=forged.queue;forged.queue.fingerprint=digest(queueBody);
 forged.specialistInputs.bindings.workQueue=forged.queue.fingerprint;
 const {fingerprint:oldInputs,...inputBody}=forged.specialistInputs;forged.specialistInputs.fingerprint=digest(inputBody);
 forged.specialistCoverage.bindings.specialistInputs=forged.specialistInputs.fingerprint;
 const {fingerprint:oldCoverage,...coverageBody}=forged.specialistCoverage;forged.specialistCoverage.fingerprint=digest(coverageBody);
 forged.specialistObligations.bindings.specialistInputs=forged.specialistInputs.fingerprint;forged.specialistObligations.bindings.specialistCoverage=forged.specialistCoverage.fingerprint;
 const {fingerprint:oldObligations,...obligationBody}=forged.specialistObligations;forged.specialistObligations.fingerprint=digest(obligationBody);
 expect(()=>assembleAttributionExecution(next,manifest,forged)).toThrow('functionalAttributionExecutionPartitionMismatch');
 expect(session.prepareSpecialistCoverage().specialistCoverage.summary.rows).toBe(0);
 const bad={...result.reports,mainFileIndexEvidence:{...result.reports.mainFileIndexEvidence,records:[]}};
 expect(()=>buildSpecialistCoverage(next,manifest,result.specialistInputs,bad)).toThrow('functionalSpecialistCoverageReportMismatch');
 expect(JSON.stringify(report.summary)).not.toContain('Private target spell');
 const alternate={...doc,decisions:doc.decisions.map((d:any)=>({...d,disposition:'requireConsultation'}))};
 expect(session.prepareSpecialistCoverage(alternate).specialistCoverage.summary).toMatchObject({rows:1,structuralReportRows:0,verifierPendingRows:1});
 expect(session.prepareSpecialistObligations(alternate).specialistObligations.summary).toMatchObject({rows:1,obligations:4,structuralPendingRows:1});
 const {buildSpecialistObligations}=require('../../scripts/5etools/functional-specialist-obligations');
 expect(()=>buildSpecialistObligations(next,manifest,result.specialistInputs,result.reports,{...report,records:[]})).toThrow('functionalSpecialistObligationsCoverageMismatch');
});


test('verifies mechanical support shapes and complete collections without executing expressions',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {inspectMechanicalValue}=require('../../scripts/5etools/functional-mechanical-support-evidence');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),p='data/loot.json',q='data/monsterfeatures.json';
 const intervals=[{min:1,max:50,item:'Private fixture A'},{min:51,max:100,item:'Private fixture B'}],feature={name:'Fixture',example:'Fixture',effect:'Fixture',hp:'trait * 3',hasNumberParam:true};
 const base={...plan.rows[8],blob,rootArray:true,lane:'otherCollection',attribution:'unattributed',disposition:'sourcePending'};
 const extra=[...intervals.map((v,index)=>({...base,path:p,kind:'dragonMundaneItems',index,valueFingerprint:digest(v)})),{...base,path:q,kind:'monsterfeatures',index:0,valueFingerprint:digest(feature)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[p]:{dragonMundaneItems:intervals},[q]:{monsterfeatures:[feature]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),doc={...session.templates.neutral,decisions:session.templates.neutral.decisions.map((d:any)=>({...d,disposition:'requireMechanicalSupport',reviewer:'fixture',reason:'verify mechanical shape'}))};
 const result=session.prepareSpecialistCoverage(doc),report=result.reports.mechanicalSupportEvidence;
 expect(report.summary).toMatchObject({rows:3,shapeVerified:3,shapePending:0,collectionByStatus:{collectionStructureVerified:2},formulaEvaluations:0,consumerContractsEstablished:0});
 expect(report.records.find((r:any)=>r.shape==='creatureFeatureParameter')).toMatchObject({evidence:{formulaFields:['hp'],formulaExecution:'notExecuted'},runtimeEligible:false,executable:false});
 expect(result.specialistCoverage.summary).toMatchObject({rows:3,structuralReportRows:3,verifierPendingRows:0,semanticChecksEstablished:0});
 expect(inspectMechanicalValue('rollInterval',{min:10,max:2,item:'x'})).toBeNull();
 expect(inspectMechanicalValue('challengeRatingRow',{_cr:'1',pb:2,ac:13,hpMin:1,hpMax:6,attackBonus:3,dprMin:0,dprMax:1,saveDc:13})).toMatchObject({rating:'1',numericFields:8});
 expect(inspectMechanicalValue('linkedLootDeclaration',{FIX:{Fixture:['Table']}})).toMatchObject({sourceCount:1,itemCount:1,tableReferences:1,endpointsResolved:0});
 expect(inspectMechanicalValue('linkedLootDeclaration',{FIX:{Fixture:['Table','Table']}})).toBeNull();
 expect(JSON.stringify(report.summary)).not.toContain('Private fixture');
 data[p].dragonMundaneItems[0]={...intervals[0],max:40};
 expect(()=>session.prepareSpecialistCoverage(doc)).toThrow('functionalPendingMaterializationInputMismatch');
});


test('binds linked loot declarations to physical tables while missing variant readback stays pending',()=>{
 const {createAttributionDispositionSession}=require('../../scripts/5etools/functional-attribution-disposition');
 const {plan,inputs}=fixture(),blob='e'.repeat(40),p='data/magicvariants.json',q='data/loot.json';
 const declaration={FIX:{'Fixture Blade':['Fixture Table','Absent Table']}},table={name:'Fixture Table',source:'FIX',table:[{min:1,max:100,item:'Fixture'}]};
 const base={...plan.rows[8],blob,attribution:'unattributed'};
 const extra=[{...base,path:p,kind:'linkedLootTables',lane:'supportValue',valueFingerprint:digest(declaration)},{...plan.rows[4],path:q,blob,kind:'magicItems',lane:'otherCollection',disposition:'sourcePending',valueFingerprint:digest(table)}];
 const {fingerprint,...body}=plan,extended={...body,rows:[...body.rows,...extra]},next={...extended,fingerprint:digest(extended)};
 const manifest=assembleReviewConversion(next,[],stageImportV3,buildReferencePacks(next,inputs)).manifest;
 const data:Record<string,any>={[p]:{linkedLootTables:declaration},[q]:{magicItems:[table]},'data/reference-fixture.json':{_meta:{sources:['Fixture']}}};
 const main={commit:commits.main,files:new Map(Object.keys(data).map(p=>[p,p==='data/reference-fixture.json'?'d'.repeat(40):blob] as [string,string])),readJson:(p:string)=>data[p]};
 const session=createAttributionDispositionSession(next,manifest,{main}),doc={...session.templates.neutral,decisions:session.templates.neutral.decisions.map((d:any)=>({...d,disposition:'requireMechanicalSupport',reviewer:'fixture',reason:'verify loot declaration'}))};
 const prepared=session.prepareSpecialistObligations(doc),result=prepared.reports.mechanicalSupportEvidence;
 expect(prepared.specialistObligations.summary).toMatchObject({rows:1,obligations:4,linkedLootEdges:2,linkedLootPending:2,byObligation:{reconcileLinkedLootVariantOutputs:1}});
 expect(result.summary).toMatchObject({rows:1,shapeVerified:1,linkedLootEdges:2,linkedLootByStatus:{endpointEvidencePending:2},linkedLootItemByStatus:{readbackNotProvided:1},linkedLootTableByStatus:{physicalTableVerified:1,tableMissing:1},consumerContractsEstablished:0});
 expect(result.records[0].linkedLootEdges[0]).toMatchObject({tableStatus:'physicalTableVerified',itemStatus:'readbackNotProvided',tables:[{inputFingerprint:digest(table)}],runtimeEligible:false});
 expect(JSON.stringify(result.summary)).not.toContain('Fixture Blade');
 data[q].magicItems[0]={...table,name:'Tampered'};
 expect(()=>session.prepareSpecialistCoverage(doc)).toThrow('functionalMechanicalSupportLootTargetMismatch');
});


test('verifies restricted legacy suffix loot name against exact classic variant pair without establishing an alias',()=>{
 const {buildLinkedLootNameEvidence}=require('../../scripts/5etools/functional-linked-loot-name-evidence');
 const {plan}=fixture(),blob='e'.repeat(40),bp='data/items-base.json',tp='data/magicvariants.json';
 const b={name:'Fixture Armor',source:'PHB',edition:'classic',armor:true},t={name:'+1 Armor',edition:'classic',requires:[{armor:true}],inherits:{source:'DMG',namePrefix:'+1 '}};
 const base={...plan.rows[4],path:bp,kind:'baseitem',blob,sourceId:JSON.stringify(['main','PHB']),valueFingerprint:digest(b)},template={...plan.rows[4],path:tp,kind:'magicvariant',blob,sourceId:JSON.stringify(['main','DMG']),valueFingerprint:digest(t)};
 const {fingerprint,...body}=plan,extended={...body,rows:[base,template]},next={...extended,fingerprint:digest(extended)};
 const bc=JSON.stringify(['main',bp,'baseitem',0]),tc=JSON.stringify(['main',tp,'magicvariant',0]),output={id:'fixture',packId:'fixture-pack',fingerprint:digest('fixture-output')};
 const manifest={fingerprint:'fixture-manifest',ledger:[{coordinate:bc,inputFingerprint:base.valueFingerprint,sourceId:base.sourceId,status:'convertedReview',outputs:[]},{coordinate:tc,inputFingerprint:template.valueFingerprint,sourceId:template.sourceId,status:'partialReview',outputs:[output]}]};
 const record={template:tc,base:bc,templateFingerprint:template.valueFingerprint,baseFingerprint:base.valueFingerprint,hash:'%2B1%20fixture%20armor_dmg'.toLowerCase(),name:'+1 Fixture Armor',source:'DMG',baseName:b.name,baseSource:b.source,id:output.id,packId:output.packId,outputFingerprint:output.fingerprint,ledgerStatus:'partialReview'};
 const indexBody={bindings:{inputPlan:next.fingerprint,manifest:manifest.fingerprint},records:[record],reviewOnly:true},index={...indexBody,fingerprint:digest(indexBody)};
 const data:Record<string,any>={[bp]:{baseitem:[b]},[tp]:{magicvariant:[t]}},snapshot={commit:commits.main,files:new Map([[bp,blob],[tp,blob]]),readJson:(p:string)=>data[p]};
 const claim={source:'DMG',name:'Fixture Armor +1'},k=JSON.stringify([claim.source,claim.name]);
 const result=buildLinkedLootNameEvidence(next,manifest,snapshot,index,[claim,{source:'XDMG',name:claim.name}]);
 expect(result.size).toBe(1);
 expect(result.get(k)).toMatchObject({status:'prefixReviewOutputWitness',outputs:[{id:output.id}],aliasEstablished:false,runtimeEligible:false});
 expect(buildLinkedLootNameEvidence(next,manifest,snapshot,undefined,[claim]).size).toBe(0);
 expect(buildLinkedLootNameEvidence(next,manifest,snapshot,index,[{source:'DMG',name:'Fixture Armor +2'}]).size).toBe(0);
 data[bp].baseitem[0]={...b,edition:'one'};
 expect(()=>buildLinkedLootNameEvidence(next,manifest,snapshot,index,[claim])).toThrow('functionalLinkedLootNameTargetMismatch');
});
