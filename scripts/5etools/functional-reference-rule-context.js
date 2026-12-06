'use strict';
// Internal consumer of the independently verified raw dependency readback.
// Literal fields only, never effect execution, action economy, qualification,
// facility construction, spell grants, purchases or character mutation.
const {digest}=require('./integrated-review');
const {scan,resolveUid}=require('./tag-uid-preview');
const assert=(ok,c)=>{if(!ok)throw Error(c);};
const seal=b=>({...b,fingerprint:digest(b)});
const clone=v=>JSON.parse(JSON.stringify(v));
const coord=r=>JSON.stringify([r.origin,r.path,r.kind,r.index]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const rec=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const integer=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000;
const paths={cult:'data/cultsboons.json',boon:'data/cultsboons.json',facility:'data/bastions.json',action:'data/actions.json',status:'data/conditionsdiseases.json',disease:'data/conditionsdiseases.json',trap:'data/trapshazards.json',hazard:'data/trapshazards.json',vehicle:'data/vehicles.json',vehicleUpgrade:'data/vehicles.json',object:'data/objects.json',psionic:'data/psionics.json',charoption:'data/charcreationoptions.json',encounter:'data/encounters.json',itemEntry:'data/items-base.json',itemTypeAdditionalEntries:'data/items-base.json',makebrewCreatureTrait:'data/makebrew-creature.json',makebrewCreatureAction:'data/makebrew-creature.json',monsterTemplate:'data/bestiary/template.json',legendaryGroupTemplate:'data/bestiary/template.json',individual:'data/loot.json',hoard:'data/loot.json',dragon:'data/loot.json',gems:'data/loot.json',artObjects:'data/loot.json',magicItems:'data/loot.json',dragonMundaneItems:'data/loot.json'};
const physicalCollections=new Set(['vehicleUpgrade','encounter','itemEntry','itemTypeAdditionalEntries','makebrewCreatureTrait','makebrewCreatureAction','monsterTemplate','legendaryGroupTemplate','individual','hoard','dragon','gems','artObjects','magicItems','dragonMundaneItems']);
const spaces=['cramped','roomy','vast'],orders=['empower','craft','research','trade','recruit','harvest'];
function projectFields(kind,v,resolve){
 const fields=[];
 const ptr=k=>String(k).replace(/~/g,'~0').replace(/\//g,'~1');
 const size=x=>['T','S','M','L','H','G'].includes(x);
 const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e12;
 const flatNumbers=(x,keys)=>rec(x)&&Object.keys(x).length>0&&Object.keys(x).every(k=>keys.includes(k)&&number(x[k]));
 const add=(path,raw,status,projection)=>fields.push({path,rawFingerprint:digest(raw),status,...(projection?{projection}:{}),mechanicalEffectAuthorized:false});
 const literal=(path,raw,ok)=>add(path,raw,ok?'literalVerified':'fieldPending',ok?{value:clone(raw)}:undefined);
 function list(path,value,validator){
  if(value===undefined)return;
  if(!Array.isArray(value)||!value.length){add(path,value,'fieldPending');return;}
  value.forEach((x,i)=>literal(path+'/'+i,x,validator(x)));
 }
 function reference(path,raw,result,extra){
  const direct=['resolvedIdentity','resolvedReferenceIdentity'].includes(result.status);
  const candidate=['defaultIdentityCandidate','defaultReferenceIdentityCandidate'].includes(result.status);
  add(path,raw,direct?'identityVerified':candidate?'defaultCandidate':'fieldPending',{...extra,identity:clone(result),effectiveRedirect:'notEstablished'});
 }
 if(kind==='action'){
  if(v.time===undefined)add('/time',null,'fieldPending');
  else list('/time',v.time,x=>rec(x)&&Object.keys(x).length===2&&integer(x.number)&&x.number>0&&['action','bonus','reaction'].includes(x.unit));
  if(v.seeAlsoAction!==undefined){
   if(Array.isArray(v.seeAlsoAction))v.seeAlsoAction.forEach((x,i)=>text(x)?reference('/seeAlsoAction/'+i,x,resolve('action',x.split('|'))):add('/seeAlsoAction/'+i,x,'fieldPending'));
   else add('/seeAlsoAction',v.seeAlsoAction,'fieldPending');
  }
  if(v.fromVariant!==undefined)add('/fromVariant',v.fromVariant,'fieldPending');
 }else if(kind==='facility'){
  literal('/facilityType',v.facilityType,['basic','special'].includes(v.facilityType));
  if(v.level!==undefined)literal('/level',v.level,[5,9,13,17].includes(v.level));
  list('/space',v.space,x=>spaces.includes(x));
  list('/orders',v.orders,x=>orders.includes(x));
  list('/hirelings',v.hirelings,x=>rec(x)&&Object.keys(x).every(k=>['exact','min','space'].includes(k))&&Number(Object.hasOwn(x,'exact'))+Number(Object.hasOwn(x,'min'))===1&&integer(x.exact??x.min)&&(x.exact??x.min)>0&&(!Object.hasOwn(x,'space')||spaces.includes(x.space)));
  // Prerequisite shapes remain visible and pending; no assumed eligibility.
  if(v.prerequisite!==undefined)add('/prerequisite',v.prerequisite,'fieldPending');
 }else if(['status','disease'].includes(kind)){
  if(v.type!==undefined)literal('/type',v.type,text(v.type));
  if(v.entries!==undefined)add('/entries',v.entries,'fieldPending');
  // Keep prose pending while qualifying explicit inline references only.
  // Paths refer to physical string leaves, with original tag offsets.
  function walk(x,path,depth){
   if(depth>32)return;
   if(Array.isArray(x)){x.forEach((y,i)=>walk(y,path+'/'+i,depth+1));return;}
   if(rec(x)){for(const [k,y] of Object.entries(x))walk(y,path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1'),depth+1);return;}
   if(typeof x!=='string'||!x.includes('{@'))return;
   const parsed=scan(x);if(parsed.error)return;
   for(const n of parsed.nodes)if(n.depth===0&&['condition','status','disease','spell'].includes(n.tag))
    reference(path+'@'+n.start,n.raw,resolve(n.tag,n.parts),{start:n.start,end:n.end,entryFingerprint:digest(x),scope:'inlineRuleIdentityOnly'});
  }
  if(v.entries!==undefined)walk(v.entries,'/entries',0);
 }else if(['trap','hazard'].includes(kind)){
  if(v.trapHazType!==undefined)literal('/trapHazType',v.trapHazType,['MECH','SMPL','TRP','HAUNT','MAG','CMPX','WLD','WTH','ENV','EST','GEN'].includes(v.trapHazType));
  list('/rating',v.rating,x=>rec(x)&&Object.keys(x).length===2&&[1,2,3,4].includes(x.tier)&&['nuisance','setback','moderate','dangerous','deadly'].includes(x.threat));
  if(v.initiative!==undefined)literal('/initiative',v.initiative,integer(v.initiative));
  list('/duration',v.duration,x=>rec(x)&&Object.keys(x).length===1&&x.type==='instant');
  for(const k of ['entries','effect','trigger','countermeasures','eActive','eDynamic','eConstant','hauntBonus','initiativeNote'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
 }else if(kind==='vehicle'){
  literal('/vehicleType',v.vehicleType,['OBJECT','SHIP','SPELLJAMMER','INFWAR','ELEMENTAL_AIRSHIP','CREATURE'].includes(v.vehicleType));
  list('/terrain',v.terrain,x=>['sea','air','space','land'].includes(x));
  if(Array.isArray(v.size))list('/size',v.size,size);else if(v.size!==undefined)literal('/size',v.size,size(v.size));
  for(const k of ['capCrew','capPassenger','capCreature','capCargo','cost','weight','ac','hp','str','dex','con','int','wis','cha'])if(v[k]!==undefined)literal('/'+k,v[k],number(v[k])&&(!['capCrew','capPassenger','capCreature','ac','hp','str','dex','con','int','wis','cha'].includes(k)||Number.isSafeInteger(v[k]))&&(!['str','dex','con','int','wis','cha'].includes(k)||v[k]<=30));
  for(const k of ['speed','pace'])if(v[k]!==undefined)literal('/'+k,v[k],number(v[k])||flatNumbers(v[k],['walk','fly','swim','climb','burrow']));
  if(v.hull!==undefined){
   if(!rec(v.hull))add('/hull',v.hull,'fieldPending');
   else for(const [k,x] of Object.entries(v.hull))literal('/hull/'+k.replace(/~/g,'~0').replace(/\//g,'~1'),x,['ac','hp','dt'].includes(k)&&Number.isSafeInteger(x)&&number(x));
  }
  for(const k of ['control','movement','weapon','station']){
   if(v[k]===undefined)continue;
   if(!Array.isArray(v[k])||!v[k].length){add('/'+k,v[k],'fieldPending');continue;}
   v[k].forEach((component,i)=>{
    const path='/'+k+'/'+i;
    if(!rec(component)||!text(component.name)){add(path,component,'fieldPending');return;}
    for(const [field,x] of Object.entries(component)){
     const at=path+'/'+ptr(field);
     if(field==='name')literal(at,x,text(x));
     else if(['ac','hp','dt','crew','count'].includes(field))literal(at,x,Number.isSafeInteger(x)&&number(x));
     else if(field==='size')literal(at,x,size(x));
     else add(at,x,'fieldPending');
    }
   });
  }
  for(const k of ['immune','conditionImmune','dimensions','actionThresholds','capCrewNote','entries','action','actionStation','reaction','trait','type'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
 }else if(kind==='vehicleUpgrade'){
  list('/upgradeType',v.upgradeType,x=>['IWM:W','SHP:W','SHP:O','IWM:A','SHP:H','SHP:M','SHP:F','IWM:G'].includes(x));
  if(v.entries!==undefined)add('/entries',v.entries,'fieldPending');
 }else if(kind==='object'){
  literal('/objectType',v.objectType,['U','SW','GEN'].includes(v.objectType));
  list('/size',v.size,size);
  for(const k of ['ac','hp','str','dex','con','int','wis','cha'])if(v[k]!==undefined)literal('/'+k,v[k],Number.isSafeInteger(v[k])&&number(v[k])&&(!['str','dex','con','int','wis','cha'].includes(k)||v[k]<=30));
  if(v.speed!==undefined)literal('/speed',v.speed,number(v.speed)||flatNumbers(v.speed,['walk','fly','swim','climb','burrow']));
  for(const k of ['entries','actionEntries','immune','conditionImmune','resist','vulnerable','senses','isNpc'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
 }else if(kind==='psionic'){
  literal('/type',v.type,['D','T'].includes(v.type));
  if(v.order!==undefined)literal('/order',v.order,['Immortal','Awakened','Avatar','Wu Jen','Nomad'].includes(v.order));
  for(const k of ['focus','entries'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
  function modes(value,path,depth){
   if(value===undefined)return;
   if(!Array.isArray(value)||!value.length||depth>1){add(path,value,'fieldPending');return;}
   value.forEach((mode,i)=>{
    const at=path+'/'+i;
    if(!rec(mode)||!text(mode.name)){add(at,mode,'fieldPending');return;}
    for(const [k,x] of Object.entries(mode)){
     const p=at+'/'+ptr(k);
     if(k==='name')literal(p,x,text(x));
     else if(k==='cost')literal(p,x,rec(x)&&Object.keys(x).length===2&&integer(x.min)&&integer(x.max)&&x.min>=1&&x.max<=7&&x.min<=x.max);
     else if(k==='concentration')literal(p,x,rec(x)&&Object.keys(x).length===2&&integer(x.duration)&&x.duration>0&&['hr','min','rnd'].includes(x.unit));
     else if(k==='submodes')modes(x,p,depth+1);
     else add(p,x,'fieldPending');
    }
   });
  }
  modes(v.modes,'/modes',0);
 }else if(kind==='charoption'){
  list('/optionType',v.optionType,x=>['CS','SG','RF:B','DG'].includes(x));
  for(const k of ['prerequisite','entries','reprintedAs'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
 }else if(kind==='encounter'){
  if(!Array.isArray(v.tables)||!v.tables.length)add('/tables',v.tables??null,'fieldPending');
  else v.tables.forEach((table,i)=>{
   const at='/tables/'+i;
   if(!rec(table)){add(at,table,'fieldPending');return;}
   const dice=typeof table.diceExpression==='string'?/^(?:1)?d([1-9]\d{0,2})$/.exec(table.diceExpression):null;
   const sides=dice?Number(dice[1]):0;
   if(table.diceExpression!==undefined)literal(at+'/diceExpression',table.diceExpression,!!dice);
   for(const k of ['minlvl','maxlvl'])if(table[k]!==undefined)literal(at+'/'+k,table[k],integer(table[k])&&table[k]>=1&&table[k]<=20);
   if(Array.isArray(table.table)&&table.table.length){
    const seen=new Set();let valid=!!dice&&sides<=1000;
    for(const row of table.table){
     if(!rec(row)||!Number.isSafeInteger(row.min)||!Number.isSafeInteger(row.max)||row.min<1||row.max<row.min||row.max>sides||!text(row.result)){valid=false;continue;}
     for(let n=row.min;n<=row.max;n++){if(seen.has(n))valid=false;seen.add(n);}
    }
    valid=valid&&seen.size===sides;
    add(at+'/table',table.table,valid?'literalVerified':'fieldPending',valid?{value:clone(table.table),intervals:{sides,coverage:'completeDisjoint',randomRollAuthorized:false}}:undefined);
   }else if(table.table!==undefined)add(at+'/table',table.table,'fieldPending');
   for(const [k,x] of Object.entries(table))if(!['diceExpression','minlvl','maxlvl','table'].includes(k))add(at+'/'+ptr(k),x,'fieldPending');
  });
 }else if(kind==='itemEntry'){
  if(v.entriesTemplate!==undefined){
   add('/entriesTemplate',v.entriesTemplate,'fieldPending');
   function walk(x,path,depth){
    if(depth>32)return;
    if(Array.isArray(x)){x.forEach((y,i)=>walk(y,path+'/'+i,depth+1));return;}
    if(rec(x)){for(const [k,y] of Object.entries(x))walk(y,path+'/'+ptr(k),depth+1);return;}
    if(typeof x!=='string')return;
    for(const m of x.matchAll(/\{\{([^{}]+)\}\}/g)){
     const token=m[1],known=['item.detail1','item.detail2','item.resist'].includes(token);
     add(path+'@'+m.index,m[0],known?'literalVerified':'fieldPending',known?{value:m[0],templateToken:token,interpolationAuthorized:false}:undefined);
    }
   }
   walk(v.entriesTemplate,'/entriesTemplate',0);
  }
 }else if(['makebrewCreatureTrait','makebrewCreatureAction'].includes(kind)){
  if(v.entries!==undefined){
   add('/entries',v.entries,'fieldPending');
   if(Array.isArray(v.entries))v.entries.forEach((entry,i)=>{
    if(typeof entry!=='string')return;
    for(const m of entry.matchAll(/<\$([^$<>]+)\$>/g)){
     const token=m[1],known=/^(?:short_name|title_short_name|(?:dc|to_hit|damage_mod)__(?:str|dex|con|int|wis|cha)|damage_avg__\d+(?:\.\d+)?\+(?:str|dex|con|int|wis|cha))$/.test(token);
     add('/entries/'+i+'@'+m.index,m[0],known?'literalVerified':'fieldPending',known?{value:m[0],templateToken:token,interpolationAuthorized:false}:undefined);
    }
   });
  }
 }else if(['monsterTemplate','legendaryGroupTemplate'].includes(kind)){
  if(v.crMin!==undefined)literal('/crMin',v.crMin,typeof v.crMin==='string'&&/^(?:[0-9]|[12][0-9]|30)$/.test(v.crMin));
  for(const k of ['prerequisite','ref','alias'])if(v[k]!==undefined)add('/'+k,v[k],'fieldPending');
  if(v.apply!==undefined){
   if(!rec(v.apply)){add('/apply',v.apply,'fieldPending');}
   else for(const [k,x] of Object.entries(v.apply)){
    if(k==='_root'&&rec(x)){
     for(const [field,y] of Object.entries(x)){
      const ok=field==='size'&&Array.isArray(y)&&y.length>0&&y.every(size)||field==='speed'&&flatNumbers(y,['walk','fly','swim','climb','burrow'])||field==='int'&&integer(y)&&y<=30;
      literal('/apply/_root/'+ptr(field),y,ok);
     }
    }else if(k==='_mod'&&rec(x)){
     const modes=['appendIfNotExistsArr','appendArr','addSenses','replaceTxt','removeArr','addSkills','maxSize','scalarMultXp','scalarMultProp','prefixSuffixStringProp','scalarAddProp','scalarAddHit','scalarAddDc','prependArr'];
     for(const [field,y] of Object.entries(x)){
      const path='/apply/_mod/'+ptr(field);
      const operations=Array.isArray(y)?y:[y];
      operations.forEach((op,i)=>{
       const at=path+(Array.isArray(y)?'/'+i:'');
       add(at,op,'fieldPending');
       if(rec(op)&&Object.hasOwn(op,'mode'))literal(at+'/mode',op.mode,modes.includes(op.mode));
      });
     }
    }else add('/apply/'+ptr(k),x,'fieldPending');
   }
  }
 }else if(['individual','hoard','dragon','gems','artObjects','magicItems','dragonMundaneItems'].includes(kind)){
  function coins(path,value){
   if(!rec(value)){add(path,value,'fieldPending');return;}
   for(const [k,x] of Object.entries(value)){
    const m=typeof x==='string'?/^([1-9]\d?)d([1-9]\d?)(?:\*([1-9]\d{0,4}))?$/.exec(x):null;
    const ok=['cp','sp','ep','gp','pp'].includes(k)&&m&&Number(m[1])<=20&&[4,6,8,10,12,20,100].includes(Number(m[2]));
    add(path+'/'+ptr(k),x,ok?'literalVerified':'fieldPending',ok?{value:x,dice:{count:Number(m[1]),sides:Number(m[2]),multiplier:Number(m[3]??1)},randomRollAuthorized:false}:undefined);
   }
  }
  function intervals(path,rows){
   if(!Array.isArray(rows)||!rows.length){add(path,rows,'fieldPending');return;}
   const seen=new Set();let valid=true;
   for(const row of rows){
    if(!rec(row)||!Number.isSafeInteger(row.min)||!Number.isSafeInteger(row.max)||row.min<1||row.max<row.min||row.max>100){valid=false;continue;}
    for(let n=row.min;n<=row.max;n++){if(seen.has(n))valid=false;seen.add(n);}
   }
   valid=valid&&seen.size===100;
   add(path,rows,valid?'literalVerified':'fieldPending',valid?{value:clone(rows),intervals:{sides:100,coverage:'completeDisjoint',randomRollAuthorized:false,scope:'percentileDeclarationOnly'}}:undefined);
  }
  for(const k of ['crMin','crMax'])if(v[k]!==undefined)literal('/'+k,v[k],integer(v[k])&&v[k]<=30);
  if(v.type!==undefined)literal('/type',v.type,number(v.type)||text(v.type));
  if(v.coins!==undefined)coins('/coins',v.coins);
  if(['individual','hoard','magicItems'].includes(kind)&&v.table!==undefined){
   intervals('/table',v.table);
   if(Array.isArray(v.table))v.table.forEach((row,i)=>{
    if(!rec(row))return;
    if(row.coins!==undefined)coins('/table/'+i+'/coins',row.coins);
    for(const k of ['choose','gems','artObjects','magicItems','table'])if(row[k]!==undefined)add('/table/'+i+'/'+k,row[k],'fieldPending');
   });
  }else if(['gems','artObjects'].includes(kind)&&v.table!==undefined)list('/table',v.table,text);
  else if(kind==='dragon'){
   for(const k of ['dragonMundaneItems','gems','artObjects','magicItems'])if(v[k]!==undefined){
    add('/'+k,v[k],'fieldPending');
    const values=Array.isArray(v[k])?v[k]:[v[k]];
    values.forEach((entry,i)=>{if(rec(entry)&&entry.typeTable!==undefined)intervals('/'+k+(Array.isArray(v[k])?'/'+i:'')+'/typeTable',entry.typeTable);});
   }
  }else if(kind==='dragonMundaneItems'){
   for(const k of ['min','max'])if(v[k]!==undefined)literal('/'+k,v[k],integer(v[k])&&v[k]>=1&&v[k]<=100);
   if(v.item!==undefined)literal('/item',v.item,text(v.item));
  }
  if(v.reprintedAs!==undefined)add('/reprintedAs',v.reprintedAs,'fieldPending');
 }else if(kind==='itemTypeAdditionalEntries'){
  if(v.appliesTo!==undefined)literal('/appliesTo',v.appliesTo,typeof v.appliesTo==='string'&&/^[A-Z][A-Z0-9:]*\|[A-Za-z0-9]+$/.test(v.appliesTo));
  if(v.entries!==undefined)add('/entries',v.entries,'fieldPending');
 }else{
  literal('/type',v.type,text(v.type));
  if(v.signatureSpells!==undefined){
   const s=v.signatureSpells;
   if(!rec(s)||typeof s.entry!=='string')add('/signatureSpells',s,'fieldPending');
   else{
    const parsed=scan(s.entry);
    if(parsed.error||!parsed.nodes.length)add('/signatureSpells/entry',s.entry,'fieldPending');
    else for(const n of parsed.nodes){
     if(n.tag==='spell'&&n.depth===0)reference('/signatureSpells/entry@'+n.start,n.raw,resolve('spell',n.parts),{start:n.start,end:n.end,entryFingerprint:digest(s.entry),scope:'inlineSignatureSpellIdentityOnly'});
     else if(n.depth===0)add('/signatureSpells/entry@'+n.start,n.raw,'fieldPending');
    }
   }
  }
  for(const key of ['abilityEntry','goal','cultists'])if(v[key]!==undefined)add('/'+key,v[key],'fieldPending');
 }
 // Publication relationships remain evidence only, separate from identity.
 if(['status','disease','trap','hazard','vehicle','vehicleUpgrade','object'].includes(kind)&&v.reprintedAs!==undefined)add('/reprintedAs',v.reprintedAs,'fieldPending');
 return fields;
}
function buildReferenceRuleContext(plan,manifest,index,referenceEndpoints,referencePacks){
 const rows=new Map(plan.rows.filter(r=>Object.hasOwn(paths,r.kind)).map(r=>[coord(r),r])),ledger=new Map(manifest.ledger.filter(l=>rows.has(l.coordinate)).map(l=>[l.coordinate,l]));
 const endpoints=new Map(referenceEndpoints.filter(r=>Object.hasOwn(paths,r.kind)).map(r=>[r.id,r])),owners=new Map(),fields=new Map();
 const summary={rows:0,supportedRows:0,unsupportedRows:0,fields:0,literalVerified:0,identityVerified:0,defaultCandidate:0,fieldPending:0,byKind:{},byKindFields:{},semanticClosureEstablished:0,runtimeEligible:false};
 for(const pack of referencePacks)for(const ref of pack.records){
  if(!Object.hasOwn(paths,ref.kind)||ref.usage!=='mechanicalReferencePending')continue;
  const k=coord(ref.provenance),r=rows.get(k),l=ledger.get(k),o=l?.referenceOutput;
  if(l?.status!=='mechanicalReferencePending')continue; // verified fallback stays outside contract
  assert(r&&r.disposition==='included'&&o?.id===ref.id&&o.packId===pack.id&&o.fingerprint===digest(ref)&&r.valueFingerprint===digest(ref.content)&&!owners.has(ref.id),'functionalReferenceRuleOwnerMismatch');
  const ep=endpoints.get(ref.id),v=ref.content;
  // Explicit Main extra mechanical collections may not be resolver roots.
  // Require their exact sealed physical row and provenance instead.
  const physicalUpgrade=physicalCollections.has(r.kind)&&r.rootArray===true&&r.lane==='otherCollection'&&ref.provenance.kind===r.kind&&ref.provenance.commit===plan.commits?.main&&ref.provenance.blob===r.blob&&ref.provenance.inputFingerprint===r.valueFingerprint&&ref.sourceId===r.sourceId&&ref.activation==='review-required'&&ref.mechanicallyExecutable===false;
  const supported=r.origin==='main'&&r.path===paths[r.kind]&&((ep&&coord(ep)===k)||physicalUpgrade)&&rec(v)&&!['_copy','_versions','_mod','_templates'].some(x=>Object.hasOwn(v,x));
  const adapter={id:ref.id,provenance:{origin:'5etools'},source:{rulesEra:'unknown'}};
  const values=supported?projectFields(ref.kind,v,(tag,parts)=>resolveUid(adapter,index,tag,parts,{allowDisplay:true})):[],ownerFields=[];
  for(const field of values){
   const f=seal({...field,ownerId:ref.id,ownerInputFingerprint:r.valueFingerprint});
   const key=JSON.stringify([ref.id,f.path]);assert(!fields.has(key),'functionalReferenceRuleDuplicateField');fields.set(key,f);ownerFields.push(f);
   summary.fields++;summary[f.status]++;
  }
  const owner=seal({referenceId:ref.id,coordinate:k,kind:ref.kind,inputFingerprint:r.valueFingerprint,status:supported?'fieldsObserved':'unsupportedOwner',fields:ownerFields});
  owners.set(ref.id,owner);summary.rows++;summary[supported?'supportedRows':'unsupportedRows']++;
  summary.byKind[ref.kind]=(summary.byKind[ref.kind]||0)+1;
  summary.byKindFields[ref.kind]=(summary.byKindFields[ref.kind]||0)+ownerFields.length;
 }
 for(const [k,l] of ledger)if(l.status==='mechanicalReferencePending')assert(owners.has(l.referenceOutput?.id),'functionalReferenceRuleCoverageMismatch');
 assert(summary.rows===summary.supportedRows+summary.unsupportedRows&&summary.fields===summary.literalVerified+summary.identityVerified+summary.defaultCandidate+summary.fieldPending,'functionalReferenceRuleCoverageMismatch');
 const prepared=seal({schemaVersion:'dnd-upstream-reference-rule-context.v1',bindings:{inputPlan:plan.fingerprint,manifest:manifest.fingerprint},summary,owners:[...owners.values()].sort((a,b)=>cmp(a.coordinate,b.coordinate)),semanticClosure:'notEstablished',runtimeEligible:false,executable:false});
 function decide(q){
  assert(q?.schemaVersion==='dnd-upstream-reference-rule-request.v1'&&q.contextFingerprint===prepared.fingerprint&&typeof q.ownerId==='string'&&typeof q.path==='string'&&['2014','2024'].includes(q.rulesEra),'functionalReferenceRuleRequestInvalid');
  const f=fields.get(JSON.stringify([q.ownerId,q.path])),review=q.review;
  if(review!==undefined)assert(f&&review.fieldFingerprint===f.fingerprint&&review.rulesEra===q.rulesEra&&review.scope==='literalFieldLookupOnly'&&typeof review.compatible==='boolean'&&[review.reviewer,review.reason,review.ruleReference].every(text),'functionalReferenceRuleReviewMismatch');
  let status='contextPending',reason='fieldUnavailable',result;
  if(f){
   if(!['literalVerified','identityVerified'].includes(f.status))reason='fieldEvidencePending';
   else if(!review)reason='editionReviewPending';
   else if(!review.compatible){status='contextNotSatisfied';reason='editionDeclined';}
   else{status='contextSatisfied';reason='reviewedFieldMatched';result=f;}
  }
  return {status,reason,result};
 }
 function evaluate(q){
  const {status,reason,result}=decide(q);
  return seal({schemaVersion:'dnd-upstream-reference-rule-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result:clone(result)}:{}),eligibilityAuthorized:false,grantAuthorized:false,mechanicalEffectAuthorized:false,writeAuthorized:false,runtimeEligible:false,executable:false});
 }
 function evaluateInterval(q){
  assert(q?.schemaVersion==='dnd-upstream-reference-interval-request.v1'&&Number.isSafeInteger(q.roll),'functionalReferenceIntervalRequestInvalid');
  // Reuse the exact review gate without cloning/hashing the entire table per face.
  const lookup=decide({...q,schemaVersion:'dnd-upstream-reference-rule-request.v1'});
  const f=fields.get(JSON.stringify([q.ownerId,q.path])),interval=f?.projection?.intervals;
  let status=lookup.status,reason=lookup.reason,result;
  if(status==='contextSatisfied'){
   if(!interval){status='contextPending';reason='intervalUnavailable';}
   else if(q.roll<1||q.roll>interval.sides){status='contextNotSatisfied';reason='rollOutOfRange';}
   else{
    const matches=f.projection.value.map((row,ordinal)=>({row,ordinal})).filter(x=>x.row.min<=q.roll&&x.row.max>=q.roll);
    assert(matches.length===1,'functionalReferenceIntervalMismatch');
    status='contextSatisfied';reason='reviewedIntervalMatched';result={...clone(matches[0]),roll:q.roll,fieldFingerprint:f.fingerprint};
   }
  }
  return seal({schemaVersion:'dnd-upstream-reference-interval-result.v1',contextFingerprint:prepared.fingerprint,requestFingerprint:digest(q),status,reason,...(result?{result}:{}),randomRollAuthorized:false,grantAuthorized:false,inventoryWriteAuthorized:false,mechanicalEffectAuthorized:false,runtimeEligible:false,executable:false});
 }
 return {prepared:clone(prepared),evaluate,evaluateInterval};
}
module.exports={buildReferenceRuleContext,projectFields};
