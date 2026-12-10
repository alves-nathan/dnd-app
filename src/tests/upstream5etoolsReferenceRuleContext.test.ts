const {digest}=require('../../scripts/5etools/integrated-review');
const {buildReferenceRuleContext,projectFields}=require('../../scripts/5etools/functional-reference-rule-context');
test('action timings and facility fields keep unknown mechanics pending',()=>{
 const action=projectFields('action',{time:[{number:1,unit:'reaction'},'Varies',{number:1,unit:'custom'}],fromVariant:'Some rule'},()=>({}));
 expect(action.map((x:any)=>x.status)).toEqual(['literalVerified','fieldPending','fieldPending','fieldPending']);
 const facility=projectFields('facility',{facilityType:'special',level:5,space:['roomy'],orders:['craft'],hirelings:[{exact:1},{min:2,space:'vast'},{exact:1,min:2}],prerequisite:[{membership:['Guild']}]},()=>({}));
 expect(facility.map((x:any)=>x.status)).toEqual(['literalVerified','literalVerified','literalVerified','literalVerified','literalVerified','literalVerified','fieldPending','fieldPending']);
});
test('private field lookup separates literal declarations, defaults and authorization',()=>{
 const raw={name:'Boon',source:'FIX',type:'Demonic',signatureSpells:{entry:'{@spell Light|PHB}, {@spell Light}'},abilityEntry:'Uninterpreted'};
 const row={origin:'main',path:'data/cultsboons.json',kind:'boon',index:0,disposition:'included',valueFingerprint:digest(raw)},coordinate=JSON.stringify(['main',row.path,row.kind,0]);
 const ref={id:'boon',kind:'boon',usage:'mechanicalReferencePending',provenance:row,content:raw};
 const plan={fingerprint:'plan',rows:[row]},manifest={fingerprint:'manifest',ledger:[{coordinate,status:'mechanicalReferencePending',referenceOutput:{id:ref.id,packId:'pack',fingerprint:digest(ref)}}]};
 const s=buildReferenceRuleContext(plan,manifest,{lookup:()=>({status:'resolvedIdentity',targetId:'spell',targetEra:'2014'})},[{...row,id:ref.id}],[{id:'pack',records:[ref]}]);
 expect(s.prepared.summary).toMatchObject({rows:1,supportedRows:1,fields:4,literalVerified:1,identityVerified:1,defaultCandidate:1,fieldPending:1});
 const f=s.prepared.owners[0].fields.find((x:any)=>x.status==='identityVerified');
 const q={schemaVersion:'dnd-upstream-reference-rule-request.v1',contextFingerprint:s.prepared.fingerprint,ownerId:ref.id,path:f.path,rulesEra:'2014'};
 const review={fieldFingerprint:f.fingerprint,rulesEra:'2014',scope:'literalFieldLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
 expect(s.evaluate(q).reason).toBe('editionReviewPending');
 expect(s.evaluate({...q,review})).toMatchObject({status:'contextSatisfied',grantAuthorized:false,eligibilityAuthorized:false,writeAuthorized:false});
 expect(s.evaluate({...q,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
 expect(()=>s.evaluate({...q,review:{...review,fieldFingerprint:'stale'}})).toThrow('functionalReferenceRuleReviewMismatch');
 expect(s.evaluate({...q,path:s.prepared.owners[0].fields.find((x:any)=>x.status==='defaultCandidate').path}).reason).toBe('fieldEvidencePending');
 expect(()=>buildReferenceRuleContext(plan,manifest,{},[],[])).toThrow('functionalReferenceRuleCoverageMismatch');
});


test('hazard and vehicle projections separate finite numeric facts from complex mechanics',()=>{
 const trap=projectFields('trap',{trapHazType:'MECH',rating:[{tier:2,threat:'deadly'},{tier:5,threat:'deadly'}],initiative:3,duration:[{type:'instant'},{type:'special',condition:'when stopped'}],trigger:['some text']},()=>({}));
 expect(trap.map((x:any)=>[x.path,x.status])).toEqual([['/trapHazType','literalVerified'],['/rating/0','literalVerified'],['/rating/1','fieldPending'],['/initiative','literalVerified'],['/duration/0','literalVerified'],['/duration/1','fieldPending'],['/trigger','fieldPending']]);
 const vehicle=projectFields('vehicle',{vehicleType:'SHIP',terrain:['sea'],capCrew:4,capCargo:'equipment',speed:{swim:30},pace:{fly:{number:30}},hull:{ac:15,hp:100,dt:10,acFrom:['wood']},action:['some action']},()=>({}));
 expect(vehicle.find((x:any)=>x.path==='/speed').status).toBe('literalVerified');
 expect(vehicle.find((x:any)=>x.path==='/pace').status).toBe('fieldPending');
 expect(vehicle.find((x:any)=>x.path==='/hull/acFrom').status).toBe('fieldPending');
 expect(vehicle.find((x:any)=>x.path==='/capCargo').status).toBe('fieldPending');
 expect(vehicle.find((x:any)=>x.path==='/hull/dt').projection.value).toBe(10);
 expect(vehicle.every((x:any)=>x.mechanicalEffectAuthorized===false)).toBe(true);
 const status=projectFields('status',{entries:[{entries:['{@condition Blinded|PHB} and {@spell Light}']}]},(tag:string)=>({status:tag==='condition'?'resolvedIdentity':'defaultIdentityCandidate'}));
 expect(status.map((x:any)=>x.status)).toEqual(['fieldPending','identityVerified','defaultCandidate']);
 expect(status[1].path).toBe('/entries/0/entries/0@0');
 expect(projectFields('vehicleUpgrade',{upgradeType:['SHP:H','unknown'],entries:['text']},()=>({})).map((x:any)=>x.status)).toEqual(['literalVerified','fieldPending','fieldPending']);
});


test('remaining reference families retain literal facts and never evaluate expressions',()=>{
 const vehicle=projectFields('vehicle',{vehicleType:'SHIP',weapon:[{name:'Ballista',ac:15,hp:50,crew:2,action:{number:1},entries:['text']}]},()=>({}));
 expect(vehicle.find((x:any)=>x.path==='/weapon/0/crew').projection.value).toBe(2);
 expect(vehicle.find((x:any)=>x.path==='/weapon/0/action').status).toBe('fieldPending');
 const psionic=projectFields('psionic',{type:'D',order:'Awakened',modes:[{name:'Mode',cost:{min:1,max:7},concentration:{duration:1,unit:'hr'},submodes:[{name:'Child',cost:{min:3,max:2}}]}]},()=>({}));
 expect(psionic.find((x:any)=>x.path==='/modes/0/cost').status).toBe('literalVerified');
 expect(psionic.find((x:any)=>x.path==='/modes/0/submodes/0/cost').status).toBe('fieldPending');
 const table=[{min:1,max:2,result:'A'},{min:3,max:6,result:'B'}];
 const encounter=projectFields('encounter',{tables:[{diceExpression:'d6',table},{diceExpression:'d6',table:[...table,{min:3,max:3,result:'overlap'}]},{diceExpression:'d4+d4',table}]},()=>({}));
 expect(encounter.find((x:any)=>x.path==='/tables/0/table').projection.intervals).toMatchObject({sides:6,coverage:'completeDisjoint',randomRollAuthorized:false});
 expect(encounter.find((x:any)=>x.path==='/tables/1/table').status).toBe('fieldPending');
 expect(encounter.find((x:any)=>x.path==='/tables/2/table').status).toBe('fieldPending');
 const template=projectFields('itemEntry',{entriesTemplate:['{{item.resist}} {{getFullImmRes item.resist}}']},()=>({}));
 expect(template.map((x:any)=>x.status)).toEqual(['fieldPending','literalVerified','fieldPending']);
 expect(template[1].projection.interpolationAuthorized).toBe(false);
 expect(projectFields('object',{objectType:'GEN',hp:{special:'variable'},ac:12},()=>({})).map((x:any)=>x.status)).toEqual(['literalVerified','literalVerified','fieldPending']);
});


test('creature construction retains unexecuted placeholders and mod operations',()=>{
 const trait=projectFields('makebrewCreatureTrait',{entries:['<$short_name$> has <$damage_avg__5+str$> and <$custom$>']},()=>({}));
 expect(trait.map((x:any)=>x.status)).toEqual(['fieldPending','literalVerified','literalVerified','fieldPending']);
 expect(trait[1].projection.interpolationAuthorized).toBe(false);
 const template=projectFields('monsterTemplate',{apply:{_root:{size:['M'],speed:{fly:50},type:{type:'humanoid'}},_mod:{trait:{mode:'appendArr',items:['text']}}}},()=>({}));
 expect(template.find((x:any)=>x.path==='/apply/_mod/trait').status).toBe('fieldPending');
 expect(template.find((x:any)=>x.path==='/apply/_mod/trait/mode').projection.value).toBe('appendArr');
});
test('percentile loot requires complete coverage, coin expressions remain nonexecutable',()=>{
 const table=[{min:1,max:50,coins:{gp:'2d6*100'}},{min:51,max:100,coins:{gp:'2d6+1'}}];
 const rows=projectFields('individual',{crMin:0,crMax:4,table},()=>({}));
 expect(rows.find((x:any)=>x.path==='/table').projection.intervals.sides).toBe(100);
 expect(rows.find((x:any)=>x.path==='/table/0/coins/gp').projection.dice).toEqual({count:2,sides:6,multiplier:100});
 expect(rows.find((x:any)=>x.path==='/table/1/coins/gp').status).toBe('fieldPending');
 expect(projectFields('individual',{table:[{min:1,max:99}]},()=>({}))[0].status).toBe('fieldPending');
});
test('interval lookup uses the same edition review gate for encounter and percentile loot',()=>{
 const bindings={inputPlan:'plan',manifest:'manifest'};
 const fixtures=[
  {kind:'encounter',path:'data/encounters.json',raw:{tables:[{diceExpression:'d6',table:[{min:1,max:3,result:'A'},{min:4,max:6,result:'B'}]}]},field:'/tables/0/table',sides:6},
  {kind:'individual',path:'data/loot.json',raw:{table:[{min:1,max:50,coins:{gp:'2d6'}},{min:51,max:100,coins:{sp:'1d6'}}]},field:'/table',sides:100}
 ];
 for(const f of fixtures){
  const row={origin:'main',path:f.path,kind:f.kind,index:0,disposition:'included',valueFingerprint:digest(f.raw)},coordinate=JSON.stringify(['main',row.path,row.kind,0]);
  const ref={id:'ref',kind:f.kind,usage:'mechanicalReferencePending',provenance:row,content:f.raw};
  const plan={fingerprint:bindings.inputPlan,rows:[row]},manifest={fingerprint:bindings.manifest,ledger:[{coordinate,status:'mechanicalReferencePending',referenceOutput:{id:ref.id,packId:'pack',fingerprint:digest(ref)}}]};
  const session=buildReferenceRuleContext(plan,manifest,{},[{...row,id:ref.id}],[{id:'pack',records:[ref]}]);
  const field=session.prepared.owners[0].fields.find((x:any)=>x.path===f.field);
  const request={schemaVersion:'dnd-upstream-reference-interval-request.v1',contextFingerprint:session.prepared.fingerprint,ownerId:ref.id,path:f.field,rulesEra:'2014',roll:f.sides};
  const review={fieldFingerprint:field.fingerprint,rulesEra:'2014',scope:'literalFieldLookupOnly',compatible:true,reviewer:'fixture',reason:'fixture',ruleReference:'fixture'};
  expect(session.evaluateInterval(request).reason).toBe('editionReviewPending');
  expect(session.evaluateInterval({...request,review:{...review,compatible:false}}).reason).toBe('editionDeclined');
  expect(session.evaluateInterval({...request,review})).toMatchObject({status:'contextSatisfied',result:{ordinal:1,roll:f.sides},randomRollAuthorized:false,inventoryWriteAuthorized:false});
  expect(session.evaluateInterval({...request,review,roll:f.sides+1}).reason).toBe('rollOutOfRange');
  expect(()=>session.evaluateInterval({...request,review:{...review,fieldFingerprint:'stale'}})).toThrow('functionalReferenceRuleReviewMismatch');
 }
});
export {};
