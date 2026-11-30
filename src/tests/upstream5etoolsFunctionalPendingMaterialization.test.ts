
const {digest}=require('../../scripts/5etools/integrated-review');
const {materializePending}=require('../../scripts/5etools/functional-pending-materialization');
const {createHash}=require('node:crypto');
const seal=(body:Record<string,unknown>)=>({...body,fingerprint:digest(body)});
test('materializes only selected outputless observations and binds every record',()=>{
 const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
 const path='spell/fixture.json',blob='d'.repeat(40),sourceId=JSON.stringify(['homebrew','FIX']);
 const values=[{name:'Unresolved',source:'FIX',entries:['Synthetic fixture.']},{name:'Represented'},{name:'Excluded'}];
 const rows=values.map((v,index)=>({origin:'homebrew',path,blob,kind:'spell',index,rootArray:true,lane:'resolverEntity',attribution:'explicitRecord',sourceId,disposition:index===2?'excluded':'included',valueFingerprint:digest(v)}));
 const plan=seal({schemaVersion:'dnd-upstream-functional-input-plan.v1',scope:'privateConversionInputs',executable:false,commits,rows});
 const ledger=rows.map((r,index)=>({coordinate:JSON.stringify([r.origin,r.path,r.kind,r.index]),sourceId,inputFingerprint:r.valueFingerprint,lane:r.lane,status:index===2?'excluded':'homebrewPending',outputs:[],...(index===1?{referenceOutput:{id:'existing'}}:{})}));
 const manifest=seal({schemaVersion:'dnd-upstream-functional-conversion.v1',commits,bindings:{inputPlan:plan.fingerprint},executable:false,runtimeEligible:false,ledger});
 const reconciliation=seal({schemaVersion:'dnd-upstream-identity-reconciliation.v1',commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},approval:false,executable:false,rows:[]});
 const snapshots={homebrew:{commit:commits.homebrew,files:new Map([[path,blob]]),readJson:()=>({spell:values})}};
 const lines:string[]=[];
 const summary=materializePending(plan,manifest,snapshots,reconciliation,(line:string)=>lines.push(line));
 expect(summary).toMatchObject({rows:1,byStatus:{homebrewPending:1},byOrigin:{homebrew:1},exactWithReviewOutput:0,runtimeEligible:false});
 expect(lines).toHaveLength(3);
 expect(JSON.parse(lines[0])).toMatchObject({type:'header',approval:false,executable:false});
 expect(JSON.parse(lines[1])).toMatchObject({type:'record',value:values[0],inputFingerprint:rows[0].valueFingerprint,status:'homebrewPending'});
 expect(JSON.parse(lines[2])).toEqual({type:'footer',summary});
 expect(summary.sha256).toBe(createHash('sha256').update(lines.slice(0,-1).join('')).digest('hex'));
 expect(materializePending(plan,manifest,snapshots,reconciliation)).toEqual(summary);
 values[0]={...values[0],name:'Tampered'};
 expect(()=>materializePending(plan,manifest,snapshots,reconciliation)).toThrow('functionalPendingMaterializationInputMismatch');
});
export {};
