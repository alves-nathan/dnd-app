'use strict';
// Only direct, same-file, same-source, same-era Homebrew subclass reuse.
// Preserve the original physical owner and an explicit raw declaration;
// this is review evidence, never a direct progression grant.
const {digest}=require('./integrated-review');
const {identity,makeResolver}=require('./resolver');
const {featureTarget}=makeResolver([]);
const basis='explicitHomebrewSameClassReference';
const marker='explicitCrossOwnerGrantPending';
const raw=i=>i?.payload?.mechanics?.upstreamClassRecord;
const uidOf=v=>typeof v==='string'?v:v?.subclassFeature;
const clone=v=>JSON.parse(JSON.stringify(v));
function qualified(uid,key){
 if(typeof uid!=='string')return false;
 const p=uid.split('|').map(s=>s.trim());
 if(p.length<6||p.length>8||p.slice(0,6).some(s=>!s)||!Number.isInteger(Number(p[5]))||Number(p[5])<1||Number(p[5])>20)return false;
 try{return identity('subclassFeature',featureTarget('subclassFeature',uid))===key;}catch{return false;}
}
function direct(i,kind){
 const p=i?.provenance,e=raw(i);
 if(!p||p.origin!=='homebrew'||!e||!Array.isArray(p.lineage)||p.lineage.length!==0||
   ['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k))||i.metadata?.versionOrigin||e.source!==p.sourceCode)return false;
 try{return identity(kind,e)===p.entityKey;}catch{return false;}
}
function candidate(recipient,owner,feature,value,level){
 if(!direct(recipient,'subclass')||!direct(owner,'subclass')||!direct(feature,'subclassFeature')||
   recipient.kind!=='subclass'||owner.kind!=='subclass'||feature.kind!=='feature'||recipient.id===owner.id||
   !recipient.payload.classId||recipient.payload.classId!==owner.payload.classId||feature.payload.classId!==owner.payload.classId||
   feature.payload.subclassId!==owner.id||feature.payload.sourceType!=='subclassFeature'||feature.payload.levelGained!==level||
   !Number.isInteger(level)||level<1||level>20||!['2014','2024'].includes(recipient.source.rulesEra))return null;
 for(const i of [owner,feature]){
  if(i.source.rulesEra!==recipient.source.rulesEra||i.source.id!==recipient.source.id||
    i.provenance.path!==recipient.provenance.path||i.provenance.blob!==recipient.provenance.blob||
    i.provenance.commit!==recipient.provenance.commit||i.provenance.sourceCode!==recipient.provenance.sourceCode)return null;
 }
 const uid=uidOf(value),key=feature.provenance.entityKey;
 if(!qualified(uid,key)||!Array.isArray(raw(owner).subclassFeatures)||!raw(owner).subclassFeatures.some(v=>qualified(uidOf(v),key)))return null;
 return {ownerId:owner.id,featureId:feature.id,ownerKey:owner.provenance.entityKey,featureKey:key,
  declaringOwnerId:recipient.id,declaringOwnerKey:recipient.provenance.entityKey,basis,status:'explicitCrossOwnerGrantReviewPending',uid,level,raw:clone(value)};
}
function verified(recipient,owner,feature,g){
 const expected=candidate(recipient,owner,feature,g?.raw,g?.level);
 return !!expected&&digest(expected)===digest(g)&&
  owner.payload.featureIds?.includes(feature.id)&&owner.payload.progression?.some(l=>l.level===g.level&&l.featureIds?.includes(feature.id))&&
  !recipient.payload.featureIds?.includes(feature.id)&&!recipient.payload.progression?.some(l=>l.featureIds?.includes(feature.id));
}
// Account for every raw subclass declaration, even if both the marker and
// cross-owner array were removed. Never treat a retained reference as a grant.
function verifyHomebrewSubclassGrantProjection(i,items){
 if(i.provenance?.origin!=='homebrew'||i.kind!=='subclass')return true;
 const m=i.payload?.mechanics,values=raw(i)?.subclassFeatures,links=m?.featureGrantReferences,grants=m?.explicitCrossOwnerFeatureGrantReferences;
 if(!Array.isArray(values)||!Array.isArray(links)||grants!==undefined&&(!Array.isArray(grants)||!grants.length)||m?.inheritedFeatureGrantReferences!==undefined)return false;
 if(!!grants!==!!i.metadata?.reviewCodes?.includes(marker))return false;
 const remaining=new Map();
 for(const v of values){const k=digest(v);remaining.set(k,(remaining.get(k)||0)+1);}
 for(const g of [...links,...(grants??[])]){
  if(!g||g.raw===undefined||g.uid!==uidOf(g.raw))return false;
  const k=digest(g.raw),n=remaining.get(k)||0;if(!n)return false;remaining.set(k,n-1);
 }
 if([...remaining.values()].some(n=>n!==0))return false;
 for(const l of links){
  const target=items.get(l.featureId);
  if(!target||target.kind!=='feature'||target.payload.classId!==i.payload.classId||target.payload.subclassId!==i.id||target.payload.levelGained!==l.level||
    !i.payload.featureIds?.includes(target.id)||!i.payload.progression?.some(p=>p.level===l.level&&p.featureIds?.includes(target.id)))return false;
  try{if(identity('subclassFeature',featureTarget('subclassFeature',l.uid))!==target.provenance.entityKey)return false;}catch{return false;}
 }
 return (grants??[]).every(g=>verified(i,items.get(g.ownerId),items.get(g.featureId),g));
}
module.exports={basis,marker,candidate,verified,verifyHomebrewSubclassGrantProjection};
