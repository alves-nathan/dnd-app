'use strict';
// Fixed diagnostic vocabulary for already-blocked mechanical scalars.
// Never emit raw values, infer missing mechanics or coerce types.
function scalarShape(e,key){
 if(!Object.hasOwn(e,key))return 'Missing';
 const v=e[key];
 if(v===null)return 'Null';
 if(Array.isArray(v))return 'Array';
 if(typeof v==='object')return 'Object';
 if(typeof v==='string')return v.trim()?'String':'BlankString';
 if(typeof v!=='number')return 'NonNumber';
 if(!Number.isFinite(v))return 'NonFinite';
 if(v<0)return 'Negative';
 if(key==='ac')return v===0?'Zero':'PositiveCategoryOrInheritanceUnresolved';
 if(!Number.isInteger(v))return 'Fractional';
 return v>9?'AboveMaximum':'Other';
}
function mechanicalScalarDiagnostic(e,code){
 if(code==='armorACUnresolved')return 'homebrewArmorACShape'+scalarShape(e,'ac');
 if(code==='invalidSpellLevel')return 'homebrewSpellLevelShape'+scalarShape(e,'level');
 return undefined;
}
module.exports={mechanicalScalarDiagnostic};
