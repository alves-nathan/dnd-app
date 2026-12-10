const {buildVariantCandidates,verifyVariantOutput,createVariantBaseIndex}=require('../../scripts/5etools/functional-homebrew-variants');
const {identity}=require('../../scripts/5etools/resolver');
const {digest}=require('../../scripts/5etools/integrated-review');
const coord=(r:any)=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
function fixture(base:any,endpointMetadata:any={},lineage:string[]=[]){
 const template={name:'Fixture Template',source:'FIX',type:'GV',requires:[{weapon:true}],inherits:{source:'FIX',rarity:'rare',namePrefix:'Magic ',entries:['Fixture.']}};
 const origin='homebrew',path='fixture.json',blob='blob',commit='commit';
 const mk=(kind:string,entity:any,index:number)=>({origin,path,kind,index,blob,key:identity(kind,entity),id:JSON.stringify([origin,identity(kind,entity)]),entity});
 const raw=mk('magicvariant',template,0),br=mk('baseitem',base,0);
 const row=(r:any)=>({...r,disposition:'included',valueFingerprint:digest(r.entity),sourceId:JSON.stringify([origin,r.entity.source]),homebrewReview:{rulesEra:'2014'}});
 const tr=row(raw),brow=row(br),rows=new Map([[coord(tr),tr],[coord(brow),brow]]);
 const endpoint={id:'base-id',kind:'weapon',source:{rulesEra:'2014'},provenance:{origin,path,blob,commit,index:0,entityKey:br.key,lineage},metadata:endpointMetadata,payload:{mechanics:{upstreamItem:base}}};
 const scope={nodes:new Map([[path,{status:'scopeReady',edges:[]}]]),mainCodes:new Set(),brewCodes:new Set(['fix'])};
 const run=()=>buildVariantCandidates({raw,template,row:tr,records:[br],rows,frequency:new Map([[br.id,1]]),scope,baseIndex:createVariantBaseIndex([br],[endpoint]),commits:{homebrew:commit}});
 return {run,raw,tr,rows,endpoint,commit};
}
const weapon={name:'Fixture Base',source:'FIX',weapon:true,type:'M',weaponCategory:'martial',dmg1:'1d8',dmgType:'S',value:100};
test.each([{...weapon,mundane:true},{...weapon,rarity:'unknown'}])('recovers a directly emitted mundane base without rewriting its identity',base=>{
 const f=fixture(base),r=f.run();
 expect(r.diagnostics).toEqual([]);
 expect(r.candidates).toHaveLength(1);
 const c=r.candidates[0];
 expect(c.expanded).toMatchObject({name:'Magic Fixture Base',rarity:'rare'});
 expect(c.evidence.base.classificationEvidence).toBe('rarity' in base&&base.rarity==='unknown'?'typedUnknownMundane':'explicitMundane');
 const item={id:c.id,name:c.expanded.name,provenance:{entityKey:f.raw.key},metadata:{homebrewVariantReview:c.evidence,variantTemplateKey:f.raw.key,variantBase:{name:base.name,source:base.source}},payload:{mechanics:{upstreamItem:c.expanded}}};
 expect(verifyVariantOutput(f.tr,item,f.rows,{homebrew:f.commit})).toBe(true);
 const forged=JSON.parse(JSON.stringify(item));forged.metadata.homebrewVariantReview.base.classificationEvidence='explicitNone';
 expect(verifyVariantOutput(f.tr,forged,f.rows,{homebrew:f.commit})).toBe(false);
});
test('does not recover ambiguous rarity, magic evidence, or derived endpoints',()=>{
 for(const base of [{...weapon,rarity:'unknown (magic)'},{...weapon,rarity:'unknown',magic:true},{...weapon,rarity:'unknown',reqAttune:true},{...weapon,rarity:'unknown',armor:true},{...weapon}]){
  const r=fixture(base).run();expect(r.candidates).toHaveLength(0);expect(r.diagnostics).toContain('homebrewVariantBasePending');
 }
 const r=fixture({...weapon,rarity:'unknown'}, {},['parent']).run();
 expect(r.candidates).toHaveLength(0);expect(r.diagnostics).toContain('homebrewVariantBaseEndpointPending');
});
export {};
