'use strict';
// Unsampled selected Homebrew review conversion. Reuse the canonical
// standalone projections from the historical pilot, not its sample limits.
const {collect}=require('./resolver');
const {isRecoveredCanonicalRoot}=require('./functional-homebrew-physical-route');
const {digest}=require('./integrated-review');
const {readBrewManifest,physicalCandidateId}=require('./homebrew-policy');
const {packFor,sourceProjection}=require('./homebrew-pilot');
const {buildDependencyScope,createQualifiedReviewIndex,createDependencyMaterializationReview}=require('./functional-homebrew-dependencies');
const {createApprovedCopyResolver}=require('./functional-homebrew-copy');
const {buildVariantCandidates,createVariantBaseIndex,pendingCodes,variantBlockShapes,variantPublicationEvidence}=require('./functional-homebrew-variants');
const {classKinds,buildHomebrewClassGraph,classGraphReview}=require('./functional-homebrew-classes');
const {originKinds,originProjection,originReview}=require('./functional-homebrew-origins');
const {creatureProjection,creatureReview}=require('./functional-homebrew-creatures');
const {convertSpell}=require('./spell-converter');
const {mechanicalScalarDiagnostic}=require('./functional-homebrew-mechanical-scalar-diagnostics');
const feature=require('./feature-converter');
const {compilePrerequisite}=require('./semantic-eligibility');
const equipment=require('./equipment-converter'),magic=require('./magic-item-converter');
const {definitionIndex}=equipment;
const magicalBase=require('./functional-homebrew-magical-baseitem');
const untypedPoison=require('./functional-homebrew-untyped-poison');
const {itemTypeUidShape,itemClassificationShape,itemBlockContext}=require('./functional-homebrew-item-block-shapes');
const {extractReferences,createReferenceIndex}=require('./reference-index');
const {inlineEdges,spellLists}=require('./tag-uid-preview');
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const fail=code=>{throw Object.assign(Error(code),{code});};
const featureKinds=new Set(['feat','optionalfeature']);
const supported=new Set(['spell','feat','optionalfeature','item','baseitem','magicvariant',...classKinds,...originKinds,'monster']);
const itemKinds=new Set(['item','baseitem']);
const canonicalKinds=['spell','feat','feature','equipment','weapon','armor','magicItem','class','subclass','species','background','condition','creatureStatBlock'];
const magicalRarities=new Set(['common','uncommon','rare','very rare','legendary','artifact','varies','unknown (magic)']);
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
function spellProjection(raw,s,meta,index,commit,copyEvidence,row,fileMetadata,rows){
 const e=raw.entity;
 if(['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k)))fail('copyOrVariantPending');
 const publication=directPublicationEvidence(raw,row,copyEvidence,'homebrewSpellPublicationStructurePending');
 const source=sourceProjection(s,meta),access=e.classes,observations=[],direct=[],ids=new Set();
 if(access!==undefined&&!rec(access))fail('homebrewSpellAccessStructurePending');
 if(access?.fromClassList!==undefined&&!Array.isArray(access.fromClassList))fail('homebrewSpellAccessStructurePending');
 for(const [ordinal,c] of (access?.fromClassList??[]).entries()){
  let status='classAccessQualifierPending',target;
  if(rec(c)&&nonempty(c.name)&&nonempty(c.source)&&Object.keys(c).every(k=>['name','source'].includes(k))){
   const link=index.lookup('homebrew',['class'],{name:c.name,source:c.source});
   status=link.status;
   if(status==='resolvedIdentity'){
    target=index.byId.get(link.targetId);
    if(!target||target.kind!=='class')status='classAccessEndpointPending';
    else if(source.rulesEra==='unknown'||target.source.rulesEra!==source.rulesEra)status='classAccessEditionPending';
    else if(ids.has(target.id))status='duplicateClassAccess';
    else {
     ids.add(target.id);direct.push({name:c.name,source:c.source,details:true});
    }
   }
  }
  observations.push({ordinal,raw:c,status,...(status==='resolvedIdentity'?{targetId:target.id}:{}),activation:'review-required'});
 }
 // A materialized copy may have no observed direct class list. Preserve it
 // in V3 only; do not borrow generated Main class access or fabricate IDs.
 const classlessCopy=!direct.length&&copyEvidence&&access===undefined;
 // Only independently declared, fully qualified missing identities qualify.
 // An excluded/unemitted known endpoint, malformed qualifier or ambiguous
 // namespace remains blocked; this policy grants no class access.
 const missingClassReview=!direct.length&&!copyEvidence&&observations.length>0&&observations.every(v=>v.status==='missingUpstreamIdentity');
 // A direct, exact spell with no observed class list is not a grant.
 // Do not extend this exception to malformed, ambiguous, unselected or
 // unresolved declared class endpoints.
 const absentClassReview=!direct.length&&!copyEvidence&&row?.homebrewReview&&digest(e)===row.valueFingerprint&&observations.length===0;
 if(!direct.length&&!classlessCopy&&!missingClassReview&&!absentClassReview){
  const allowed=new Set(['classAccessQualifierPending','classAccessEndpointPending','classAccessEditionPending','duplicateClassAccess','targetNotEmitted','ambiguousIdentity','missingUpstreamIdentity','provenanceMismatch','sourceRequired','unsupportedExpression','homebrewDependencyScopePending','homebrewDependencyNamespaceCollision']);
  const reasons=[...new Set(observations.map(v=>allowed.has(v.status)?v.status:'other'))];
  throw Object.assign(Error('homebrewSpellNoResolvedClassPending'),{code:'homebrewSpellNoResolvedClassPending',accessDiagnostics:reasons.map(v=>'homebrewSpellAccessBlocked_'+v)});
 }
 const alternatives=Object.keys(access??{}).filter(k=>k!=='fromClassList').sort(cmp);
 const otherAccess=['races','backgrounds','optionalfeatures','feats','subclasses','classList','additionalSpells'].filter(k=>Object.hasOwn(e,k));
 const missingComponents=!copyEvidence&&row?.homebrewReview&&digest(e)===row.valueFingerprint&&!Object.hasOwn(e,'components');
 const schoolContext=copyEvidence?{reason:'homebrewSpellSchoolDirectBindingPending'}:require('./functional-homebrew-custom-spell-school').inspectSchoolDeclaration(e,row,fileMetadata,rows,{retainUnresolvedLocalCode:true});
 const customSchool=schoolContext.evidence;
 let item;
 try{item=convertSpell(raw,{entity:e,lineage:[]},{},source,{classSources:[]},commit,{classes:[...new Set(direct.map(c=>c.name))].sort(cmp),direct,all:access??{}},{reviewMissingComponents:missingComponents===true,reviewCustomSchool:!!customSchool});}
 catch(err){
  if(err.code==='invalidSpellLevel')err.mechanicalScalarDiagnostic=mechanicalScalarDiagnostic(e,err.code);
  if(err.code==='unknownSchool'){
   const standard=['Abjuration','Conjuration','Divination','Enchantment','Evocation','Illusion','Necromancy','Transmutation'];
   err.schoolDiagnostic=!Object.hasOwn(e,'school')?'homebrewSpellSchoolMissing':typeof e.school!=='string'||!e.school.trim()?'homebrewSpellSchoolMalformed':standard.some(v=>v.toLowerCase()===e.school.trim().toLowerCase())?'homebrewSpellSchoolFullNamePending':'homebrewSpellSchoolCustomCodePending';
   if(err.schoolDiagnostic==='homebrewSpellSchoolCustomCodePending')err.schoolContextDiagnostic=schoolContext.reason;
  }
  throw err;
 }
 item.payload.classIds=[...ids].sort(cmp);
 item.payload.mechanics.upstreamSpellRecord=JSON.parse(JSON.stringify(e));
 item.id=physicalCandidateId(raw);
 item.precedence={relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'homebrewEditorialReviewPending'};
 item.provenance={...item.provenance,origin:'homebrew',repository:'TheGiddyLimit/homebrew',commit,resolverVersion:'19A.3c.3'};
 item.metadata={...item.metadata,reviewCodes:[...new Set([...item.metadata.reviewCodes,'homebrewLocalReviewOnly','distributionBlocked'])].sort(cmp),
  homebrewPolicy:{sourceId:s.id,sourceFingerprint:s.fingerprint,classification:s.classification,classificationProvisional:false,distribution:'blocked',activation:'review-required'},
  ...(publication?{homebrewSpellPublicationReview:publication}:{}),
  ...(customSchool?{homebrewSpellCustomSchoolReview:customSchool}:{}),
  ...(missingComponents?{homebrewSpellComponentsReview:{observation:'componentsNotDeclared',inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false}}:{}),
  homebrewSpellAccess:{direct:observations,alternativeFields:alternatives,otherAccessFields:otherAccess,activation:'review-required',runtimeEligible:false,...(classlessCopy?{policy:'copyClassAccessNotObserved'}:missingClassReview?{policy:'explicitClassIdentityMissing'}:absentClassReview?{policy:'directClassListNotObserved',listObservation:access===undefined?'classesAbsent':access.fromClassList===undefined?'directListAbsent':'directListEmpty'}:{})}};
 return item;
}
function spellReview(item,edges){
 const access=item.metadata.homebrewSpellAccess,codes=new Set();
 if(item.metadata.homebrewSpellPublicationReview)codes.add('homebrewSpellPublicationRelationshipPending');
 if(item.metadata.homebrewSpellComponentsReview)codes.add('homebrewSpellComponentsReviewPending');
 if(item.metadata.homebrewSpellCustomSchoolReview){
  codes.add('homebrewSpellCustomSchoolReviewPending');
  if(item.metadata.homebrewSpellCustomSchoolReview.status==='localCustomSchoolDefinitionNotObserved')codes.add('homebrewSpellSchoolDefinitionNotObservedReviewPending');
 }
 if(access.policy==='copyClassAccessNotObserved'||access.policy==='explicitClassIdentityMissing'||access.policy==='directClassListNotObserved'||access.direct.some(v=>v.status!=='resolvedIdentity')||access.alternativeFields.length||access.otherAccessFields.length)codes.add('homebrewSpellAccessReviewPending');
 const links=edges.filter(e=>!e.category||e.category==='reference'||e.category==='malformed').map(e=>({path:e.path,status:e.status,
  ...(e.relation?{relation:e.relation}:{}),...(e.tag?{tag:e.tag}:{}),...(e.status==='resolvedIdentity'&&e.targetId?{targetId:e.targetId}:{}),activation:'review-required'}));
 if(links.some(e=>e.status!=='resolvedIdentity'))codes.add('homebrewSpellReferencePending');
 access.links=links;
 return [...codes].sort(cmp);
}
function itemProjection(raw,s,meta,defs,commit,{row,copyEvidence,customTypeReview,fileMetadata,rows,variantEvidence}={}){
 const e=raw.entity;
 if(['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k)))fail('copyOrVariantPending');
 const publication=variantEvidence?variantPublicationEvidence(row,variantEvidence,e):directPublicationEvidence(raw,row,copyEvidence,'homebrewItemPublicationStructurePending');
 // Currency declarations are review-only; never interpret their values as CP.
 const currencyContext=Object.hasOwn(e,'currencyConversion')&&!copyEvidence&&rows?require('./functional-homebrew-custom-currency').inspectCurrencyDeclaration(e,row,fileMetadata,rows):{reason:'homebrewCurrencyDirectBindingPending'};
 const currency=currencyContext.evidence;
 if(Object.hasOwn(e,'currencyConversion')&&!currency)throw Object.assign(Error('homebrewCurrencyConversionPending'),{code:'homebrewCurrencyConversionPending',currencyDiagnostic:currencyContext.reason});
 const source=sourceProjection(s,meta),type=typeof e.type==='string'?e.type.split('|'):[],kind=equipment.classify(e);
 const typeKey=type.length===1?JSON.stringify([type[0].toLowerCase(),'phb']):type.length===2?JSON.stringify(type.map(v=>v.trim().toLowerCase())):null;
 const knownType=typeKey!==null&&!!defs.types.get(typeKey);
 const magicEvidence=e.wondrous===true||e.magic===true||e.reqAttune===true||typeof e.reqAttune==='string'&&e.reqAttune.trim().length>0;
 const mundane=e.rarity==='none'||e.mundane===true&&e.rarity===undefined;
 const unknownCustom=e.rarity==='unknown'&&!knownType&&type.length===2&&typeKey!==null&&!defs.types.has(typeKey)&&!magicEvidence&&e.mundane!==false&&customTypeReview
  ?customTypeReview(raw,row,copyEvidence,source.rulesEra):null;
 const unknown=e.rarity==='unknown'&&(knownType||!!unknownCustom?.evidence)&&!magicEvidence&&e.mundane!==false;
 const magical=magicalRarities.has(e.rarity)||e.rarity===undefined&&magicEvidence;
 if((mundane||unknown)&&magicEvidence||magical&&e.mundane===true||e.weapon===true&&e.armor===true)fail('homebrewItemClassificationConflict');
 const magicalBaseEvidence=magical&&raw.kind==='baseitem'&&!copyEvidence?magicalBase.evidence(row,e):null;
 const poisonEvidence=mundane&&raw.kind==='item'&&!copyEvidence?untypedPoison.evidence(row,e):null;
 let item,customType=unknownCustom?.evidence?unknownCustom:undefined,damageReview;
 if(mundane||unknown){
  // A legacy unqualified type uses the canonical PHB default only for
  // reviewed classic records; other editions require an explicit UID.
  if(!poisonEvidence&&!customType&&(!knownType||type.length===1&&source.rulesEra!=='2014')){
   const reason=!typeKey||type.some(v=>!v.trim())?'homebrewItemTypeUidPending':type.length===1&&source.rulesEra!=='2014'?'homebrewItemTypeEditionPending':defs.types.has(typeKey)?'homebrewItemTypeAmbiguousPending':'homebrewItemTypeDefinitionPending';
   const custom=reason==='homebrewItemTypeDefinitionPending'&&mundane&&customTypeReview?customTypeReview(raw,row,copyEvidence,source.rulesEra):null;
   if(!custom?.evidence){
    const itemBlockShape=itemTypeUidShape(e);
    throw Object.assign(Error('homebrewItemTypePending'),{code:'homebrewItemTypePending',typeDiagnostic:reason,customTypeDiagnostic:custom?.reason,itemBlockShape,itemBlockContext:itemBlockContext(e,itemBlockShape)});
   }
   customType=custom;
  }
  if(kind==='weapon'&&!['M','R'].includes(type[0])||kind==='armor'&&!['LA','MA','HA','S'].includes(type[0]))fail('homebrewItemClassificationConflict');
  const damageIssues=kind==='weapon'&&e.weapon===true&&!copyEvidence&&row?.homebrewReview&&digest(e)===row.valueFingerprint&&equipment.unresolvedWeaponDamage(e);
  if(damageIssues)damageReview={issues:damageIssues,inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false};
  try{item=equipment.convertItem(raw,{entity:e,lineage:[]},source,customType?{...defs,types:new Map([[customType.key,customType.value]])}:defs,commit,{functional:true,reviewUnresolvedWeaponDamage:!!damageReview});}
  catch(err){if(err.code==='armorACUnresolved')err.mechanicalScalarDiagnostic=mechanicalScalarDiagnostic(e,err.code);throw err;}
  if(customType&&(item.kind!=='equipment'||item.payload.equipmentCategory!==customType.value.name||item.payload.mechanics.typeReference?.resolved!==true))fail('homebrewItemTypeCustomProjectionPending');
 }else if(magical&&(raw.kind==='item'||magicalBaseEvidence))item=magic.convert(raw,e,source,defs,commit);
 else{
  const itemBlockShape=itemClassificationShape(e,{kind:raw.kind,knownType,magicEvidence,magical});
  throw Object.assign(Error('homebrewItemClassificationPending'),{code:'homebrewItemClassificationPending',itemBlockShape,itemBlockContext:itemBlockContext(e,itemBlockShape)});
 }
 if(currency){
  if(!['equipment','magicItem'].includes(item.kind)||item.payload.mechanics?.baseEquipment)throw Object.assign(Error('homebrewCurrencyConversionPending'),{code:'homebrewCurrencyConversionPending',currencyDiagnostic:'homebrewCurrencyProjectionKindPending'});
  delete item.payload.cost;
  item.metadata.reviewCodes=[...item.metadata.reviewCodes.filter(c=>!['costMissing','costComplexPending'].includes(c)),'homebrewCustomCurrencyReviewPending'];
 }
 item.id=physicalCandidateId(raw);
 item.precedence={relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'homebrewEditorialReviewPending'};
 item.provenance={...item.provenance,origin:'homebrew',repository:'TheGiddyLimit/homebrew',commit,resolverVersion:'19A.3c.2'};
 item.metadata={...item.metadata,reviewCodes:[...new Set([...item.metadata.reviewCodes,'homebrewLocalReviewOnly','distributionBlocked',...(unknown?['unknownItemRarityPending']:[]),...(customType?['homebrewCustomItemTypeReviewPending']:[]),...(magicalBaseEvidence?[magicalBase.marker]:[]),...(poisonEvidence?[untypedPoison.marker]:[])])].sort(cmp),
  homebrewPolicy:{sourceId:s.id,sourceFingerprint:s.fingerprint,classification:s.classification,classificationProvisional:false,distribution:'blocked',activation:'review-required'},
  ...(publication?{homebrewItemPublicationReview:publication}:{}),
  ...(customType?{homebrewCustomItemTypeReview:customType.evidence}:{}),
  ...(damageReview?{homebrewWeaponDamageReview:damageReview}:{}),
  ...(magicalBaseEvidence?{homebrewMagicalBaseItemReview:magicalBaseEvidence}:{}),
  ...(poisonEvidence?{homebrewUntypedPoisonReview:poisonEvidence}:{}),
  ...(currency?{homebrewCustomCurrencyReview:currency}:{}),
  homebrewItemClassification:{basis:unknown?'typedUnknownMundaneReview':mundane?'explicitMundane':'explicitMagicalEvidence',kind:item.kind,activation:'review-required'}};
 return item;
}
function itemReview(item,edges){
 const raw=item.payload.mechanics.upstreamItem,notes=item.metadata.reviewCodes,codes=new Set();
 if(item.metadata.homebrewItemPublicationReview)codes.add('homebrewItemPublicationRelationshipPending');
 if(item.metadata.homebrewCustomItemTypeReview)codes.add('homebrewCustomItemTypeReviewPending');
 if(item.metadata.homebrewWeaponDamageReview)codes.add('homebrewWeaponDamageReviewPending');
 if(item.metadata.homebrewCustomCurrencyReview)codes.add('homebrewCustomCurrencyReviewPending');
 if(item.metadata.homebrewMagicalBaseItemReview)codes.add(magicalBase.marker);
 if(item.metadata.homebrewUntypedPoisonReview)codes.add(untypedPoison.marker);
 const links=edges.filter(e=>!e.category||e.category==='reference'||e.category==='malformed').map(e=>({path:e.path,status:e.status,
  ...(e.relation?{relation:e.relation}:{}),...(e.tag?{tag:e.tag}:{}),...(e.targetId&&e.status==='resolvedIdentity'?{targetId:e.targetId}:{}),activation:'review-required'}));
 if(item.kind==='magicItem'||notes.some(n=>['unknownItemRarityPending','weaponUsageReviewRequired','propertyReferencePending','masteryReferencePending','conditionalMasteryPending','ammunitionReferencePending','baseEquipmentPending','heavyArmorNegativeDexRuntimeReview'].includes(n))||
  ['bonusAc','bonusWeapon','bonusWeaponAttack','bonusWeaponDamage','packContents','additionalEntries','charges','recharge','attachedSpells','reload'].some(k=>Object.hasOwn(raw,k)))codes.add('homebrewItemMechanicsReviewPending');
 if(links.some(e=>e.status!=='resolvedIdentity'))codes.add('homebrewItemReferencePending');
 if(codes.size)item.metadata.homebrewItemReview={activation:'review-required',runtimeEligible:false,links,reviewCodes:notes};
 return [...codes].sort(cmp);
}
// Retain editorial observations only, with no inferred identity aliases.
function featurePublicationEvidence(e,structureCode='homebrewFeaturePublicationStructurePending'){
 const observed={};
 for(const field of ['reprintedAs','additionalSources','otherSources']){
  if(!Object.hasOwn(e,field))continue;
  if(!Array.isArray(e[field]))fail(structureCode);
  if(e[field].length)observed[field]=JSON.parse(JSON.stringify(e[field]));
 }
 return Object.keys(observed).length?{status:'publicationRelationshipPending',observed,activation:'review-required',runtimeEligible:false}:null;
}
function directPublicationEvidence(raw,row,copyEvidence,structureCode){
 const e=raw.entity,direct=!copyEvidence&&row?.homebrewReview&&row.kind===raw.kind&&digest(e)===row.valueFingerprint;
 if(!direct){
  if(e.reprintedAs?.length||e.additionalSources?.length||e.otherSources?.length)fail('publicationRelationshipPending');
  return null;
 }
 const observed=featurePublicationEvidence(e,structureCode);
 return observed?{...observed,inputFingerprint:row.valueFingerprint}:null;
}
function featureProjection(raw,s,meta,commit,{row,copyEvidence}={}){
 const e=raw.entity;
 if(['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(e,k)))fail('copyOrVariantPending');
 const publication=directPublicationEvidence(raw,row,copyEvidence,'homebrewFeaturePublicationStructurePending');
 const source=sourceProjection(s,meta),reason=raw.kind==='optionalfeature'&&!copyEvidence&&row?.homebrewReview&&digest(e)===row.valueFingerprint?feature.unqualifiedOptionalFeatureType(e):null;
 const item=feature.convert(raw,{entity:e,lineage:[]},source,commit,{allowUnqualifiedOptionalFeature:!!reason});
 if(publication)item.metadata.homebrewFeaturePublicationReview=publication;
 if(reason)item.metadata.homebrewOptionalFeatureTypeReview={reason,inputFingerprint:row.valueFingerprint,classification:'notEstablished',activation:'review-required',runtimeEligible:false};
 item.id=physicalCandidateId(raw);
 item.precedence={relation:'unresolved',supersedes:[],reprints:[],coexistsWith:[],basis:'homebrewEditorialReviewPending'};
 item.provenance={...item.provenance,origin:'homebrew',repository:'TheGiddyLimit/homebrew',commit,resolverVersion:'19A.3c'};
 item.metadata={...item.metadata,reviewCodes:[...new Set([...item.metadata.reviewCodes,'homebrewLocalReviewOnly','distributionBlocked',...(publication?['homebrewFeaturePublicationRelationshipPending']:[])])].sort(cmp),
  homebrewPolicy:{sourceId:s.id,sourceFingerprint:s.fingerprint,classification:s.classification,classificationProvisional:false,distribution:'blocked',activation:'review-required'}};
 return item;
}
function featureReview(item,edges,index,ownerEvidence){
 const raw=item.payload.mechanics.upstreamFeature,tree=item.payload.mechanics.prerequisiteTree,codes=new Set();
 const grantFields=['additionalSpells','optionalfeatureProgression','featProgression','consumes','skillProficiencies','toolProficiencies','languageProficiencies','weaponProficiencies','armorProficiencies','expertise','savingThrowProficiencies','skillToolLanguageProficiencies'].filter(k=>Object.hasOwn(raw,k));
 const links=edges.filter(e=>!e.category||e.category==='reference'||e.category==='malformed').map(e=>({
  path:e.path,status:e.status,...(e.relation?{relation:e.relation}:{}),...(e.tag?{tag:e.tag}:{}),...(e.targetId&&e.status==='resolvedIdentity'?{targetId:e.targetId}:{}),activation:'review-required'
 }));
 if(item.metadata.homebrewFeaturePublicationReview)codes.add('homebrewFeaturePublicationRelationshipPending');
 if(item.metadata.homebrewOptionalFeatureTypeReview)codes.add('homebrewOptionalFeatureTypeReviewPending');
 if(tree)codes.add('homebrewFeaturePrerequisiteReviewPending');
 if(grantFields.length)codes.add('homebrewFeatureGrantReviewPending');
 if(item.kind==='feature'){
  if(ownerEvidence){item.metadata.homebrewOptionalFeatureOwnerReview=ownerEvidence;codes.add(ownerEvidence.status==='explicitOwnerContextReview'?'homebrewOptionalFeatureOwnerContextReviewPending':'homebrewOptionalFeatureSelectorCandidatePending');}
  else codes.add('homebrewOptionalFeatureOwnerPending');
 }
 if(links.some(e=>e.status!=='resolvedIdentity'))codes.add('homebrewFeatureReferencePending');
 if(codes.size||links.length)item.metadata.homebrewFeatureReview={activation:'review-required',runtimeEligible:false,grantFields,links,
  ...(tree?{prerequisite:compilePrerequisite(tree,item,index)}:{})};
 return [...codes].sort(cmp);
}
function collectFunctionalHomebrew(main,brew,plan,mainRuns,validate){
 const {fingerprint,...body}=plan;
 if(digest(body)!==fingerprint||plan.commits.main!==main.commit||plan.commits.homebrew!==brew.commit||typeof validate!=='function')fail('functionalHomebrewPlanInvalid');
 const selected=plan.rows.filter(r=>r.origin==='homebrew'&&r.disposition==='included'&&(r.lane==='resolverEntity'||isRecoveredCanonicalRoot(r))&&supported.has(r.kind));
 const result={commit:brew.commit,activation:'review-required',packs:[],diagnostics:[]};
 if(!selected.length)return {stage:'19A.3b',origin:'homebrew',kinds:canonicalKinds,result};
 const eligible=selected.filter(r=>r.homebrewReview);
 const counts={attempted:0,emitted:0,blocked:0};
 const diagnostic=(r,code,blocked=true)=>{result.diagnostics.push({path:r.path,index:r.index,kind:r.kind,source:JSON.parse(r.sourceId)[1],code});if(blocked)counts.blocked++;};
 for(const r of selected)if(!r.homebrewReview)diagnostic(r,'homebrewReviewRequired');
 if(!eligible.length)return {stage:'19A.3b',origin:'homebrew',kinds:canonicalKinds,result};
 const rows=new Map(plan.rows.map(r=>[coord(r),r])),physical=eligible.some(isRecoveredCanonicalRoot),manifest=readBrewManifest(brew,{includeUnindexed:physical});
 // Include all tracked unindexed content in the identity collision check,
 // but project only the selected, explicitly bound recovered rows.
 const additionalBrewPaths=physical?[...manifest.files.values()].filter(f=>!f.indexCodes.length).map(f=>f.path):[];
 const collection=collect(main,brew,{additionalBrewPaths});
 const records=collection.records,byCoordinate=new Map(records.map(r=>[coord(r),r])),frequency=new Map(),mainKeys=new Set(),groupRecords=new Map();
 for(const r of records){
  frequency.set(r.id,(frequency.get(r.id)||0)+1);
  if(r.origin==='main')mainKeys.add(r.key);
  if(r.kind==='legendaryGroup'){const list=groupRecords.get(r.id)||[];list.push(r);groupRecords.set(r.id,list);}
 }
 const mainItems=mainRuns.flatMap(run=>run.result.packs.flatMap(p=>p.items)).filter(i=>{
  const p=i.provenance;let kind;try{kind=JSON.parse(p.entityKey)[0];}catch{return false;}
  return rows.get(coord({origin:'main',path:p.path,kind,index:p.index}))?.disposition==='included';
 });
 const dependencyScope=buildDependencyScope(manifest,records,rows),mainIndex=createReferenceIndex(records,mainItems),base=main.readJson('data/items-base.json');
 // Only exact selected item-type definitions may be consumed.
 const selectedDefinitions=(kind,key)=>definitionIndex((base[kind]??[]).filter((e,i)=>rows.get(coord({origin:'main',path:'data/items-base.json',kind,index:i}))?.disposition==='included'),key);
 const defs={types:selectedDefinitions('itemType','abbreviation'),properties:selectedDefinitions('itemProperty','abbreviation'),masteries:selectedDefinitions('itemMastery','name')};
 // Never let an identically qualified Brew definition silently acquire a
 // Main projection. Custom definitions remain reference evidence for now.
 for(const r of records.filter(r=>r.origin==='homebrew')){
  const spec={itemType:['types','abbreviation'],itemProperty:['properties','abbreviation'],itemMastery:['masteries','name']}[r.kind];
  if(spec&&typeof r.entity[spec[1]]==='string'&&typeof r.entity.source==='string'){
   const k=JSON.stringify([r.entity[spec[1]].trim().toLowerCase(),r.entity.source.trim().toLowerCase()]);
   if(defs[spec[0]].has(k))defs[spec[0]].set(k,null);
  }
 }
 const customTypeReview=require('./functional-homebrew-custom-item-types').createCustomItemTypeReview(records,rows,dependencyScope,{main,homebrew:brew});
 const copyResolver=createApprovedCopyResolver(records,rows,manifest,dependencyScope,mainIndex,plan.commits);
 const used=new Set(mainItems.map(i=>i.id)),groups=new Map(),emitted=[];
 const graph=buildHomebrewClassGraph({eligible,records,byCoordinate,frequency,mainKeys,manifest,scope:dependencyScope,mainItems,commit:brew.commit,validate});
 counts.attempted+=eligible.filter(r=>classKinds.has(r.kind)).length;
 for(const {row,code,blocked=true} of graph.diagnostics)diagnostic(row,code,blocked);
 for(const {row,item} of graph.nodes){
  const group=groups.get(item.source.id)||{...packFor(item),id:item.source.id+':functional',metadata:{stage:'19A.3b',activation:'review-required',distribution:'blocked',localOnly:true},items:[]};
  group.items.push(item);groups.set(item.source.id,group);used.add(item.id);counts.emitted++;
  emitted.push({row,item,isClass:true,dependency:dependencyScope.nodes.get(row.path)});
 }
 const classEndpoints=[...mainItems,...graph.nodes.map(n=>n.item)],classIndex=graph.nodes.length?createReferenceIndex(records,classEndpoints):mainIndex;
 const parentKeys=new Set(eligible.filter(r=>r.kind==='subrace').map(r=>byCoordinate.get(coord(r))?.entity).filter(e=>e&&nonempty(e.raceName)&&nonempty(e.raceSource)).map(e=>JSON.stringify(['race',e.raceName.trim().toLowerCase(),e.raceSource.trim().toLowerCase()])));
 const order=r=>r.kind==='magicvariant'?2:r.kind==='subrace'?1:0;
 // All direct race projections precede subraces; later subrace/variant
 // outputs cannot change a race-key lookup. Reuse the exact same index.
 let subraceParentIndex,variantBaseIndex,lastInputPath,lastInputFile;
 // The iteration is sorted by phase and coordinate. Retain only the last
 // parsed file; raw input is read-only and its per-row digest is still checked.
 for(const row of eligible.filter(r=>!classKinds.has(r.kind)).sort((a,b)=>order(a)-order(b)||cmp(coord(a),coord(b)))){
  counts.attempted++;
  try{
   const raw=byCoordinate.get(coord(row)),binding=row.homebrewReview,source=JSON.parse(row.sourceId)[1],file=manifest.files.get(row.path);
   if(!raw||frequency.get(raw.id)!==1||mainKeys.has(raw.key))fail('homebrewIdentityPending');
   if(lastInputPath!==row.path){lastInputFile=brew.readJson(row.path);lastInputPath=row.path;}
   const inputValue=lastInputFile?.[row.kind]?.[row.index];
   if(raw.blob!==row.blob||raw.entity.source!==source||inputValue===undefined||digest(inputValue)!==row.valueFingerprint)fail('homebrewInputMismatch');
   const declaration=file?.declarations.find(d=>d.index===binding.declarationIndex&&d.code===source);
   if(!declaration||file.blob!==row.blob||binding.path!==row.path||binding.blob!==row.blob||file.metaIssues.length)fail('homebrewSourceBindingPending');
   const dependency=dependencyScope.nodes.get(row.path);
   if(file.dependencies.length&&dependency?.status!=='scopeReady'){
    // Fixed internal reason codes, not upstream content. Preserve the base
    // blocker and count underlying scope failures independently.
    const known=new Set(['homebrewDependencyMetadataPending','homebrewMetadataMergePending','homebrewDependencyNamespaceCollision','homebrewDependencySourcePending','homebrewDependencySourceUnobserved','homebrewDependencyKindUnobserved','homebrewDependencyTargetUnselected','homebrewDependencyTargetReviewRequired','homebrewDependencyResolverRootMissing','homebrewDependencyTargetBindingPending','homebrewIncludeCoveragePending','homebrewDependencyTransitivePending','homebrewDependencyCycleOrDependent']);
    for(const reason of dependency?.reasons??[])if(known.has(reason))diagnostic(row,reason,false);
    if(!dependency?.reasons?.length)diagnostic(row,'homebrewDependencyScopeMissing',false);
    fail('homebrewFileDependencyPending');
   }
   const s={id:binding.sourceId,code:source,fingerprint:binding.sourceFingerprint,classification:binding.classification,rulesEra:binding.rulesEra,
    precedenceScope:'homebrew-source:'+binding.sourceId,publication:{precision:'unknown',date:null,year:null,evidence:'publication-not-established'},review:{usagePolicy:'localReviewOnly'}};
   const index=createQualifiedReviewIndex(records,classEndpoints,dependencyScope,row.path,binding.rulesEra,classIndex);
   if(raw.kind==='magicvariant'){
    // Direct base items are all emitted before this phase; later variants
    // cannot become base endpoints. Reuse the same exact qualified index.
    if(!variantBaseIndex)variantBaseIndex=createVariantBaseIndex(records,[...mainItems,...emitted.map(e=>e.item)]);
    const variants=buildVariantCandidates({raw,template:inputValue,row,records,rows,frequency,scope:dependencyScope,baseIndex:variantBaseIndex,commits:plan.commits});
    let n=0;const notes=new Set(variants.diagnostics);
    for(const [k,n] of Object.entries(variants.transformDiagnostics)){
     result.variantTransformDiagnostics??={};
     result.variantTransformDiagnostics[k]=(result.variantTransformDiagnostics[k]||0)+n;
    }
    for(const candidate of variants.candidates){
     try{
      const item=itemProjection({...raw,kind:'item',entity:candidate.expanded},s,declaration.metadata,defs,brew.commit,{row,variantEvidence:candidate.evidence});
      item.id=candidate.id;item.provenance.resolverVersion='19A.3c.6';item.metadata.homebrewReview=binding;
      item.metadata.homebrewVariantReview=candidate.evidence;item.metadata.variantTemplateKey=raw.key;
      const pending=(candidate.evidence.pendingExpressions??[]).map(p=>pendingCodes[p.field]);
      if(pending.length)item.metadata.reviewCodes=[...new Set([...item.metadata.reviewCodes,...pending])].sort(cmp);
      const b=candidate.evidence.base;
      item.metadata.variantBase={name:b.raw.name,source:b.raw.source,path:b.path,index:b.index,blob:b.blob};
      if(used.has(item.id))fail('homebrewDuplicatePhysicalId');
      if(validate(packFor(item)).ok!==true)fail('homebrewCandidateStagingPending');
      const group=groups.get(item.source.id)||{...packFor(item),id:item.source.id+':functional',metadata:{stage:'19A.3b',activation:'review-required',distribution:'blocked',localOnly:true},items:[]};
      group.items.push(item);groups.set(item.source.id,group);used.add(item.id);n++;
      for(const code of pending)notes.add(code);
      emitted.push({row,item,isFeature:false,isItem:true,dependency});
     }catch(e){notes.add(e.code||'homebrewVariantProjectionPending');if(e.code==='homebrewItemTypePending'&&e.typeDiagnostic)notes.add(e.typeDiagnostic);if(e.itemBlockShape)notes.add(e.itemBlockShape);for(const code of e.itemBlockContext??[])notes.add(code);if(e.mechanicalScalarDiagnostic)notes.add(e.mechanicalScalarDiagnostic);if(e.currencyDiagnostic)notes.add(e.currencyDiagnostic);}
    }
    if(!n){
     for(const code of variants.blockShapes)notes.add(code);
     if(variants.candidates.length)notes.add(variantBlockShapes.projection);
     for(const code of notes)diagnostic(row,code,false);
     fail('homebrewVariantNoMaterializedBase');
    }
    counts.emitted++;for(const code of notes)diagnostic(row,code,false);
    continue;
   }
   const isFeature=featureKinds.has(raw.kind),isItem=itemKinds.has(raw.kind),isOrigin=originKinds.has(raw.kind),isCreature=raw.kind==='monster';
   const resolved=isOrigin?{entity:raw.entity,lineage:[]}:copyResolver.resolve(raw),projection={...raw,entity:resolved.entity};
   if(raw.kind==='subrace'&&!subraceParentIndex)subraceParentIndex=createReferenceIndex(records,[...mainItems,...emitted.map(e=>e.item)]);
   const item=isCreature?creatureProjection(raw,resolved,s,declaration.metadata,brew.commit):isOrigin?originProjection(raw,s,declaration.metadata,brew.commit,{row,records,items:[...mainItems,...emitted.map(e=>e.item)],scope:dependencyScope,rows,commits:plan.commits,byCoordinate,parentKeys,parentIndex:subraceParentIndex}):isFeature?featureProjection(projection,s,declaration.metadata,brew.commit,{row,copyEvidence:resolved.copyEvidence}):isItem?itemProjection(projection,s,declaration.metadata,defs,brew.commit,{row,copyEvidence:resolved.copyEvidence,customTypeReview,fileMetadata:lastInputFile?._meta,rows}):spellProjection(projection,s,declaration.metadata,index,brew.commit,resolved.copyEvidence,row,lastInputFile?._meta,rows);
   if(resolved.copyEvidence){item.provenance.lineage=resolved.lineage;item.metadata.homebrewCopyReview=resolved.copyEvidence;}
   const edges=[...extractReferences(item,index),...inlineEdges(item,index),...spellLists(item,index)];
   // Review links after all approved canonical candidates have staged.
   // No forward-reference grant is applied during this projection pass.
   if(used.has(item.id)||item.id!==physicalCandidateId(raw))fail('homebrewDuplicatePhysicalId');
   item.provenance.resolverVersion=isCreature?'19A.3c.9':isOrigin?'19A.3c.8':isFeature?'19A.3c':isItem?'19A.3c.2':'19A.3c.3';
   item.metadata.homebrewReview=binding;
   const externalItems=[...new Set([...edges.filter(e=>e.status==='resolvedIdentity').map(e=>e.targetId),...(item.payload.classIds??[])])].map(id=>index.byId.get(id)).filter(Boolean).map(i=>({id:i.id,kind:i.kind,...(i.kind==='condition'?{conditionId:i.payload.conditionId}:{})}));
   if(validate(packFor(item),{externalItems}).ok!==true)fail('homebrewCandidateStagingPending');
   const group=groups.get(item.source.id)||{...packFor(item),id:item.source.id+':functional',metadata:{stage:'19A.3b',activation:'review-required',distribution:'blocked',localOnly:true},items:[]};
   group.items.push(item);groups.set(item.source.id,group);used.add(item.id);counts.emitted++;
   emitted.push({row,item,isFeature,isItem,isOrigin,isCreature,dependency});
  }catch(e){diagnostic(row,e.code||'homebrewConversionPending');
   if(e.code==='homebrewItemTypePending'&&e.typeDiagnostic)diagnostic(row,e.typeDiagnostic,false);
   if(e.code==='homebrewItemTypePending'&&e.customTypeDiagnostic)diagnostic(row,e.customTypeDiagnostic,false);
   if(e.itemBlockShape)diagnostic(row,e.itemBlockShape,false);
   for(const code of e.itemBlockContext??[])diagnostic(row,code,false);
   if(e.mechanicalScalarDiagnostic)diagnostic(row,e.mechanicalScalarDiagnostic,false);
   if(e.currencyDiagnostic)diagnostic(row,e.currencyDiagnostic,false);
   if(e.code==='homebrewSpellNoResolvedClassPending')for(const code of e.accessDiagnostics??[])diagnostic(row,code,false);
   if(e.code==='unknownSchool'&&e.schoolDiagnostic)diagnostic(row,e.schoolDiagnostic,false);
   if(e.code==='unknownSchool'&&e.schoolContextDiagnostic)diagnostic(row,e.schoolContextDiagnostic,false);
   const projectionDiagnostic=require('./functional-creature-projection-diagnostics').safeProjectionDiagnostic(e.projectionDiagnostic);
   if(projectionDiagnostic)result.diagnostics.at(-1).projectionDiagnostic=projectionDiagnostic;
  }
 }
 const allItems=[...mainItems,...emitted.map(e=>e.item)],fullIndex=createReferenceIndex(records,allItems);
 const optionalOwners=require('./functional-homebrew-optional-owners').buildOptionalFeatureOwnerEvidence(allItems,rows);
 const dependencyReview=createDependencyMaterializationReview(dependencyScope,allItems,rows);
 for(const {row,item,isFeature,isItem,isClass,isOrigin,isCreature,dependency} of emitted){
  const index=createQualifiedReviewIndex(records,allItems,dependencyScope,row.path,item.source.rulesEra,fullIndex);
  const edges=[...extractReferences(item,index),...inlineEdges(item,index),...spellLists(item,index)];
  const reviewCodes=isCreature?creatureReview(item,edges,row,{scope:dependencyScope,rows,groupRecords,commits:plan.commits}):isOrigin?originReview(item,edges):isClass?classGraphReview(item,edges):isFeature?featureReview(item,edges,index,optionalOwners.get(item.id)):isItem?itemReview(item,edges):spellReview(item,edges);
  if(item.metadata.homebrewCopyReview)reviewCodes.push('homebrewCopySemanticsReviewPending');
  if(item.metadata.homebrewVariantReview)reviewCodes.push('homebrewVariantSemanticsReviewPending');
  if(dependency?.edges.length){
   const review=dependencyReview(dependency,item.source.rulesEra);
   const verified=review.materialization==='directEndpointsVerifiedReviewPending';
   item.metadata.homebrewDependencyReview={...review,materialization:!verified&&item.metadata.homebrewCopyReview?'copyResolvedOtherDependenciesPending':review.materialization};
   reviewCodes.push(verified?'homebrewDependencyEndpointsReviewPending':'homebrewDependencyMaterializationPending');
  }
  item.metadata.reviewCodes=[...new Set([...item.metadata.reviewCodes,...reviewCodes])].sort(cmp);
  for(const code of reviewCodes)diagnostic(row,code,false);
 }
 result.packs=[...groups.values()].sort((a,b)=>cmp(a.id,b.id)).map(p=>({...p,items:p.items.sort((a,b)=>cmp(a.id,b.id))}));
 if(counts.emitted+counts.blocked!==selected.length)fail('functionalHomebrewAccountingMismatch');
 result.counts=counts;
 return {stage:'19A.3b',origin:'homebrew',kinds:canonicalKinds,result};
}
function verifyDirectPublicationOutput(row,item){
 const spec={feat:['upstreamFeature','homebrewFeaturePublicationReview','homebrewFeaturePublicationRelationshipPending',['feat']],optionalfeature:['upstreamFeature','homebrewFeaturePublicationReview','homebrewFeaturePublicationRelationshipPending',['feature']],spell:['upstreamSpellRecord','homebrewSpellPublicationReview','homebrewSpellPublicationRelationshipPending',['spell']],item:['upstreamItem','homebrewItemPublicationReview','homebrewItemPublicationRelationshipPending',['equipment','weapon','armor','magicItem']],baseitem:['upstreamItem','homebrewItemPublicationReview','homebrewItemPublicationRelationshipPending',['equipment','weapon','armor','magicItem']]}[row.kind];
 if(!spec)return true;
 const [field,meta,code,kinds]=spec,raw=item.payload?.mechanics?.[field],evidence=item.metadata?.[meta];
 if(!raw)return !evidence;
 if(item.metadata?.homebrewCopyReview)return !evidence&&!['reprintedAs','additionalSources','otherSources'].some(k=>raw[k]?.length);
 let observed;try{observed=featurePublicationEvidence(raw);}catch{return false;}
 if(!observed)return !evidence;
 return digest(raw)===row.valueFingerprint&&kinds.includes(item.kind)&&item.provenance.lineage?.length===0&&
  digest(evidence??null)===digest({...observed,inputFingerprint:row.valueFingerprint})&&
  item.metadata.reviewCodes?.includes(code)&&
  item.precedence.relation==='unresolved'&&item.precedence.supersedes.length===0&&item.precedence.reprints.length===0&&item.precedence.coexistsWith.length===0;
}
function verifySpellComponentsOutput(row,item){
 const raw=item.payload?.mechanics?.upstreamSpellRecord,upstream=item.payload?.mechanics?.upstreamSpell,e=item.metadata?.homebrewSpellComponentsReview;
 const marked=item.metadata?.reviewCodes?.includes('homebrewSpellComponentsReviewPending')===true;
 if(!rec(raw)||Object.hasOwn(raw,'components'))return e===undefined&&!marked;
 return row.kind==='spell'&&item.kind==='spell'&&row.homebrewReview&&item.provenance.lineage?.length===0&&!item.metadata?.homebrewCopyReview&&
  digest(raw)===row.valueFingerprint&&rec(upstream)&&!Object.hasOwn(upstream,'components')&&!Object.hasOwn(item.payload,'components')&&marked&&
  digest(e??null)===digest({observation:'componentsNotDeclared',inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false});
}
function verifyWeaponDamageOutput(row,item){
 const raw=item.payload?.mechanics?.upstreamItem,e=item.metadata?.homebrewWeaponDamageReview,marked=!!item.metadata?.reviewCodes?.includes('homebrewWeaponDamageReviewPending');
 if(item.kind!=='weapon'||item.payload.damageMode!=='unresolved')return e===undefined&&!marked;
 const issues=rec(raw)&&equipment.unresolvedWeaponDamage(raw);
 return ['item','baseitem'].includes(row.kind)&&row.homebrewReview&&issues&&raw.weapon===true&&digest(raw)===row.valueFingerprint&&item.provenance.lineage?.length===0&&!item.metadata?.homebrewCopyReview&&
  marked&&digest(e??null)===digest({issues,inputFingerprint:row.valueFingerprint,activation:'review-required',runtimeEligible:false})&&
  !['damageFormula','damageDie','damageType','damageAbility','versatileDamageFormula'].some(k=>Object.hasOwn(item.payload,k));
}
module.exports={collectFunctionalHomebrew,verifyDirectPublicationOutput,verifyOptionalFeaturePublicationOutput:verifyDirectPublicationOutput,verifySpellComponentsOutput,verifyWeaponDamageOutput};
