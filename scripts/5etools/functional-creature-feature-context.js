'use strict';
// Closed, reviewed arithmetic vocabulary. No upstream code execution or general JS parser.
// Values are per-feature deltas against explicit caller inputs, not a CR calculator.
const {digest}=require('./integrated-review');
const {inspectMechanicalValue}=require('./functional-mechanical-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const seal=b=>({...b,fingerprint:digest(b)});
const sealed=v=>{const {fingerprint,...body}=v;return digest(body)===fingerprint;};
const fields=['ac','hp','dpr','attackBonus'];
const parameters=['hp','hpActual','expectedCr','trait'];
const constant=value=>({kind:'constant',value});
const parameter=name=>({kind:'parameter',name});
const multiply=(left,right)=>({kind:'multiply',left,right});
const band=(min,max,result)=>({min,max,result});
const crBands=(...bands)=>({kind:'crBands',bands,fallback:constant(0)});
const trait=parameter('trait'),hp=parameter('hp');
function tokens(source){
 if(typeof source!=='string'||source.length>512)return null;
 const out=[];let i=0;
 while(i<source.length){
  const space=/^\s+/.exec(source.slice(i));
  if(space){i+=space[0].length;continue;}
  const match=/^(?:[A-Za-z_][A-Za-z_0-9]*|\d+(?:\.\d+)?|>=|<=|&&|[().*?:])/.exec(source.slice(i));
  if(!match)return null;
  out.push(match[0]);i+=match[0].length;
 }
 return out.join(' ');
}
// Each reviewed form has an explicit allowed field and a typed expression.
// Whitespace is accepted only between lexical tokens, never within identifiers/numbers.
const forms=new Map();
function form(source,allowed,expression){forms.set(tokens(source),{allowed,expression});}
form('1',['ac','attackBonus'],constant(1));
form('2',['ac','dpr'],constant(2));
form('4',['ac','attackBonus'],constant(4));
form('trait',['dpr'],trait);
form('hp',['hp'],hp);
form('hpActual * 0.33',['dpr'],multiply(parameter('hpActual'),constant(0.33)));
form('Math.floor((expectedCr <= 10) ? hp * 0.25 : 0)',['hp'],{kind:'floor',operand:crBands(band(0,10,multiply(hp,constant(0.25))))});
form('((expectedCr >= 0 && expectedCr <= 4) ? 10*trait : ((expectedCr >= 5 && expectedCr <= 10) ? 20*trait : ((expectedCr >= 11) ? 30*trait : 0)))',['hp'],crBands(band(0,4,multiply(constant(10),trait)),band(5,10,multiply(constant(20),trait)),band(11,30,multiply(constant(30),trait))));
form('trait*3',['hp'],multiply(trait,constant(3)));
form('((expectedCr >= 0 && expectedCr <= 4) ? 7 : ((expectedCr >= 5 && expectedCr <= 10) ? 14 : ((expectedCr >= 11 && expectedCr <= 16) ? 21 : ((expectedCr >= 17) ? 28 : 0))))',['hp'],crBands(band(0,4,constant(7)),band(5,10,constant(14)),band(11,16,constant(21)),band(17,30,constant(28))));
function parseCreatureFeatureExpression(field,source){
 const entry=forms.get(tokens(source));
 return entry?.allowed.includes(field)?JSON.parse(JSON.stringify(entry.expression)):null;
}
function required(node,set=new Set()){
 switch(node.kind){
  case 'parameter':set.add(node.name);break;
  case 'multiply':required(node.left,set);required(node.right,set);break;
  case 'floor':required(node.operand,set);break;
  case 'crBands':set.add('expectedCr');for(const b of node.bands)required(b.result,set);required(node.fallback,set);break;
 }
 return set;
}
function calculate(node,p){
 switch(node.kind){
  case 'constant':return node.value;
  case 'parameter':return p[node.name];
  case 'multiply':return calculate(node.left,p)*calculate(node.right,p);
  case 'floor':return Math.floor(calculate(node.operand,p));
  case 'crBands':return calculate(node.bands.find(b=>p.expectedCr>=b.min&&p.expectedCr<=b.max)?.result??node.fallback,p);
  default:throw Error('functionalCreatureFeatureExpressionInvalid');
 }
}
function createCreatureFeatureSession(inputs,evidence){
 const inf=inputs.fingerprint,ef=evidence.fingerprint;
 assert(inputs.schemaVersion==='dnd-upstream-functional-attribution-specialist-inputs.v1'&&sealed(inputs)&&inputs.approval===false&&inputs.runtimeEligible===false&&evidence.schemaVersion==='dnd-upstream-functional-mechanical-support-evidence.v1'&&sealed(evidence)&&evidence.bindings.specialistInputs===inf&&evidence.bindings.inputPlan===inputs.bindings.inputPlan&&evidence.bindings.manifest===inputs.bindings.manifest&&digest(evidence.commits)===digest(inputs.commits)&&evidence.approval===false&&evidence.runtimeEligible===false,'functionalCreatureFeatureBindingMismatch');
 const shape='creatureFeatureParameter',category='creatureFeatureParameterSupport',path='data/monsterfeatures.json',kind='monsterfeatures';
 const raw=new Map(),features=new Map();
 for(const item of inputs.items.filter(i=>i.route==='mechanicalSupport'&&i.category===category)){
  assert(sealed(item),'functionalCreatureFeatureBindingMismatch');
  for(const row of item.records){assert(!raw.has(row.coordinate),'functionalCreatureFeatureDuplicateInput');raw.set(row.coordinate,{item,row});}
 }
 const collections=evidence.collections.filter(c=>c.shape===shape);
 assert(collections.length<=1,'functionalCreatureFeatureCoverageMismatch');
 const collection=collections[0];
 if(collection?.status==='collectionStructureVerified'){
  const rows=evidence.records.filter(r=>r.shape===shape);
  assert(rows.length===collection.expectedRows&&rows.length===collection.observedRows&&rows.length===raw.size&&rows.length>0,'functionalCreatureFeatureCoverageMismatch');
  const indexes=new Set(),names=new Set();
  for(const r of rows){
   const entry=raw.get(r.coordinate),p=entry?.row;
   assert(p&&r.category===category&&r.workId===entry.item.workId&&r.workFingerprint===entry.item.fingerprint&&p.origin==='main'&&p.path===path&&p.kind===kind&&Number.isSafeInteger(p.index)&&p.index>=0&&p.index<rows.length&&p.coordinate===JSON.stringify(['main',path,kind,p.index])&&p.inputFingerprint===r.inputFingerprint&&digest(p.value)===p.inputFingerprint&&r.status==='structuralShapeVerified'&&digest(inspectMechanicalValue(shape,p.value))===digest(r.evidence),'functionalCreatureFeatureRowMismatch');
   assert(!indexes.has(p.index)&&!names.has(p.value.name)&&!features.has(p.coordinate),'functionalCreatureFeatureCoverageMismatch');
   indexes.add(p.index);names.add(p.value.name);
   const expressions={},unsupported=[],needed=new Set();
   for(const field of fields.filter(f=>Object.hasOwn(p.value,f))){
    const ast=parseCreatureFeatureExpression(field,p.value[field]);
    if(!ast||(required(ast).has('trait')&&!p.value.hasNumberParam)){unsupported.push(field);continue;}
    expressions[field]=ast;required(ast,needed);
   }
   const feature=seal({coordinate:p.coordinate,inputFingerprint:p.inputFingerprint,collectionFingerprint:digest(collection),expressions,unsupported,requiredParameters:parameters.filter(k=>needed.has(k))});
   features.set(p.coordinate,feature);
  }
 }
 const summary={rows:raw.size,verifiedRows:features.size,expressionReady:[...features.values()].filter(f=>!f.unsupported.length).length,unsupportedFields:[...features.values()].reduce((n,f)=>n+f.unsupported.length,0)};
 const prepared=seal({schemaVersion:'dnd-upstream-creature-feature-context.v1',inputsFingerprint:inf,evidenceFingerprint:ef,summary,features:[...features.values()].map(({coordinate,fingerprint,requiredParameters,unsupported})=>({coordinate,fingerprint,requiredParameters,unsupported:[...unsupported]})),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 const contextFingerprint=prepared.fingerprint;
 function evaluate(request){
  assert(request?.schemaVersion==='dnd-upstream-creature-feature-request.v1'&&request.contextFingerprint===contextFingerprint&&text(request.coordinate)&&['2014','2024'].includes(request.rulesEra)&&record(request.parameters),'functionalCreatureFeatureRequestInvalid');
  const p=request.parameters;
  assert(Object.entries(p).every(([k,v])=>parameters.includes(k)&&typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER&&(k!=='expectedCr'||Number.isInteger(v)&&v<=30)&&(k!=='trait'||Number.isSafeInteger(v))),'functionalCreatureFeatureParameterInvalid');
  const f=features.get(request.coordinate),review=request.editionReview;
  if(review!==undefined)assert(f&&review.featureFingerprint===f.fingerprint&&review.rulesEra===request.rulesEra&&typeof review.compatible==='boolean'&&text(review.reviewer)&&text(review.reason)&&text(review.ruleReference),'functionalCreatureFeatureEditionReviewMismatch');
  let status='contextPending',reason='featureUnavailable',deltas;
  if(f){
   if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else if(f.unsupported.length)reason='expressionUnsupported';
   else if(f.requiredParameters.some(k=>!Object.hasOwn(p,k)))reason='parameterPending';
   else{
    const computed=Object.fromEntries(Object.entries(f.expressions).map(([field,ast])=>[field,calculate(ast,p)]));
    if(Object.values(computed).every(v=>Number.isFinite(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER)){deltas=computed;status='contextSatisfied';reason='reviewedExpressionEvaluated';}
    else reason='resultOutOfRange';
   }
  }
  return seal({schemaVersion:'dnd-upstream-creature-feature-result.v1',contextFingerprint,requestFingerprint:digest(request),status,reason,...(deltas?{deltas}:{}),writeAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared,evaluate};
}
module.exports={parseCreatureFeatureExpression,createCreatureFeatureSession};
