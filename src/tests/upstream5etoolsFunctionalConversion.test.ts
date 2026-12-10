import {stageImportV3} from '../compendium/importV3Staging';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {createHash} from 'node:crypto';
const {digest}=require('../../scripts/5etools/integrated-review');
const {assembleReviewConversion,publicConversionSummary,writePrivateReviewConversion}=require('../../scripts/5etools/functional-convert');
const main='a'.repeat(40),homebrew='b'.repeat(40),blob='c'.repeat(40);
const source={id:'upstream:main:A',status:'needsReview',confidence:'importedNeedsReview',rulesEra:'2024',contentType:'official',precedenceScope:'official-dnd',publication:{precision:'day',date:'2024-09-17',year:2024,evidence:'fixture'}};
const makeItem=(index:number,id:string,code='A')=>({id,kind:'spell',name:'Fixture spell '+id,source:{...source,id:'upstream:main:'+code},identity:{canonicalKey:'spell:'+id,precedenceScope:'official-dnd'},precedence:{relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'fixture'},provenance:{origin:'5etools',repository:'fixture/repo',commit:main,blob,path:'data/spells/spells-a.json',entityKey:JSON.stringify(['spell',id,code]),index,sourceCode:code,resolverVersion:'fixture',lineage:[]},payload:{level:0,classes:['Wizard'],castingTime:{kind:'action',actionCost:'action'},damageFormula:'1d6',damageType:'fire'}});
const pack=(id:string,items:ReturnType<typeof makeItem>[],code='A')=>({templateVersion:'dnd-combat-import.v3',contractRevision:'canonical-v3.1',id,source:{...source,id:'upstream:main:'+code},metadata:{activation:'review-required'},items});
const row=(index:number,code:string,disposition:string,origin='main',lane='resolverEntity',kind='spell')=>({origin,path:'data/spells/spells-a.json',blob,kind,index,rootArray:true,lane,sourceId:JSON.stringify([origin,code]),disposition,valueFingerprint:'d'.repeat(64)});
function fixture(){
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',commits:{main,homebrew,application:'e'.repeat(40)},bindings:{corpus:'a',scope:'b'},scope:'privateConversionInputs',executable:false,rows:[row(0,'A','included'),row(1,'B','excluded'),row(2,'A','included'),row(3,'SECRET_BREW','included','homebrew'),row(4,'A','included','main','publicationSection','data')]};
 const plan={...body,fingerprint:digest(body)};
 const runs=[{stage:'a5.1',kinds:['spell'],result:{commit:main,activation:'review-required',diagnostics:[],packs:[pack('pack-a',[makeItem(0,'a')]),pack('pack-b',[makeItem(1,'b','B')],'B')]}}];
 return {plan,runs};
}
describe('functional conversion review packs',()=>{
 test('uses the real staging validator, filters sources and retains all selected dispositions',()=>{
  const {plan,runs}=fixture(),r=assembleReviewConversion(plan,runs,stageImportV3);
  expect(r.manifest.counts).toMatchObject({selected:4,excluded:1,convertedReview:1,conversionPending:1,homebrewPending:1,auxiliaryPending:1,emittedItems:1,exportedItems:1});
  expect(r.manifest.validation.status).toBe('stagingValid');
  expect(r.packs.map((p:any)=>p.id)).toEqual(['pack-a']);
  expect(r.manifest).toMatchObject({complete:false,runtimeEligible:false,executable:false});
  expect(JSON.stringify(publicConversionSummary(r.manifest))).not.toContain('SECRET_BREW');
  expect(assembleReviewConversion(plan,runs,stageImportV3).manifest).toEqual(r.manifest);
 });
 test('blocks all exports if selected joint staging fails and rejects coordinate/ID corruption',()=>{
  const {plan,runs}=fixture(),bad=runs[0].result.packs[0].items[0];
  const blocked=assembleReviewConversion(plan,runs,()=>({ok:false,issues:[{severity:'error',code:'fixture'}]}));
  expect(blocked.packs).toEqual([]);
  expect(blocked.manifest.counts).toMatchObject({validationBlocked:1,exportedItems:0});
  bad.provenance.blob='f'.repeat(40);
  expect(()=>assembleReviewConversion(plan,runs,stageImportV3)).toThrow('functionalConversionProvenanceMismatch');
  bad.provenance.blob=blob;runs[0].result.packs[0].items.push(bad);
  expect(()=>assembleReviewConversion(plan,runs,stageImportV3)).toThrow('functionalConversionDuplicateItem');
 });
 test('writes exact private bytes exclusively and never overwrites',()=>{
  const {plan,runs}=fixture(),r=assembleReviewConversion(plan,runs,stageImportV3);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-functional-')),out=path.join(dir,'review');
  try{
   writePrivateReviewConversion(r,out,process.cwd());
   const f=r.manifest.files[0],raw=fs.readFileSync(path.join(out,f.file));
   expect(createHash('sha256').update(raw).digest('hex')).toBe(f.sha256);
   expect(JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'))).toEqual(r.manifest);
   expect(()=>writePrivateReviewConversion(r,out,process.cwd())).toThrow();
   expect(()=>writePrivateReviewConversion(r,path.join(process.cwd(),'fixture-should-not-write'),process.cwd())).toThrow('functionalConversionOutputMustBeOutsideRepository');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 });
});

test('real CLI validator loader and rehearsal readback use aggregate-only evidence',()=>{
 const {loadStagingValidator}=require('../../scripts/5etools/functional-convert');
 const {summarizeRuns,summarizeLedger,verifyPrivateReadback}=require('../../scripts/5etools/functional-corpus-rehearsal');
 const {plan,runs}=fixture(),validate=loadStagingValidator(process.cwd()),r=assembleReviewConversion(plan,runs,validate);
 expect(r.manifest.validation.status).toBe('stagingValid');
 expect(summarizeRuns(runs)['a5.1']).toMatchObject({items:2,byKind:{spell:2}});
 const summary=summarizeLedger(r.manifest);
 expect(summary).toMatchObject({rows:5,byOrigin:{main:{convertedReview:1,excluded:1,conversionPending:1,auxiliaryPending:1},homebrew:{homebrewPending:1}}});
 expect(JSON.stringify(summary)).not.toContain('SECRET_BREW');
 expect(JSON.stringify(summary)).not.toContain('Fixture spell');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-rehearsal-')),out=path.join(dir,'review');
 try{
  writePrivateReviewConversion(r,out,process.cwd());
  expect(verifyPrivateReadback(out,r.manifest)).toEqual({files:2,items:1,references:0,hashesVerified:true});
  fs.appendFileSync(path.join(out,r.manifest.files[0].file),' ');
  expect(()=>verifyPrivateReadback(out,r.manifest)).toThrow('functionalRehearsalHashMismatch');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('routes partial diagnostics without treating assignment as conversion completion',()=>{
 const {plan,runs}=fixture();
 runs[0].result.diagnostics=[
  {source:'A',kind:'spell',path:'data/spells/spells-a.json',index:0,code:'alternativeSpellAccessPending'},
  {source:'A',kind:'spell',path:'data/spells/spells-a.json',index:0,code:'futureUnclassifiedDiagnostic'},
  {source:'A',kind:'spell',path:'data/spells/spells-a.json',index:0,code:'constructor'}
 ] as any;
 const r=assembleReviewConversion(plan,runs,stageImportV3);
 expect(r.manifest.counts).toMatchObject({partialReview:1,conversionPending:1,auxiliaryPending:1,homebrewPending:1});
 const partial=r.manifest.ledger.find((r:any)=>r.status==='partialReview');
 expect(partial.pendingWork).toEqual([{code:'alternativeSpellAccessPending',owner:'19C/19D'},{code:'constructor',owner:'19A'},{code:'futureUnclassifiedDiagnostic',owner:'19A'}]);
 expect(r.manifest.pendingReview).toEqual({auxiliaryEvidenceRecords:0,byOwner:{'19A':3,'19A.3':1,'19C/19D':1},complete:false});
 expect(r.manifest.complete).toBe(false);
 expect(r.manifest.runtimeEligible).toBe(false);
});

test('independent readback joins each output to the input plan and produces private actionable pending rows',()=>{
 const {verifyReviewDirectory}=require('../../scripts/5etools/functional-review-readback');
 const {plan,runs}=fixture(),r=assembleReviewConversion(plan,runs,stageImportV3);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-independent-')),out=path.join(dir,'review');
 const manifestPath=path.join(out,'manifest.json'),write=(m:any)=>{const {fingerprint:_,...body}=m;fs.writeFileSync(manifestPath,JSON.stringify({...body,fingerprint:digest(body)},null,2)+'\n');};
 try{
  writePrivateReviewConversion(r,out,process.cwd());
  const result=verifyReviewDirectory(out,plan,{expectedFingerprint:r.manifest.fingerprint});
  expect(result.summary).toMatchObject({items:1,references:0,inputBound:true,hashesVerified:true,pending:{pendingRows:3,unpreservedRows:3,auxiliaryPreserved:0}});
  expect(result.report.groups.find((g:any)=>g.status==='homebrewPending')).toMatchObject({sourceId:JSON.stringify(['homebrew','SECRET_BREW']),owner:'19A.3'});
  expect(JSON.stringify(result.summary)).not.toContain('SECRET_BREW');
  expect(result.report.undecidedOrExcluded).toEqual([expect.objectContaining({excluded:1})]);
  const forged=JSON.parse(JSON.stringify(r.manifest));forged.ledger.find((l:any)=>l.outputs.length).outputs[0].fingerprint='forged';
  write(forged);
  expect(()=>verifyReviewDirectory(out,plan)).toThrow('functionalReadbackItemMismatch');
  write(r.manifest);
  const extra=path.join(out,'extra.json');fs.writeFileSync(extra,'{}');
  expect(()=>verifyReviewDirectory(out,plan)).toThrow('functionalReadbackUnexpectedFile');fs.unlinkSync(extra);
  const packPath=path.join(out,r.manifest.files[0].file);fs.appendFileSync(packPath,' ');
  expect(()=>verifyReviewDirectory(out,plan)).toThrow('functionalReadbackHashMismatch');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('materializes a private incremental review package and reconstructs exact target bytes',()=>{
 const {createIncrementalPackage,applyIncrementalPackage,publicSummary}=require('../../scripts/5etools/functional-incremental-package');
 const {compareReviewDirectories}=require('../../scripts/5etools/functional-review-reproduction');
 const f=fixture(),beforeRuns=f.runs;
 beforeRuns[0].result.packs.push(pack('stable',[makeItem(2,'stable')]));
 const before=assembleReviewConversion(f.plan,beforeRuns,stageImportV3);
 const nextRuns=JSON.parse(JSON.stringify(beforeRuns));
 nextRuns[0].result.packs[0].id='replacement';
 nextRuns[0].result.packs[0].items[0].name='Changed fixture spell';
 const after=assembleReviewConversion(f.plan,nextRuns,stageImportV3);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-incremental-package-')),base=path.join(dir,'base'),target=path.join(dir,'target'),update=path.join(dir,'update'),out=path.join(dir,'out'),root=process.cwd();
 try{
  writePrivateReviewConversion(before,base,root);writePrivateReviewConversion(after,target,root);
  const contract=createIncrementalPackage(f.plan,base,f.plan,target,update,root);
  expect(contract.summary).toEqual({reuse:1,rebind:0,payload:1,removed:1,targetFiles:2});
  expect(contract).toMatchObject({runtimeEligible:false,executable:false,semanticClosure:'notEstablished'});
  expect(fs.readdirSync(update)).toHaveLength(3);
  expect(JSON.stringify(publicSummary(contract))).not.toContain('replacement');
  expect(applyIncrementalPackage(f.plan,base,f.plan,update,out,root)).toMatchObject({manifestFingerprint:after.manifest.fingerprint,hashesVerified:true,inputBound:true});
  expect(compareReviewDirectories(target,out,f.plan).identicalBytes).toBe(true);
  expect(fs.readFileSync(path.join(base,'manifest.json'),'utf8')).toBe(JSON.stringify(before.manifest,null,2)+'\n');
  expect(()=>applyIncrementalPackage(f.plan,base,f.plan,update,out,root)).toThrow();
  expect(()=>createIncrementalPackage(f.plan,base,f.plan,target,path.join(base,'nested'),root)).toThrow('functionalIncrementalPackageOutputOverlapsInput');
  expect(()=>createIncrementalPackage(f.plan,base,f.plan,target,path.join(root,'forbidden-update'),root)).toThrow('functionalIncrementalPackageOutputMustBeOutsideRepository');
  const payload=contract.files.find((v:any)=>v.operation==='payload').file;
  fs.appendFileSync(path.join(update,payload),' ');
  const bad=path.join(dir,'bad');
  expect(()=>applyIncrementalPackage(f.plan,base,f.plan,update,bad,root)).toThrow('functionalIncrementalPackageHashMismatch');
  expect(fs.existsSync(bad)).toBe(false);
  fs.copyFileSync(path.join(target,payload),path.join(update,payload));
  fs.writeFileSync(path.join(update,'unexpected.json'),'{}');
  expect(()=>applyIncrementalPackage(f.plan,base,f.plan,update,bad,root)).toThrow('functionalIncrementalPackageUnexpectedFile');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('binds typed and raw impact to both independently verified builds and rejects resealed impact tampering',()=>{
 const {createIncrementalPackage,applyIncrementalPackage}=require('../../scripts/5etools/functional-incremental-package');
 const {compareReviewDirectories}=require('../../scripts/5etools/functional-review-reproduction');
 function build(changed:boolean){
  const f=fixture(),file=f.plan.rows[0].path;
  const raw=[{name:'a',source:'A',entries:[changed?'{@spell stable|A} {@spell Missing|A}':'{@spell stable|A}']},{name:'b',source:'B'},{name:'stable',source:'A'}];
  const brewRaw=[null,null,null,{name:'Brew',source:'SECRET_BREW'}];
  const {fingerprint,...body}=f.plan;
  const rows=body.rows.map(r=>r.lane==='resolverEntity'?{...r,valueFingerprint:digest(r.origin==='main'?raw[r.index]:brewRaw[r.index])}:r);
  const pb={...body,rows},plan={...pb,fingerprint:digest(pb)};
  const item=makeItem(0,'a');
  // Main spells preserve the parsed entries under upstreamSpell, the
  // canonical field consumed by inlineEdges (not the Brew raw-copy field).
  Object.assign(item.payload,{mechanics:{upstreamSpell:{entries:raw[0].entries}}});
  f.runs[0].result.packs[0]=pack('pack-a',[item,makeItem(2,'stable')]);
  const result=assembleReviewConversion(plan,f.runs,stageImportV3);
  const snapshots={main:{commit:main,files:new Map([[file,blob]]),readJson:()=>({spell:raw})},homebrew:{commit:homebrew,files:new Map([[file,blob]]),readJson:()=>({spell:brewRaw})}};
  return {plan,result,snapshots};
 }
 const a=build(false),b=build(true),options={beforeSnapshots:a.snapshots,afterSnapshots:b.snapshots};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-incremental-impact-')),base=path.join(dir,'base'),target=path.join(dir,'target'),update=path.join(dir,'update'),out=path.join(dir,'out'),bad=path.join(dir,'bad'),root=process.cwd();
 try{
  writePrivateReviewConversion(a.result,base,root);writePrivateReviewConversion(b.result,target,root);
  expect(()=>createIncrementalPackage(a.plan,base,b.plan,target,update,root,{beforeSnapshots:a.snapshots})).toThrow('functionalIncrementalPackageRawPairRequired');
  const contract=createIncrementalPackage(a.plan,base,b.plan,target,update,root,options);
  expect(contract).toMatchObject({schemaVersion:'dnd-upstream-incremental-review-package.v3',impact:{rawVerification:'snapshotBound',typed:{summary:{canonicalOutputChanges:1}},raw:{summary:{changedOutputs:1,changedObservationSources:1,observationLocations:{added:1,unchanged:1}}}}});
  expect(()=>applyIncrementalPackage(a.plan,base,b.plan,update,out,root)).toThrow('functionalIncrementalPackageRawPairRequired');
  const applied=applyIncrementalPackage(a.plan,base,b.plan,update,out,root,options);
  expect(applied).toMatchObject({impactVerified:true,impact:contract.impact,manifestFingerprint:b.result.manifest.fingerprint});
  expect(compareReviewDirectories(target,out,b.plan,{snapshots:b.snapshots}).identicalBytes).toBe(true);
  const forged=JSON.parse(JSON.stringify(contract));forged.impact.typed.summary.canonicalOutputChanges=999;
  const {fingerprint:old,...forgedBody}=forged;
  fs.writeFileSync(path.join(update,'update.json'),JSON.stringify({...forgedBody,fingerprint:digest(forgedBody)}));
  expect(()=>applyIncrementalPackage(a.plan,base,b.plan,update,bad,root,options)).toThrow('functionalIncrementalPackageImpactMismatch');
  expect(fs.existsSync(bad)).toBe(false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('incremental rehearsal compares exact file sets and bytes independently of package metadata',()=>{
 const {equalReviewBytes}=require('../../scripts/5etools/functional-incremental-rehearsal');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dnd-incremental-byte-')),a=path.join(dir,'a'),b=path.join(dir,'b');
 try{
  fs.mkdirSync(a);fs.mkdirSync(b);
  const file='pack-'+'a'.repeat(64)+'.v3.json';
  for(const p of [a,b]){
   fs.writeFileSync(path.join(p,'manifest.json'),'{}');
   fs.writeFileSync(path.join(p,file),'[]');
  }
  expect(equalReviewBytes(a,b)).toEqual({files:2,bytes:4,identicalBytes:true});
  fs.appendFileSync(path.join(b,file),' ');
  expect(()=>equalReviewBytes(a,b)).toThrow('functionalIncrementalRehearsalByteMismatch');
  fs.unlinkSync(path.join(b,file));
  expect(()=>equalReviewBytes(a,b)).toThrow('functionalIncrementalRehearsalFileSetMismatch');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('unqualified diagnostic cannot contaminate another collection at the same index',()=>{
 const {plan,runs}=fixture(),{fingerprint,...body}=plan;
 const rows=[...body.rows,row(0,'A','included','main','otherCollection','spellFluff')];
 const expanded={...body,rows,fingerprint:digest({...body,rows})};
 runs[0].result.diagnostics=[{source:'A',path:'data/spells/spells-a.json',index:0,code:'fixtureDiagnostic'}] as any;
 const result=assembleReviewConversion(expanded,runs,stageImportV3);
 expect(result.manifest.ledger.find((l:any)=>JSON.parse(l.coordinate)[2]==='spellFluff').diagnostics).toEqual([]);
 expect(result.manifest.ledger.find((l:any)=>l.status==='partialReview').diagnostics).toEqual(['fixtureDiagnostic']);
});
test('contract backlog accounts for each physical row and distinct diagnostic work; no implicit resolution',()=>{
 const {plan,runs}=fixture();
 const {buildContractWorkQueue,compareContractWorkQueues}=require('../../scripts/5etools/functional-contract-work-queue');
 runs[0].result.diagnostics=[{source:'A',kind:'spell',path:'data/spells/spells-a.json',index:0,code:'alternativeSpellAccessPending'},{source:'A',kind:'spell',path:'data/spells/spells-a.json',index:0,code:'constructor'}] as any;
 const result=assembleReviewConversion(plan,runs,stageImportV3);
 const queue=buildContractWorkQueue(plan,result.manifest);
 expect(queue.summary).toMatchObject({physicalRows:1,obligations:2,packages:2,byAction:{spellAccessAndChoice:1,conversionDiagnostic:1},semanticClosureEstablished:0});
 expect(JSON.stringify(queue.summary)).not.toContain('SECRET_BREW');
 expect(compareContractWorkQueues(queue,queue).summary).toEqual({unchangedPending:1,semanticClosureEstablished:0});
 runs[0].result.diagnostics=[];
 const after=buildContractWorkQueue(plan,assembleReviewConversion(plan,runs,stageImportV3).manifest);
 expect(compareContractWorkQueues(queue,after).summary).toEqual({noLongerInQueueRequiresProof:1,semanticClosureEstablished:0});
 expect(()=>buildContractWorkQueue(plan,{...result.manifest,fingerprint:'stale'})).toThrow('functionalContractWorkBindingMismatch');
});
