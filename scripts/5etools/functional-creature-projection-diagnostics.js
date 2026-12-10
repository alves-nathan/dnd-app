'use strict';
// Shape-only diagnostics for the remaining exceptional creature projections.
// Never retain any raw text, numeric value, source, identity or coordinate.
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const sizes=new Set(['T','S','M','L','H','G']);
const abilities=['str','dex','con','int','wis','cha'];
const categories=new Set('missing null emptyArray arrayContainsText arrayContainsObject arrayContainsNumber arrayContainsVariableSize arrayContainsUnknownSize arrayContainsInvalid mixedArray string number boolean specialObject object other'.split(' '));
const shape=v=>v===undefined?'missing':v===null?'null':rec(v)?typeof v.special==='string'?'specialObject':'object':typeof v==='string'?'string':typeof v==='number'?'number':typeof v==='boolean'?'boolean':'other';
function describeProjection(code,entity){
 if(code==='invalidAbilityScore'){
  // Report the first unsupported ability shape, matching converter order.
  for(const key of abilities){
   if(!Object.hasOwn(entity,key))continue;
   const v=entity[key];
   if(Number.isInteger(v)&&v>=1&&v<=30)continue;
   if(rec(v)&&Object.keys(v).length===1&&typeof v.special==='string'&&v.special.trim())continue;
   return {field:'abilityScore',category:Array.isArray(v)?(v.length?'arrayContainsInvalid':'emptyArray'):shape(v)};
  }
  return null;
 }
 const field=code==='invalidAC'?'ac':code==='unsupportedSize'?'size':code==='invalidHP'?'hp':code==='invalidSpeed'?'speed':null;
 if(!field)return null;
 const v=entity[field];
 let category;
 if(!Array.isArray(v))category=shape(v);
 else if(!v.length)category='emptyArray';
 else if(field==='size'){
  if(v.every(x=>typeof x==='string'&&(sizes.has(x)||x==='V'))&&v.includes('V'))category='arrayContainsVariableSize';
  else if(v.every(x=>typeof x==='string'))category='arrayContainsUnknownSize';
  else if(v.every(rec))category='arrayContainsObject';
  else category='arrayContainsInvalid';
 }else{
  const kinds=new Set(v.map(shape));
  if(kinds.size>1)category='mixedArray';
  else if(kinds.has('string'))category='arrayContainsText';
  else if(kinds.has('object')||kinds.has('specialObject'))category='arrayContainsObject';
  else if(kinds.has('number'))category='arrayContainsNumber';
  else category='arrayContainsInvalid';
 }
 return {field,category};
}
function safeProjectionDiagnostic(d){
 if(!rec(d)||!['ac','size','hp','speed','abilityScore'].includes(d.field))return null;
 return {field:d.field,category:categories.has(d.category)?d.category:'other'};
}
function projectionDiagnosticKey(code,d){
 const safe=safeProjectionDiagnostic(d);
 if(!safe||!(code==='invalidAC'&&safe.field==='ac'||code==='unsupportedSize'&&safe.field==='size'||code==='invalidHP'&&safe.field==='hp'||code==='invalidSpeed'&&safe.field==='speed'||code==='invalidAbilityScore'&&safe.field==='abilityScore'))return null;
 return [code,safe.field,safe.category].join(':');
}
module.exports={describeProjection,safeProjectionDiagnostic,projectionDiagnosticKey};
