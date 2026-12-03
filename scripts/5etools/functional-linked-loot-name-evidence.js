'use strict';
// Exact legacy suffix vs current prefix evidence for DMG armor/shield.
// No generic name normalization, alias registration, edition equivalence,
// or upstream code execution. Only a unique pair with readback can witness.
const {digest}=require('./integrated-review');
const {specificVariantIdentity}=require('./functional-main-variant-hash-evidence');
const {bindVariantOutputs}=require('./functional-main-variant-output-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const coordinate=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const key=(s,n)=>JSON.stringify([s,n]);
function buildLinkedLootNameEvidence(plan,manifest,snapshot,variantOutputs,claims){
 const result=new Map();
 if(!variantOutputs)return result;
 const bind=bindVariantOutputs(plan,manifest,variantOutputs);
 const rows=new Map(plan.rows.filter(r=>r.origin==='main').map(r=>[coordinate(r),r])),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l]));
 function read(path,kind){
  const blob=snapshot.files.get(path);
  if(!blob)return [];
  const raw=snapshot.readJson(path)?.[kind];
  if(!Array.isArray(raw))return [];
  return raw.flatMap((value,index)=>{
   const k=JSON.stringify(['main',path,kind,index]),r=rows.get(k),l=ledger.get(k);
   if(!r)return [];
   assert(r.blob===blob&&r.rootArray===true&&r.valueFingerprint===digest(value)&&l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalLinkedLootNameTargetMismatch');
   return [{value,witness:{coordinate:k,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status}}];
  });
 }
 const bases=read('data/items-base.json','baseitem'),templates=read('data/magicvariants.json','magicvariant'),wanted=new Set(claims.map(c=>key(c.source,c.name))),pairs=new Map();
 for(const {value:t,witness:template} of templates){
  const h=t?.inherits,match=/^\+([123]) (Armor|Shield \(\*\))$/.exec(t?.name||'');
  if(!match||h?.source!=='DMG'||h.namePrefix!==('+'+match[1]+' ')||h.nameSuffix!==undefined||h.nameRemove!==undefined||(h.edition??t.edition)!=='classic'||template.sourceId!==JSON.stringify(['main','DMG']))continue;
  for(const {value:b,witness:base} of bases){
   if(b?.source!=='PHB'||b.edition!=='classic'||base.sourceId!==JSON.stringify(['main','PHB']))continue;
   if(match[2]==='Armor'?b.armor!==true:b.type!=='S')continue;
   const legacy=b.name+' +'+match[1],k=key('DMG',legacy);
   if(!wanted.has(k))continue;
   const identity=specificVariantIdentity(b,t);
   if(!identity||identity.source!=='DMG'||identity.name!==('+'+match[1]+' '+b.name))continue;
   const pair={template,base,name:identity.name,source:identity.source,baseName:b.name,baseSource:b.source};
   const hash=[identity.name,identity.source].map(x=>encodeURIComponent(x.toLowerCase()).toLowerCase()).join('_');
   const outputs=bind(pair,hash);
   const list=pairs.get(k)||[];list.push({pair,outputs});pairs.set(k,list);
  }
 }
 for(const [k,list] of pairs){
  const outputs=list.flatMap(x=>x.outputs),status=list.length!==1?'prefixPairAmbiguous':outputs.length===1?'prefixReviewOutputWitness':outputs.length?'prefixOutputAmbiguous':'prefixOutputMissing';
  result.set(k,{status,pairs:list.map(x=>x.pair),outputs:outputs.map(o=>({id:o.id,packId:o.packId,outputFingerprint:o.outputFingerprint})),aliasEstablished:false,semanticClosure:'notEstablished',runtimeEligible:false});
 }
 return result;
}
module.exports={buildLinkedLootNameEvidence};
