'use strict';
// Physical identity candidates for generated Main lookup claims. No grant,
// alias, edition equivalence or replacement is established by a match.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const {specificVariantIdentity}=require('./functional-main-variant-hash-evidence');
const {bindVariantOutputs}=require('./functional-main-variant-output-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const categories=new Set(['mainSubclassLookupSupport','mainSpellAccessLookupSupport','spellSourceIndexSupport','tagRedirectSupport']);
const pages=new Map([
 ['actions.html',['action']],['backgrounds.html',['background']],['bestiary.html',['monster']],['charcreationoptions.html',['charoption']],['classes.html',['class']],['conditionsdiseases.html',['condition','disease','status']],['cultsboons.html',['cult','boon']],['feats.html',['feat']],['items.html',['item','baseitem','magicvariant','itemGroup']],['itemProperty',['itemProperty']],['languages.html',['language']],['objects.html',['object']],['optionalfeatures.html',['optionalfeature']],['races.html',['race','subrace']],['rewards.html',['reward']],['sense',['sense']],['skill',['skill']],['spells.html',['spell']],['trapshazards.html',['trap','hazard']],['variantrules.html',['variantrule']],['vehicles.html',['vehicle']]
]);
// Pinned Main Foundry files inspected for their actual root kinds. The
// same identity in a VTT projection is supporting evidence, never a second
// rule entity. Do not apply the rule to arbitrary filenames or other origins.
const foundryKinds=new Map([
 ['data/class/foundry.json',new Set(['class','subclass'])],
 ['data/spells/foundry.json',new Set(['spell'])],
 ['data/bestiary/foundry.json',new Set(['monster'])],
 ['data/foundry-feats.json',new Set(['feat'])],
 ['data/foundry-optionalfeatures.json',new Set(['optionalfeature'])],
 ['data/foundry-items.json',new Set(['item','baseitem','magicvariant'])],
 ['data/foundry-actions.json',new Set(['action'])],
 ['data/foundry-races.json',new Set(['race'])],
 ['data/foundry-rewards.json',new Set(['reward'])]
]);
const projectionRole=(r,v)=>foundryKinds.get(r.path)?.has(r.kind)&&r.lane==='unscannedEntity'&&Object.hasOwn(v,'migrationVersion')?'foundryProjection':'ruleCandidate';
const accessKinds=new Set(['class','classVariant','subclass','feat','reward','background','optionalfeature','race']);
const kinds=new Set([...pages.values()].flat().concat(['subclass']));
const key=(...args)=>JSON.stringify(args);
const lower=x=>x.toLowerCase();
// Pinned UrlUtil.encodeForHash lowercases after URI encoding as well.
const hashPart=x=>encodeURIComponent(lower(x)).toLowerCase();
const nameSourceHash=(name,source)=>[name,source].map(hashPart).join('_');
// Renderer.race.getSubraceName uses the merged display name, preserving
// the existing parenthetical qualifier as part of a compound name.
const mergedRaceName=(base,name)=>{
 if(!name)return base;
 const bracket=/^(.*?)(\(.*?\))$/i.exec(base);
 return bracket?`${bracket[1]}(${bracket[2].slice(1,-1)}; ${name})`:`${base} (${name})`;
};
function buildMainLookupEvidence(plan,manifest,snapshots,specialistInputs,variantOutputIndex){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalMainLookupBindingMismatch');
 const findOutputs=bindVariantOutputs(plan,manifest,variantOutputIndex);
 const candidates=specialistInputs.items.filter(i=>i.route==='dependencySupport'&&categories.has(i.category));
 const snapshot=snapshots.main,rows=new Map(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),identity=new Map(),spellKeys=new Map(),subclassKeys=new Map(),subraceKeys=new Map(),hashes=new Map(),records=[],seen=new Set(),byCategory={},byRelation={},byStatus={},pendingByRelation={},projectionByKind={},projectionByRelation={},redirectByPage={},redirectPendingByPage={},derivedHashes=new Map(),baseItems=[],variantTemplates=[];
 if(candidates.length)assert(snapshot?.commit===plan.commits.main,'functionalMainLookupSnapshotMismatch');
 let lastPath,json;
 const read=r=>readPendingValue(r,snapshot,plan.commits.main,()=>{
  if(lastPath!==r.path){json=snapshot.readJson(r.path);lastPath=r.path;}
  return json;
 });
 const append=(map,k,v)=>{const list=map.get(k)||[];list.push(v);map.set(k,list);};
 for(const r of plan.rows)if(r.origin==='main'){
  const coordinate=coord(r);rows.set(coordinate,r);
  if(!candidates.length||!r.rootArray||!kinds.has(r.kind))continue;
  const v=read(r),l=ledger.get(coordinate);
  assert(l&&l.inputFingerprint===r.valueFingerprint&&l.sourceId===r.sourceId,'functionalMainLookupTargetMismatch');
  if(!rec(v))continue;
  const source=v.source,name=v.name??(r.kind==='itemProperty'?v.abbreviation:undefined);
  // Items page uses SourceUtil.getEntitySource; an inherited source is
  // only a hash witness and never an inferred canonical identity.
  const itemHashSource=['item','baseitem','magicvariant'].includes(r.kind)?(source||v.inherits?.source):source;
  const unnamedSubrace=r.kind==='subrace'&&!Object.hasOwn(v,'name')&&text(v.raceName)&&text(v.raceSource)&&!Object.hasOwn(v,'_copy');
  if((!text(name)&&!unnamedSubrace)||(!text(source)&&!text(itemHashSource)))continue;
  const role=projectionRole(r,v);
  if(role==='foundryProjection')bump(projectionByKind,r.kind);
  const witness={coordinate,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status,kind:r.kind,role};
  if(text(source)&&text(name))append(identity,key(r.kind,source,name),witness);
  if(r.kind==='baseitem'&&r.path==='data/items-base.json'&&role==='ruleCandidate')baseItems.push({value:v,witness});
  if(r.kind==='magicvariant'&&r.path==='data/magicvariants.json'&&role==='ruleCandidate')variantTemplates.push({value:v,witness});
  if(r.kind==='spell')append(spellKeys,key(lower(source),lower(name)),witness);
  if(r.kind==='subclass'&&text(v.classSource)&&text(v.className)&&text(v.shortName))append(subclassKeys,key(v.classSource,v.className,source,v.shortName),{...witness,displayName:name});
  if(r.kind==='subrace'&&(text(v.name)||unnamedSubrace)&&text(source)&&text(v.raceName)&&text(v.raceSource)){
   append(subraceKeys,key(source,mergedRaceName(v.raceName,v.name),v.raceName,v.raceSource),witness);
  }
  // Item properties use the abbreviation even when a display name exists.
  // Subrace page hashes require the merged entity and parent evidence;
  // never index their unqualified raw name as a race-page endpoint.
  const hashName=r.kind==='itemProperty'?v.abbreviation:name;
  if(r.kind!=='subrace'&&(r.kind!=='itemGroup'||r.path==='data/items.json')&&text(hashName)&&text(itemHashSource))append(hashes,key(r.kind,nameSourceHash(hashName,itemHashSource)),witness);
 }
 // Generate identity witnesses only from the two verified raw root sets.
 // Preserve every pair, including collisions; no generated item is emitted.
 for(const base of baseItems)for(const variant of variantTemplates){
  const id=specificVariantIdentity(base.value,variant.value);
  if(id)append(derivedHashes,nameSourceHash(id.name,id.source),{base:base.witness,template:variant.witness,name:id.name,source:id.source,baseName:base.value.name,baseSource:base.value.source});
 }
 let edges=0,verified=0,projectionAffectedEdges=0,projectionSeparatedEdges=0,derivedRedirectCandidates=0,derivedRedirectUnique=0,derivedRedirectAmbiguous=0,derivedOutputByStatus={},endpointEvidenceByStatus={};
 const endpoint=(allMatches)=>{
  const matches=allMatches.filter(m=>m.role!=='foundryProjection'),auxiliaryMatches=allMatches.filter(m=>m.role==='foundryProjection');
  return {status:matches.length===1?'physicalIdentityCandidateVerified':matches.length?'identityAmbiguous':auxiliaryMatches.length?'projectionOnlyPending':'identityMissing',matches,auxiliaryMatches};
 };
 const exact=(kind,source,name)=>endpoint(identity.get(key(kind,source,name))||[]);
 const spell=(source,name)=>endpoint(text(source)&&text(name)?spellKeys.get(key(lower(source),lower(name)))||[]:[]);
 function subEndpoint(cs,cn,ss,sn,leaf){
  const matches=subclassKeys.get(key(cs,cn,ss,sn))||[],found=endpoint(matches);
  if(found.status==='physicalIdentityCandidateVerified'&&(!rec(leaf)||!text(leaf.name)||leaf.name!==found.matches[0].displayName))found.status='displayNameMismatch';
  return found;
 }
 for(const item of candidates)for(const row of item.records){
  const r=rows.get(row.coordinate);
  assert(r&&!seen.has(row.coordinate)&&r.sourceId===JSON.stringify(['main',null])&&r.disposition==='sharedSupportPending'&&r.lane==='supportValue'&&r.rootArray===false&&r.index===null&&r.blob===row.blob&&r.valueFingerprint===row.inputFingerprint,'functionalMainLookupBindingMismatch');
  const value=read(r);
  assert(digest(value)===digest(row.value)&&classifyNeutralSupport(r,value,snapshot)===item.category,'functionalMainLookupDeclarationMismatch');
  seen.add(row.coordinate);bump(byCategory,item.category);
  const relations=[];
  function add(relation,claim,result){
   edges++;bump(byRelation,relation);bump(byStatus,result.status);
   // Disjoint evidence partition, independent of physical-root counts.
   // A unique raw candidate and a derived review output are not equivalent
   // runtime entities. A competing derived witness prevents uniqueness.
   const evidenceStatus=result.status==='physicalIdentityCandidateVerified'&&!result.derivedMatches?.length?'physicalRootWitness':
    result.status==='derivedIdentityPending'&&result.derivedOutputEvidence?.status==='reviewOutputVerified'?'derivedReviewOutputWitness':'endpointEvidencePending';
   bump(endpointEvidenceByStatus,evidenceStatus);
   const direct=result.auxiliaryMatches?.length||0,parent=result.parent?.auxiliaryMatches?.length||0;
   if(direct||parent){
    projectionAffectedEdges++;bump(projectionByRelation,relation);
    // A previously ambiguous endpoint now has exactly one rule candidate.
    // This is role separation, not identity merging or source approval.
    if(result.status==='physicalIdentityCandidateVerified')projectionSeparatedEdges++;
   }
   if(result.status==='physicalIdentityCandidateVerified')verified++;
   else bump(pendingByRelation,key(relation,result.status));
   relations.push({relation,claim,...result,endpointEvidenceStatus:evidenceStatus,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
  }
  function subclasses(cs,byClass,relation,context={}){
   if(!rec(byClass)){add(relation,{...context,cs},{status:'unsupportedDeclarationShape',matches:[]});return;}
   for(const [cn,bySource] of Object.entries(byClass)){
    if(!rec(bySource)){add(relation,{...context,cs,cn},{status:'unsupportedDeclarationShape',matches:[]});continue;}
    for(const [ss,byShort] of Object.entries(bySource)){
     if(!rec(byShort)){add(relation,{...context,cs,cn,ss},{status:'unsupportedDeclarationShape',matches:[]});continue;}
     for(const [sn,leaf] of Object.entries(byShort)){
      const parent=exact('class',cs,cn),target=subEndpoint(cs,cn,ss,sn,leaf);
      const status=target.status!=='physicalIdentityCandidateVerified'?target.status:parent.status!=='physicalIdentityCandidateVerified'?'parentIdentityPending':target.status;
      add(relation,{...context,cs,cn,ss,sn,leaf},{...target,status,parent});
     }
    }
   }
  }
  if(item.category==='mainSubclassLookupSupport')subclasses(r.kind,value,'subclassLookup');
  else if(item.category==='mainSpellAccessLookupSupport'){
   for(const [name,access] of Object.entries(value)){
    add('spellLookup',{source:r.kind,name},spell(r.kind,name));
    for(const [kind,bySource] of Object.entries(access)){
     if(kind==='subclass'){for(const [cs,byClass] of Object.entries(bySource))subclasses(cs,byClass,'spellSubclassAccess',{spellSource:r.kind,spellName:name});continue;}
     for(const [source,entries] of Object.entries(bySource)){
      if(!rec(entries)||!accessKinds.has(kind)){add('spellAccessUnsupported',{name,kind,source},{status:'unsupportedDeclarationShape',matches:[]});continue;}
      for(const [target,leaf] of Object.entries(entries)){
       let result;
       if(kind==='race'&&rec(leaf)&&(Object.hasOwn(leaf,'baseName')||Object.hasOwn(leaf,'baseSource'))){
        if(!text(leaf.baseName)||!text(leaf.baseSource))result={status:'variantIdentityPending',matches:[]};
        else{
         const variant=endpoint(subraceKeys.get(key(source,target,leaf.baseName,leaf.baseSource))||[]);
         const parent=exact('race',leaf.baseSource,leaf.baseName);
         const status=variant.status==='identityMissing'?'variantIdentityPending':variant.status!=='physicalIdentityCandidateVerified'?variant.status:parent.status!=='physicalIdentityCandidateVerified'?'parentIdentityPending':variant.status;
         result={...variant,status,parent};
        }
       }else result=exact(kind==='classVariant'?'class':kind,source,target);
       add('spellAccess:'+kind,{spellSource:r.kind,spellName:name,source,target,leaf},result);
      }
     }
    }
   }
  }else if(item.category==='spellSourceIndexSupport'){
   for(const [name,access] of Object.entries(value)){
    add('spellSourceLookup',{source:r.kind,name},spell(r.kind,name));
    if(!rec(access)){add('spellSourceAccess',{name},{status:'unsupportedDeclarationShape',matches:[]});continue;}
    for(const [kind,list] of Object.entries(access)){
     if(!['class','classVariant'].includes(kind)||!Array.isArray(list)){add('spellSourceAccess',{name,kind},{status:'unsupportedDeclarationShape',matches:[]});continue;}
     for(const leaf of list){
      const result=rec(leaf)&&text(leaf.source)&&text(leaf.name)?exact('class',leaf.source,leaf.name):{status:'unsupportedDeclarationShape',matches:[]};
      add('spellSourceAccess:'+kind,{spellSource:r.kind,spellName:name,leaf},result);
     }
    }
   }
  }else{
   for(const [from,leaf] of Object.entries(value)){
    const page=typeof leaf==='string'?r.kind:rec(leaf)?leaf.page:undefined,hash=typeof leaf==='string'?leaf:rec(leaf)?leaf.hash:undefined;
    const result=pages.has(page)&&text(hash)?endpoint(pages.get(page).flatMap(kind=>hashes.get(key(kind,hash))||[])):{status:'unsupportedDeclarationShape',matches:[]};
    if(page==='items.html'&&text(hash)){
     const derivedMatches=derivedHashes.get(hash)||[];
     if(derivedMatches.length){
      result.derivedMatches=derivedMatches;
      derivedRedirectCandidates++;
      if(derivedMatches.length===1)derivedRedirectUnique++;else derivedRedirectAmbiguous++;
      const outputs=findOutputs?derivedMatches.flatMap(pair=>findOutputs(pair,hash)):[];
      const outputStatus=!findOutputs?'readbackNotProvided':derivedMatches.length!==1?'pairAmbiguous':outputs.length>1?'outputAmbiguous':outputs.length===1?'reviewOutputVerified':'outputNotMatched';
      result.derivedOutputEvidence={status:outputStatus,outputs};
      bump(derivedOutputByStatus,outputStatus);
      // A derived match is not a physical endpoint. Even a single pair
      // stays pending materialization and review; direct collisions remain visible.
      if(result.status==='identityMissing'||result.status==='projectionOnlyPending')result.status=derivedMatches.length===1?'derivedIdentityPending':'derivedIdentityAmbiguous';
     }
    }
    // Only fixed page labels and controlled status codes enter public
    // aggregates. Keep raw hashes and coordinates in the private report.
    const pageKey=pages.has(page)?page:'unsupportedPage';
    bump(redirectByPage,pageKey);
    if(result.status!=='physicalIdentityCandidateVerified')bump(redirectPendingByPage,key(pageKey,result.status));
    add('tagRedirectDestination',{fromPage:r.kind,from,page,hash},result);
   }
  }
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,relations,ownership:'notEstablished',runtimeEligible:false,executable:false});
 }
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&edges===Object.values(byStatus).reduce((n,v)=>n+v,0)&&derivedRedirectCandidates===derivedRedirectUnique+derivedRedirectAmbiguous&&derivedRedirectCandidates===Object.values(derivedOutputByStatus).reduce((n,v)=>n+v,0)&&edges===Object.values(endpointEvidenceByStatus).reduce((n,v)=>n+v,0),'functionalMainLookupCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 return seal({schemaVersion:'dnd-upstream-functional-main-lookup-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint,...(variantOutputIndex?{variantOutputs:variantOutputIndex.fingerprint}:{})},summary:{rows:seen.size,edges,physicalCandidatesVerified:verified,physicalCandidatesPending:edges-verified,byCategory,byRelation,byStatus,pendingByRelation,projectionByKind,projectionByRelation,redirectByPage,redirectPendingByPage,derivedRedirectCandidates,derivedRedirectUnique,derivedRedirectAmbiguous,derivedOutputByStatus,endpointEvidenceByStatus,endpointEvidenceVerified:(endpointEvidenceByStatus.physicalRootWitness||0)+(endpointEvidenceByStatus.derivedReviewOutputWitness||0),endpointEvidencePending:endpointEvidenceByStatus.endpointEvidencePending||0,projectionAffectedEdges,projectionSeparatedEdges,semanticEndpointsResolved:0,grantsEstablished:0},records,scope:'privateMainLookupEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildMainLookupEvidence};
