const {digest}=require('../../scripts/5etools/integrated-review');
const {identity}=require('../../scripts/5etools/resolver');
const {buildRawDependencyReport}=require('../../scripts/5etools/functional-raw-dependencies');
function fixture(){
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)},file='data/spells/spells-fixture.json',blob='d'.repeat(40);
 const raw: {name:string;source:string;entries?:string[];_versions?:{name:string;source:string}[]}[]=[{name:'One',source:'PHB',entries:['{@spell Two|PHB}, {@spell Two}, {@spell Missing|PHB}, {@filter test|spells}']},{name:'Two',source:'PHB'},{name:'Missing',source:'PHB'}];
 const rows=raw.map((v,index)=>({origin:'main',path:file,blob,kind:'spell',index,rootArray:true,lane:'resolverEntity',disposition:index===2?'sourcePending':'included',valueFingerprint:digest(v)}));
 const body={schemaVersion:'dnd-upstream-functional-input-plan.v1',commits,executable:false,rows},plan={...body,fingerprint:digest(body)};
 const items=raw.slice(0,2).map((v,index)=>({id:'spell-'+index,kind:'spell',source:{rulesEra:'2014'},provenance:{origin:'5etools',entityKey:identity('spell',v),path:file,index,blob},payload:{mechanics:{upstreamSpell:JSON.parse(JSON.stringify(v))}}}));
 const pack={id:'pack',items},manifestBody={schemaVersion:'dnd-upstream-functional-conversion.v1',commits,bindings:{inputPlan:plan.fingerprint},runtimeEligible:false,counts:{exportedItems:items.length},files:[{packId:pack.id,items:items.length}],ledger:items.map(i=>({status:'convertedReview',outputs:[{id:i.id,packId:pack.id,fingerprint:digest(i)}]}))};
 const manifest={...manifestBody,fingerprint:digest(manifestBody)},snapshots={main:{commit:commits.main,files:new Map([[file,blob]]),readJson:()=>({spell:raw})}};
 return {plan,manifest,packs:[pack],snapshots,raw};
}
test('reviews raw tags against selected exact roots without default or unselected identity promotion',()=>{
 const {plan,manifest,packs,snapshots}=fixture(),r=buildRawDependencyReport(plan,manifest,packs,snapshots);
 expect(r.summary).toMatchObject({items:2,selectedRoots:2,indexedRoots:2,edges:4,resolvedIdentity:1,byStatus:{resolvedIdentity:1,defaultIdentityCandidate:1,missingSelectedRootIdentity:1,specialTagPending:1}});
 expect(r.edges.find((e:any)=>e.status==='resolvedIdentity')).toMatchObject({targetId:'spell-1',family:'inline'});
 expect(r).toMatchObject({complete:false,runtimeEligible:false,semanticClosure:'notEstablished'});
 expect(buildRawDependencyReport(plan,manifest,packs,snapshots)).toEqual(r);
});
test('fails closed when selected raw input changes',()=>{
 const {plan,manifest,packs,snapshots,raw}=fixture();
 raw[1].name='Changed';
 expect(()=>buildRawDependencyReport(plan,manifest,packs,snapshots)).toThrow('functionalRawDependencyInputMismatch');
});

test('rejects altered canonical items before evaluating raw snapshot identity',()=>{
 const {plan,manifest,packs,snapshots}=fixture();
 packs[0].items[1].payload.mechanics.upstreamSpell.name='Changed canonical payload';
 expect(()=>buildRawDependencyReport(plan,manifest,packs,snapshots)).toThrow('functionalTypedDependencyItemMismatch');
});

test('resolves only input-bound reference endpoints, with explicit defaults still candidates',()=>{
 const {plan,manifest,packs,snapshots}=fixture();
 const value={name:'Fixture Action',source:'PHB'},file='data/actions.json',blob='e'.repeat(40),sourceId=JSON.stringify(['main','PHB']);
 const descriptor={...plan.rows[0],path:file,blob,kind:'action',index:0,sourceId,valueFingerprint:digest(value)};
 const {fingerprint:pf,...pb}=plan,body={...pb,rows:[...pb.rows,descriptor]},extended={...body,fingerprint:digest(body)};
 const originalRead=snapshots.main.readJson;
 snapshots.main.files.set(file,blob);
 const snapshot={...snapshots.main,readJson:(p:string)=>p===file?{action:[value]}:originalRead()};
 const reference={id:'reference-action',sourceId,kind:'action',usage:'mechanicalReferencePending',activation:'review-required',mechanicallyExecutable:false,content:value,provenance:{origin:'main',path:file,kind:'action',index:0,blob,commit:plan.commits.main,inputFingerprint:digest(value)}};
 const rp={id:'reference-pack',records:[reference]};
 const item=packs[0].items[0];item.payload.mechanics.upstreamSpell.entries=['{@action Fixture Action|PHB} {@action Fixture Action}'];
 const {fingerprint:mf,...mb}=manifest;
 const ledger=[...mb.ledger.map((l:any)=>({...l,outputs:l.outputs.map((o:any)=>o.id===item.id?{...o,fingerprint:digest(item)}:o)})),{coordinate:JSON.stringify(['main',file,'action',0]),status:'mechanicalReferencePending',outputs:[],referenceOutput:{id:reference.id,packId:rp.id,usage:reference.usage,fingerprint:digest(reference)}}];
 const m={...mb,bindings:{inputPlan:extended.fingerprint},ledger},sealed={...m,fingerprint:digest(m)};
 const r=buildRawDependencyReport(extended,sealed,packs,{main:snapshot},[rp]);
 expect(r.summary).toMatchObject({referenceEndpoints:1,resolvedReferenceIdentity:1,defaultReferenceIdentityCandidate:1,resolvedIdentity:0});
 expect(r.edges[0]).toMatchObject({status:'resolvedReferenceIdentity',targetId:reference.id,targetUsage:'mechanicalReferencePending',targetEra:'unknown'});
 expect(r.edges[1]).toMatchObject({status:'defaultReferenceIdentityCandidate'});
 // The declared mechanical reference must exist in the supplied readback.
 // Missing bytes for a ledger-declared reference are an integrity failure,
 // not a legitimate outputless root.
 expect(()=>buildRawDependencyReport(extended,sealed,packs,{main:snapshot})).toThrow('functionalReferenceRuleCoverageMismatch');
 // An actually outputless root still has the original identity-preview
 // behavior. Change the ledger coherently rather than dropping a reference
 // that the sealed manifest says exists.
 const outputlessLedger=ledger.map((l:any)=>{
  if(l.coordinate!==JSON.stringify(['main',file,'action',0]))return l;
  const {referenceOutput,...rest}=l;
  return {...rest,status:'conversionPending'};
 });
 const outputless={...m,ledger:outputlessLedger};
 const missing=buildRawDependencyReport(extended,{...outputless,fingerprint:digest(outputless)},packs,{main:snapshot});
 expect(missing.summary.byStatus).toEqual({targetNotEmitted:2});
 expect(missing.summary.referenceRuleContext).toMatchObject({rows:0,fields:0,runtimeEligible:false});
 expect(r.summary.referenceRuleContext).toMatchObject({rows:1,supportedRows:1,fields:1,fieldPending:1,runtimeEligible:false});
 const tampered={...reference,content:{...value,name:'changed'}};
 expect(()=>buildRawDependencyReport(extended,sealed,packs,{main:snapshot},[{...rp,records:[tampered]}])).toThrow('functionalRawReferenceEndpointMismatch');
});

test('indexes an authorized emitted version separately from its parent identity',()=>{
 const {plan,manifest,packs,snapshots,raw}=fixture();
 const parent=packs[0].items[1],item=packs[0].items[0];
 item.payload.mechanics.upstreamSpell.entries=['{@spell Two|PHB} {@spell Two Revised|XPHB}'];
 const name='Two Revised',source='XPHB',spec={name,source},sourceId=JSON.stringify(['main',source]);
 const versionOrigin={parentKey:parent.provenance.entityKey,versionKey:identity('spell',spec),containerIndex:0,implementation:null,specFingerprint:digest(spec)};
 const version={...parent,id:'spell-version',name,source:{rulesEra:'2024'},provenance:{...parent.provenance,commit:plan.commits.main,sourceCode:source},metadata:{versionOrigin}};
 // Independently bind the root descriptor and emitted version ledger.
 const {fingerprint:pf,...pb}=plan;
 const descriptor={containerIndex:0,implementation:null,sourceId,name,disposition:'included',specFingerprint:digest(spec)};
 raw[1]={...raw[1],_versions:[spec]};
 const rows=pb.rows.map((r:any)=>r.index===1?{...r,valueFingerprint:digest(raw[1]),versions:[descriptor]}:r);
 const body={...pb,rows},extended={...body,fingerprint:digest(body)};
 const {fingerprint:mf,...mb}=manifest;
 const pack={...packs[0],items:[item,parent,version]};
 const ledger=pack.items.slice(0,2).map((i,index)=>({coordinate:JSON.stringify(['main',i.provenance.path,'spell',index]),status:'convertedReview',outputs:[{id:i.id,packId:pack.id,fingerprint:digest(i)},...(index===1?[{id:version.id,packId:pack.id,fingerprint:digest(version),versionOrigin,sourceId}]:[])],...(index===1?{versions:[{...descriptor,outputs:[version.id]}]}:{})}));
 const m={...mb,bindings:{inputPlan:extended.fingerprint},counts:{exportedItems:3},files:[{packId:pack.id,items:3}],ledger},sealed={...m,fingerprint:digest(m)};
 const result=buildRawDependencyReport(extended,sealed,[pack],snapshots);
 expect(result.summary).toMatchObject({versionEndpoints:1,resolvedVersionIdentity:1,versionParentIdentityPending:0});
 expect(result.edges.map((e:any)=>[e.status,e.targetId])).toEqual([['resolvedIdentity','spell-1'],['resolvedIdentity','spell-version']]);
 const stale={...m,ledger:ledger.map(l=>({...l,...(l.versions?{versions:l.versions.map(v=>({...v,outputs:[]}))}:{})}))};
 expect(()=>buildRawDependencyReport(extended,{...stale,fingerprint:digest(stale)},[pack],snapshots)).toThrow('functionalRawVersionEndpointMismatch');
});

test('indexes an explicitly unnamed Main subrace using the existing functional identity policy',()=>{
 const {selectedRootRecords}=require('../../scripts/5etools/functional-raw-dependencies');
 const file='data/races.json',blob='e'.repeat(40),commit='a'.repeat(40);
 const values=[{source:'PHB',raceName:'Fixture Race',raceSource:'PHB'},{name:'',source:'PHB',raceName:'Fixture Race',raceSource:'PHB'}];
 const rows=values.map((v,index)=>({origin:'main',path:file,blob,kind:'subrace',index,rootArray:true,lane:'resolverEntity',disposition:'included',valueFingerprint:digest(v)}));
 const plan={commits:{main:commit},rows},snapshots={main:{commit,files:new Map([[file,blob]]),readJson:()=>({subrace:values})}};
 const result=selectedRootRecords(plan,snapshots);
 expect(result).toMatchObject({selectedRoots:2,invalidIdentity:1,records:[{key:identity('subrace',values[0],{allowUnnamedSubrace:true})}]});
});

test('raw namespace routing uses explicit Main-only codes, never falls back across collisions or unknown codes',()=>{
 const {createRawNamespaceIndex}=require('../../scripts/5etools/functional-raw-dependencies');
 const row=(origin:string,source:string,disposition='included')=>({origin,sourceId:JSON.stringify([origin,source]),disposition});
 const plan={rows:[row('main','PHB'),row('main','COLLISION'),row('homebrew','collision','sourcePending'),row('homebrew','BREW'),{...row('main','PARENT'),versions:[{sourceId:JSON.stringify(['main','VERSION'])}]}]};
 const calls:string[]=[];
 const index=createRawNamespaceIndex(plan,{byId:new Map(),lookup:(origin:string,_kinds:string[],target:{source:string})=>{
  calls.push(origin+':'+target.source);
  return origin==='main'?{status:'resolvedIdentity',targetId:'main-fixture',targetEra:'2014'}:{status:'missingUpstreamIdentity'};
 }});
 const lookup=(source:string)=>index.lookup('homebrew',['spell'],{name:'Fixture',source});
 expect(lookup('PHB')).toMatchObject({status:'resolvedIdentity',targetOrigin:'main',namespaceBasis:'explicitMainOnlySource'});
 expect(lookup('VERSION')).toMatchObject({status:'resolvedIdentity',targetOrigin:'main'});
 expect(lookup('COLLISION')).toMatchObject({status:'namespaceCollisionPending'});
 expect(lookup('BREW')).toEqual({status:'missingUpstreamIdentity'});
 expect(lookup('UNSEEN')).toEqual({status:'missingUpstreamIdentity'});
 expect(calls).toEqual(['homebrew:PHB','main:PHB','homebrew:VERSION','main:VERSION','homebrew:BREW','homebrew:UNSEEN']);
 expect(index.lookup('main',['spell'],{name:'Fixture',source:'COLLISION'})).toMatchObject({status:'resolvedIdentity'});
});
test('raw readback resolves explicit Main references from Brew while retaining omitted source and collision gates',()=>{
 const {plan,manifest,packs,snapshots}=fixture();
 const file='brew.json',blob='e'.repeat(40),raw={name:'Brew',source:'BREW',entries:['{@spell Two|PHB} {@spell Two} {@spell Two|COLLIDE}']};
 const brewRow={...plan.rows[0],origin:'homebrew',path:file,blob,sourceId:JSON.stringify(['homebrew','BREW']),valueFingerprint:digest(raw)};
 const rows=[...plan.rows.map((r:any)=>({...r,sourceId:JSON.stringify(['main','PHB'])})),brewRow,{...brewRow,index:1,disposition:'sourcePending',sourceId:JSON.stringify(['homebrew','COLLIDE'])},{...plan.rows[0],index:3,disposition:'sourcePending',sourceId:JSON.stringify(['main','COLLIDE'])}];
 const {fingerprint:pf,...pb}=plan,pbody={...pb,rows},next={...pbody,fingerprint:digest(pbody)};
 const item={...packs[0].items[0],id:'brew-spell',provenance:{origin:'homebrew',entityKey:identity('spell',raw),path:file,index:0,blob},payload:{mechanics:{upstreamSpell:raw}}};
 const pack={...packs[0],items:[...packs[0].items,item]};
 const {fingerprint:mf,...mb}=manifest,m={...mb,bindings:{inputPlan:next.fingerprint},counts:{exportedItems:3},files:[{packId:pack.id,items:3}],ledger:[...mb.ledger,{status:'convertedReview',outputs:[{id:item.id,packId:pack.id,fingerprint:digest(item)}]}]};
 const report=buildRawDependencyReport(next,{...m,fingerprint:digest(m)},[pack],{...snapshots,homebrew:{commit:plan.commits.homebrew,files:new Map([[file,blob]]),readJson:()=>({spell:[raw]})}});
 const edges=report.edges.filter((e:any)=>e.fromId===item.id);
 expect(edges.map((e:any)=>e.status)).toEqual(['resolvedIdentity','namespaceDefaultPending','namespaceCollisionPending']);
 expect(edges[0]).toMatchObject({targetId:'spell-1',targetOrigin:'main',activation:'review-required'});
 expect(report.summary).toMatchObject({explicitMainNamespaceEdges:1,explicitMainNamespaceResolved:1});
 expect(report).toMatchObject({semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
});


test('readback distinguishes exact reference-only dependency endpoints from absent or incompatible canonical outputs',()=>{
 const {buildFileDependencyReadback}=require('../../scripts/5etools/functional-file-dependency-readback');
 const sourceId=JSON.stringify(['main','FIX']),file='data/fixture.json',blob='d'.repeat(40);
 const rows=['feat','itemProperty','spell','action'].map((kind,index)=>({origin:'main',path:file,kind,index,blob,sourceId,disposition:'included',valueFingerprint:'fp'+index}));
 const roots={records:rows.map(r=>({...r,key:JSON.stringify([r.kind,'fixture','fix'])}))};
 const coordinate=(r:any)=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
 const item=(r:any,era:string)=>({id:'item'+r.index,source:{rulesEra:era},provenance:{origin:'5etools',path:r.path,index:r.index,blob:r.blob,entityKey:r.key}});
 const direct=item(roots.records[0],'2014'),wrongEra=item(roots.records[2],'2024');
 const ref={...roots.records[1],id:'ref',usage:'definitionSupport'};
 const ledger=rows.map((r,index)=>({coordinate:coordinate(r),sourceId,inputFingerprint:r.valueFingerprint,outputs:index===0?[{id:direct.id}]:index===2?[{id:wrongEra.id}]:[],...(index===1?{referenceOutput:{id:ref.id}}:{})}));
 const edges=rows.map(r=>({field:'dependencies',kind:r.kind,source:'FIX',origin:'main',status:'mainSelectedScope',selectedOccurrences:1}));
 const consumer={id:'consumer',source:{rulesEra:'2014'},provenance:{origin:'homebrew',path:'brew.json'},metadata:{homebrewDependencyReview:{scopeStatus:'scopeReady',activation:'review-required',runtimeEligible:false,edges}}};
 const plan={commits:{},fingerprint:'plan',rows},manifest={fingerprint:'manifest',ledger};
 const report=buildFileDependencyReadback(plan,manifest,[direct,wrongEra,consumer],roots,[ref]);
 expect(report.summary).toMatchObject({consumerItems:1,groups:1,edges:4,byStatus:{directEndpointsReviewPending:1,referenceEndpointsReviewPending:1,outputOrEditionPending:2},targetOccurrences:{directOutput:1,definitionEvidence:1,editionReview:1,outputless:1},runtimeEligible:false});
 expect(report.groups[0].edges[1]).toMatchObject({status:'referenceEndpointsReviewPending',witnesses:[{referenceId:'ref',status:'definitionEvidence'}],runtimeEligible:false});
 expect(buildFileDependencyReadback(plan,manifest,[direct,wrongEra,consumer],roots,[]).summary.targetOccurrences).toMatchObject({outputless:2});
 expect(report).toMatchObject({semanticClosure:'notEstablished',complete:false,runtimeEligible:false,executable:false});
});

test('extracts exactly missing dependency roots as verified private repair inputs without promoting references',()=>{
 const {buildFileDependencyReadback}=require('../../scripts/5etools/functional-file-dependency-readback');
 const file='data/fixture.json',blob='d'.repeat(40),commit='a'.repeat(40),sourceId=JSON.stringify(['main','FIX']);
 const values=[{name:'Private fixture',source:'FIX'},{name:'Other fixture',source:'FIX'}];
 const rows=values.map((v,index)=>({origin:'main',path:file,kind:'spell',index,blob,rootArray:true,sourceId,disposition:'included',valueFingerprint:digest(v)}));
 const coord=(r:any)=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
 const roots={records:rows.map((r,index)=>({...r,key:identity('spell',values[index])}))};
 const ledger=rows.map((r,index)=>({coordinate:coord(r),sourceId,inputFingerprint:r.valueFingerprint,outputs:[],status:index===0?'conversionPending':'mechanicalReferencePending',diagnostics:index===0?['unknownSchool','unrecognizedPrivateDiagnostic']:[],...(index===1?{referenceOutput:{id:'ref'}}:{})}));
 const ref={...roots.records[1],id:'ref',usage:'mechanicalReferencePending'};
 const edge={field:'dependencies',kind:'spell',source:'FIX',origin:'main',status:'mainSelectedScope',selectedOccurrences:2};
 const consumer=(id:string)=>({id,source:{rulesEra:'2014'},provenance:{origin:'homebrew',path:'brew.json'},metadata:{homebrewDependencyReview:{scopeStatus:'scopeReady',activation:'review-required',runtimeEligible:false,edges:[edge]}}});
 const plan={commits:{main:commit},fingerprint:'plan',rows},manifest={fingerprint:'manifest',ledger},snapshots={main:{commit,files:new Map([[file,blob]]),readJson:()=>({spell:values})}};
 const report=buildFileDependencyReadback(plan,manifest,[consumer('one'),consumer('two')],roots,[ref],snapshots);
 expect(report.summary.repairInputs).toMatchObject({uniqueTargets:1,affectedConsumers:2,byKind:{spell:1},byOrigin:{main:1},byLedgerStatus:{conversionPending:1},byDiagnostic:{unknownSchool:1,other:1},runtimeEligible:false});
 expect(report.repairInputs.records).toEqual([expect.objectContaining({coordinate:coord(rows[0]),value:values[0],diagnostics:['unknownSchool','unrecognizedPrivateDiagnostic'],approval:false,runtimeEligible:false,executable:false})]);
 expect(report.repairInputs.records[0].consumers[0].consumerIds).toEqual(['one','two']);
 expect(JSON.stringify(report.summary)).not.toContain('Private fixture');
 expect(JSON.stringify(report.summary)).not.toContain('unrecognizedPrivateDiagnostic');
 expect(buildFileDependencyReadback(plan,manifest,[consumer('two'),consumer('one')],roots,[ref],snapshots)).toEqual(report);
 const changed=consumer('two');
 changed.metadata.homebrewDependencyReview.edges=[{...edge,selectedOccurrences:1}];
 expect(()=>buildFileDependencyReadback(plan,manifest,[consumer('one'),changed],roots,[ref],snapshots)).toThrow('functionalFileDependencyReadbackGroupMismatch');
 const other=consumer('two');other.metadata.homebrewDependencyReview.scopeStatus='scopePending';
 expect(()=>buildFileDependencyReadback(plan,manifest,[consumer('one'),other],roots,[ref],snapshots)).toThrow('functionalFileDependencyReadbackGroupMismatch');
 values[0].name='Changed';
 expect(()=>buildFileDependencyReadback(plan,manifest,[consumer('one')],roots,[ref],snapshots)).toThrow('functionalPendingMaterializationInputMismatch');
});

test('combined dependency readback builds the same reports without accepting supplied typed evidence',()=>{
 const {plan,manifest,packs,snapshots}=fixture();
 const {buildDependencyReadback}=require('../../scripts/5etools/functional-raw-dependencies');
 const {buildTypedDependencyReport}=require('../../scripts/5etools/functional-typed-dependencies');
 const phases:string[]=[];
 const combined=buildDependencyReadback(plan,manifest,packs,snapshots,[],{observePhase:(phase:string)=>phases.push(phase)});
 expect(phases).toEqual(['bindings','typedReport','rootAndReferenceEndpoints','versionAndNamespaceIndex','fileDependencies','rawEdges','alternativeAndRedirectSpells','rewardAndReferenceRules','qualifiedReferences','sealReport','completed']);
 expect(combined.typed).toEqual(buildTypedDependencyReport(manifest,packs));
 expect(combined.raw).toEqual(buildRawDependencyReport(plan,manifest,packs,snapshots));
 expect(combined.raw.typedDependencies).toBe(combined.typed.fingerprint);
 const edges=combined.raw.edges;
 expect(combined.raw.summary).toMatchObject({resolvedIdentity:edges.filter((e:any)=>e.status==='resolvedIdentity').length,resolvedReferenceIdentity:edges.filter((e:any)=>e.status==='resolvedReferenceIdentity').length,defaultReferenceIdentityCandidate:edges.filter((e:any)=>e.status==='defaultReferenceIdentityCandidate').length,crossEra:edges.filter((e:any)=>e.crossEra).length,explicitMainNamespaceEdges:edges.filter((e:any)=>e.namespaceBasis==='explicitMainOnlySource').length,explicitMainNamespaceResolved:edges.filter((e:any)=>e.namespaceBasis==='explicitMainOnlySource'&&['resolvedIdentity','resolvedReferenceIdentity'].includes(e.status)).length});
 packs[0].items[0].payload.mechanics.upstreamSpell.name='Tampered';
 expect(()=>buildDependencyReadback(plan,manifest,packs,snapshots)).toThrow('functionalTypedDependencyItemMismatch');
});
