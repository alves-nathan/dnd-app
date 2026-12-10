'use strict';
// Closed vocabulary for public aggregate diagnostics. Never include upstream
// values, arbitrary property names, regexes, error messages or coordinates.
const modes=new Set('remove appendStr replaceName replaceTxt prependArr appendArr replaceArr replaceOrAppendArr appendIfNotExistsArr insertArr removeArr renameArr calculateProp scalarAddProp scalarMultProp setProp prefixSuffixStringProp addSenses addSaves addSkills addAllSaves addAllSkills addSpells replaceSpells removeSpells maxSize scalarMultXp scalarAddHit scalarAddDc'.split(' '));
const fields=new Set('root wildcard ac hp speed size type alignment cr str dex con int wis cha save skill passive senses languages resist immune vulnerable conditionImmune action bonus reaction trait legendary mythic variant spellcasting actionHeader bonusHeader reactionHeader legendaryHeader mythicHeader environment legendaryGroup name shortName entries other'.split(' '));
const shapes=new Set(['missing','null','array','object','string','number','boolean','other','notApplicable']);
const selectors=new Set(['none','wildcard','index','literal','regex','object','other']);
const codes=new Set('unsupportedMod unsupportedModMode unsupportedModPath unsupportedModSelector invalidModTarget missingModTarget unsupportedTextReplacement unsupportedTextStructure unsupportedDynamicMod dynamicValuePending dynamicAbilityPending dynamicProficiencyPending dynamicSizePending dynamicNamePending unsafeProperty'.split(' '));
const own=(o,k)=>o!==null&&typeof o==='object'&&Object.hasOwn(o,k);
const choice=(set,v)=>typeof v==='string'&&set.has(v)?v:'other';
const patterns=new Set(['literal','boundary','alternation','prefixCapture','anchoredCapture','otherRegex','invalid']);
const replacements=new Set(['literal','capture','tag','captureAndTag','invalid']);
const flags=new Set(['default','ignoreCase','other']);
const tagModes=new Set(['preserve','insensitive','other']);
function describeText(mod){
 const p=mod.replace,w=mod.with;
 const pattern=typeof p!=='string'||!p.trim()?'invalid':
  /^\^\(.+\.\*.+\$\)$/.test(p)?'anchoredCapture':
  /^\\b.+\\b$/.test(p)?'boundary':
  /^\(\^\| \)/.test(p)?'prefixCapture':
  /^\([^()]+\|[^()]+\)/.test(p)?'alternation':
  /[\\^$.*+?()[\]{}|]/.test(p)?'otherRegex':'literal';
 const replacement=typeof w!=='string'?'invalid':w.includes('{@')?(w.includes('$')?'captureAndTag':'tag'):w.includes('$')?'capture':'literal';
 return {pattern,replacement,flags:mod.flags===undefined||mod.flags===''?'default':mod.flags==='i'?'ignoreCase':'other',
  tagMode:mod.tagInsensitive===true?'insensitive':mod.tagInsensitive===false||mod.tagInsensitive===undefined?'preserve':'other'};
}
function safeTextDiagnostic(d){
 if(!d||typeof d!=='object')return null;
 return {pattern:choice(patterns,d.pattern),replacement:choice(replacements,d.replacement),flags:choice(flags,d.flags),tagMode:choice(tagModes,d.tagMode)};
}
function describeModifier(entity,prop,mod){
 const field=prop==='_'?'root':prop==='*'?'wildcard':choice(fields,prop.split('.')[0]);
 const value=field==='root'||field==='wildcard'?undefined:own(entity,prop.split('.')[0])?entity[prop.split('.')[0]]:undefined;
 const shape=field==='root'||field==='wildcard'?'notApplicable':value===undefined?'missing':value===null?'null':Array.isArray(value)?'array':choice(shapes,typeof value);
 const selector=own(mod,'replace')?mod.replace:own(mod,'prop')?mod.prop:undefined;
 return {mode:choice(modes,mod==='remove'?'remove':mod?.mode),field,shape,
  selector:selector===undefined?'none':selector==='*'?'wildcard':typeof selector==='string'?'literal':own(selector,'regex')?'regex':own(selector,'index')?'index':selector!==null&&typeof selector==='object'?'object':'other',...(mod?.mode==='replaceTxt'?{text:describeText(mod)}:{})};
}
function safeModifierDiagnostic(d){
 if(!d||typeof d!=='object')return null;
 const text=safeTextDiagnostic(d.text);
 return {mode:choice(modes,d.mode),field:choice(fields,d.field),shape:choice(shapes,d.shape),selector:choice(selectors,d.selector),...(text?{text}:{})};
}
function modifierDiagnosticKey(code,d){
 const safe=safeModifierDiagnostic(d);
 if(!safe)return null;
 return [choice(codes,code),safe.mode,safe.field,safe.shape,safe.selector].join(':');
}
function textDiagnosticKey(code,d){
 const safe=safeModifierDiagnostic(d);
 if(code!=='unsupportedTextReplacement'||safe?.mode!=='replaceTxt'||!safe.text)return null;
 return [safe.field,safe.text.pattern,safe.text.replacement,safe.text.flags,safe.text.tagMode].join(':');
}
module.exports={describeModifier,safeModifierDiagnostic,modifierDiagnosticKey,textDiagnosticKey};
