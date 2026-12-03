'use strict';
// Physical identity candidates for generated Main lookup claims. No grant,
// alias, edition equivalence or replacement is established by a match.
const {digest}=require('./integrated-review');
const {readPendingValue}=require('./functional-pending-materialization');
const {classifyNeutralSupport}=require('./functional-neutral-support-evidence');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const seal=b=>({...b,fingerprint:digest(b)});
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const bump=(o,k)=>o[k]=(o[k]||0)+1;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const categories=new Set(['mainSubclassLookupSupport','mainSpellAccessLookupSupport','spellSourceIndexSupport','tagRedirectSupport']);
const pages=new Map([
 ['actions.html',['action']],['backgrounds.html',['background']],['bestiary.html',['monster']],['charcreationoptions.html',['charoption']],['classes.html',['class']],['conditionsdiseases.html',['condition','disease','status']],['cultsboons.html',['cult','boon']],['feats.html',['feat']],['items.html',['item','baseitem','magicvariant']],['itemProperty',['itemProperty']],['languages.html',['language']],['objects.html',['object']],['optionalfeatures.html',['optionalfeature']],['races.html',['race','subrace']],['rewards.html',['reward']],['sense',['sense']],['skill',['skill']],['spells.html',['spell']],['trapshazards.html',['trap','hazard']],['variantrules.html',['variantrule']],['vehicles.html',['vehicle']]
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
function buildMainLookupEvidence(plan,manifest,snapshots,specialistInputs){
 assert(specialistInputs.bindings.inputPlan===plan.fingerprint&&specialistInputs.bindings.manifest===manifest.fingerprint,'functionalMainLookupBindingMismatch');
 const candidates=specialistInputs.items.filter(i=>i.route==='dependencySupport'&&categories.has(i.category));
 const snapshot=snapshots.main,rows=new Map(),ledger=new Map(manifest.ledger.map(l=>[l.coordinate,l])),identity=new Map(),spellKeys=new Map(),subclassKeys=new Map(),hashes=new Map(),records=[],seen=new Set(),byCategory={},byRelation={},byStatus={},pendingByRelation={},projectionByKind={},projectionByRelation={};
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
  if(!text(source)||!text(name))continue;
  const role=projectionRole(r,v);
  if(role==='foundryProjection')bump(projectionByKind,r.kind);
  const witness={coordinate,inputFingerprint:r.valueFingerprint,sourceId:r.sourceId,ledgerStatus:l.status,kind:r.kind,role};
  append(identity,key(r.kind,source,name),witness);
  if(r.kind==='spell')append(spellKeys,key(lower(source),lower(name)),witness);
  if(r.kind==='subclass'&&text(v.classSource)&&text(v.className)&&text(v.shortName))append(subclassKeys,key(v.classSource,v.className,source,v.shortName),{...witness,displayName:name});
  // Standard simple name/source hash only. More complex page-specific
  // formats are left pending rather than approximated by fuzzy matching.
  const hash=encodeURIComponent(lower(name))+'_'+encodeURIComponent(lower(source));
  append(hashes,key(r.kind,hash),witness);
 }
 let edges=0,verified=0,projectionAffectedEdges=0,projectionSeparatedEdges=0;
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
   const direct=result.auxiliaryMatches?.length||0,parent=result.parent?.auxiliaryMatches?.length||0;
   if(direct||parent){
    projectionAffectedEdges++;bump(projectionByRelation,relation);
    // A previously ambiguous endpoint now has exactly one rule candidate.
    // This is role separation, not identity merging or source approval.
    if(result.status==='physicalIdentityCandidateVerified')projectionSeparatedEdges++;
   }
   if(result.status==='physicalIdentityCandidateVerified')verified++;
   else bump(pendingByRelation,key(relation,result.status));
   relations.push({relation,claim,...result,semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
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
       // Race variant metadata identifies a base, not the variant itself.
       // It is kept pending instead of binding to the base incorrectly.
       const result=kind==='race'&&rec(leaf)&&Object.hasOwn(leaf,'baseName')?{status:'variantIdentityPending',matches:[]}:exact(kind==='classVariant'?'class':kind,source,target);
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
    add('tagRedirectDestination',{fromPage:r.kind,from,page,hash},result);
   }
  }
  records.push({coordinate:row.coordinate,inputFingerprint:row.inputFingerprint,workId:item.workId,workFingerprint:item.fingerprint,category:item.category,relations,ownership:'notEstablished',runtimeEligible:false,executable:false});
 }
 assert(seen.size===candidates.reduce((n,i)=>n+i.rowCount,0)&&edges===Object.values(byStatus).reduce((n,v)=>n+v,0),'functionalMainLookupCoverageMismatch');
 records.sort((a,b)=>cmp(a.coordinate,b.coordinate));
 return seal({schemaVersion:'dnd-upstream-functional-main-lookup-evidence.v1',commits:plan.commits,bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint,specialistInputs:specialistInputs.fingerprint},summary:{rows:seen.size,edges,physicalCandidatesVerified:verified,physicalCandidatesPending:edges-verified,byCategory,byRelation,byStatus,pendingByRelation,projectionByKind,projectionByRelation,projectionAffectedEdges,projectionSeparatedEdges,semanticEndpointsResolved:0,grantsEstablished:0},records,scope:'privateMainLookupEvidenceOnly',ownership:'notEstablished',semanticClosure:'notEstablished',approval:false,complete:false,runtimeEligible:false,executable:false});
}
module.exports={buildMainLookupEvidence};
