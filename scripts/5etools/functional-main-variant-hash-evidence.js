'use strict';
// Conservative identity-only subset of pinned Renderer.item specific variants.
// Never expands mechanics or executes upstream code. A generated candidate
// has two raw witnesses; it is not itself a physical root.
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const scalar=x=>x===null||['string','number','boolean'].includes(typeof x);
const flatSelector=x=>rec(x)&&Object.entries(x).every(([k,v])=>!['__proto__','constructor','prototype'].includes(k)&&(scalar(v)||Array.isArray(v)&&v.every(scalar)));
const clean=x=>rec(x)&&!['_copy','_versions','_mod','_templates'].some(k=>Object.hasOwn(x,k));
const validEdition=x=>x==null||x==='classic'||x==='one';
const editionMatches=(base,variant)=>base===variant||(base==null&&variant==null)||base==null||(base==='one'&&variant==null);
const matchesValue=(actual,expected)=>{
 const values=Array.isArray(actual)?actual:[actual],wanted=Array.isArray(expected)?expected:[expected];
 return values.some(v=>wanted.includes(v));
};
const matchesSelector=(base,selector,every)=>Object.entries(selector)[every?'every':'some'](([k,v])=>matchesValue(Object.hasOwn(base,k)?base[k]:undefined,v));
function specificVariantIdentity(base,variant){
 if(!clean(base)||!clean(variant)||!text(base.name)||!text(base.source)||base.packContents||!text(variant.name)||!rec(variant.inherits))return null;
 const h=variant.inherits;
 if(!text(h.source)||Object.hasOwn(h,'name')||Object.hasOwn(h,'requires')||Object.hasOwn(h,'excludes')||Object.hasOwn(h,'_copy'))return null;
 if(['namePrefix','nameSuffix','nameRemove'].some(k=>Object.hasOwn(h,k)&&typeof h[k]!=='string'))return null;
 // Generic variant preprocessing inherits the edition when explicitly declared.
 const edition=Object.hasOwn(h,'edition')?h.edition:variant.edition;
 if(!validEdition(base.edition)||!validEdition(edition)||!editionMatches(base.edition,edition))return null;
 if(!Array.isArray(variant.requires)||!variant.requires.length||!variant.requires.every(flatSelector)||variant.excludes!=null&&!flatSelector(variant.excludes))return null;
 if(!variant.requires.some(req=>matchesSelector(base,req,true))||variant.excludes&&matchesSelector(base,variant.excludes,false))return null;
 // Empty removal string is outside the identity-only subset.
 if(h.nameRemove==='')return null;
 const name=(h.namePrefix||'')+(h.nameRemove?base.name.split(h.nameRemove).join(''):base.name)+(h.nameSuffix||'');
 return text(name)?{name,source:h.source}:null;
}
module.exports={specificVariantIdentity};
