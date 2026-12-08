import { compendiumImportV3Schema, type CompendiumImportV3Input, type CompendiumImportItemV3Input } from './importV3Schemas';
import { compendiumImportV2Schema, type CompendiumImportV2Input } from './importV2Schemas';
import { IMPORT_TEMPLATE_VERSION_V2 } from './importVersions';
import { analyzeCompendiumImportV2Semantics, type ImportSemanticValidationOptions } from './importSemanticValidation';

export interface V3StagingIssue {
  severity:'error'|'warning';
  code:string;
  message:string;
  itemId?:string;
}
type Source = CompendiumImportV3Input['source'];
const projectSource = (source:Source) => ({
  ...source,
  rulesEra: source.rulesEra === '2014' ? 'legacy' : source.rulesEra === '2024' ? '2024' : undefined,
  // Staging never promotes active or unknown-edition content.
  status: source.status === 'disabled' ? 'disabled' : 'needsReview'
});
/** Compatibility probe only. Not an import or storage boundary. */
export const projectV3ToV2ForValidation = (pack:CompendiumImportV3Input):CompendiumImportV2Input =>
  compendiumImportV2Schema.parse({
    templateVersion:IMPORT_TEMPLATE_VERSION_V2,
    id:pack.id,
    source:projectSource(pack.source),
    metadata:{...pack.metadata,v3:{contractRevision:pack.contractRevision,source:pack.source}},
    items:pack.items.map(({identity,precedence,provenance,source,metadata,...item}) => ({
      ...item,source:projectSource(source),
      metadata:{...metadata,v3:{identity,precedence,provenance,source}}
    }))
  });

export const validateV3Precedence = (pack:CompendiumImportV3Input):V3StagingIssue[] => {
  const issues:V3StagingIssue[] = [];
  const byId = new Map<string,CompendiumImportItemV3Input>();
  const add = (severity:V3StagingIssue['severity'],code:string,message:string,itemId?:string) =>
    issues.push({severity,code,message,itemId});
  for (const item of pack.items) {
    if (byId.has(item.id)) add('error','V3_DUPLICATE_ID','Duplicate physical ID',item.id);
    else byId.set(item.id,item);
    if (item.identity.precedenceScope !== item.source.precedenceScope)
      add('error','V3_SCOPE_MISMATCH','Identity scope differs from source scope',item.id);
    if (item.source.rulesEra === 'unknown')
      add('warning','V3_UNKNOWN_ERA','Edition must be classified before activation',item.id);
  }
  const edges = new Map<string,string[]>();
  for (const item of pack.items) {
    const seen = new Set<string>();
    const p = item.precedence;
    const groups = [['supersedes',p.supersedes],['reprints',p.reprints],['coexists',p.coexistsWith]] as const;
    if (p.relation === 'original' && groups.some(([,ids]) => ids.length))
      add('error','V3_ORIGINAL_HAS_RELATIONS','Original relation cannot declare precedence targets',item.id);
    if ((p.relation === 'supersedes' && !p.supersedes.length) ||
        (p.relation === 'reprint' && !p.reprints.length) ||
        (p.relation === 'coexists' && !p.coexistsWith.length))
      add('error','V3_RELATION_MISSING_TARGET','Declared relation requires a target',item.id);
    if (p.relation === 'unresolved')
      add('warning','V3_UNRESOLVED_PRECEDENCE','Precedence requires editorial review',item.id);
    for (const [relation,ids] of groups) for (const id of ids) {
      if (id === item.id) add('error','V3_SELF_RELATION','Self-referential precedence',item.id);
      if (seen.has(id)) add('error','V3_DUPLICATE_TARGET','Target repeated across relations: '+id,item.id);
      seen.add(id);
      const target = byId.get(id);
      if (!target) {
        add('warning','V3_EXTERNAL_PRECEDENCE','Target needs cross-pack resolution: '+id,item.id);
        continue;
      }
      if (relation !== 'coexists' && (item.kind !== target.kind ||
        item.identity.canonicalKey !== target.identity.canonicalKey ||
        item.identity.precedenceScope !== target.identity.precedenceScope))
        add('error','V3_INCOMPATIBLE_PRECEDENCE','Target kind, canonical key or scope differs: '+id,item.id);
      if (relation === 'supersedes') {
        if (item.source.rulesEra === 'unknown' || item.source.rulesEra !== target.source.rulesEra)
          add('error','V3_CROSS_ERA_SUPERSEDES','Supersedes requires same known rules era',item.id);
        const a = item.source.publication, b = target.source.publication;
        if (a.precision === 'day' && b.precision === 'day' && a.date < b.date ||
            a.year !== null && b.year !== null && a.year < b.year)
          add('error','V3_OLDER_SUPERSEDES_NEWER','Older publication cannot supersede newer target',item.id);
        edges.set(item.id,[...(edges.get(item.id) || []),id]);
      }
    }
  }
  // Kahn traversal detects cycles without recursion on large packs.
  const indegree = new Map([...byId.keys()].map(id => [id,0]));
  for (const targets of edges.values()) for (const id of targets) indegree.set(id,(indegree.get(id) ?? 0)+1);
  const queue = [...indegree].filter(([,n]) => n===0).map(([id]) => id);
  for (let i=0;i<queue.length;i++) for (const id of edges.get(queue[i]) || []) {
    const n = (indegree.get(id) ?? 0)-1; indegree.set(id,n);
    if (n===0) queue.push(id);
  }
  if (queue.length !== byId.size) add('error','V3_SUPERSEDES_CYCLE','Cycle in local supersedes graph');
  return issues;
};

const record = (value:unknown):Record<string,unknown>|undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : undefined;
const alternativeAccessKinds = new Set(['subclass','classVariant','feat','reward','background','optionalfeature','race']);

// An empty direct class list is legitimate for an upstream spell with explicit
// alternative grants. Admit it only as a non-active V3 review record. A label
// alone, unknown access group, or active/manual/legacy record cannot waive V2.
function reviewOnlyAlternativeSpellIds(pack:CompendiumImportV3Input):Set<string> {
  const ids = new Set<string>();
  if (pack.source.status !== 'needsReview' || pack.metadata?.activation !== 'review-required') return ids;
  for (const item of pack.items) {
    if (item.kind !== 'spell' || item.source.status !== 'needsReview' ||
        item.provenance.origin !== '5etools' || item.provenance.repository !== '5etools-mirror-3/5etools-src' ||
        item.payload.classes.length !== 0 || (item.payload.classIds?.length ?? 0) !== 0) continue;
    const notes = item.metadata?.reviewCodes;
    if (!Array.isArray(notes) || !notes.includes('alternativeSpellAccessPending')) continue;
    const upstream = record(item.payload.mechanics?.upstreamSpell), policy = record(upstream?.accessPolicy), access = record(upstream?.access);
    if (!upstream || !policy || !access ||
        policy.status !== 'alternativeGrantReviewPending' || policy.directClassAccess !== 'notObserved' ||
        !Array.isArray(upstream.selectedClassAccess) || upstream.selectedClassAccess.length !== 0 ||
        (access.class !== undefined && (!record(access.class) || Object.keys(record(access.class)!).length !== 0))) continue;
    const observed = Object.keys(access).filter(key => {
      const group = record(access[key]);
      return alternativeAccessKinds.has(key) && !!group && Object.values(group).some(value => {
        const bySource = record(value);
        return !!bySource && Object.keys(bySource).length > 0;
      });
    }).sort();
    const claimed = policy.alternativeKinds;
    if (!observed.length || !Array.isArray(claimed) || claimed.length !== observed.length ||
        !observed.every((kind,index) => claimed[index] === kind)) continue;
    ids.add(item.id);
  }
  return ids;
}

// The sole observed Main exception is the classic PHB Net. Do not generalize
// the absence of damage to missing/invalid data or to the revised equipment.
// An unresolved weapon is not a non-damaging weapon. Independently
// reconstruct the reason from the retained raw scalar declarations.
const supportedWeaponDamage=/^(?:[1-9]\d*d(?:4|6|8|10|12|20|100)|[1-9]\d*)$/i;
const supportedWeaponDamageTypes=new Set(['A','B','C','F','O','L','N','P','I','Y','R','S','T']);
function needsCustomCurrencyReview(item:CompendiumImportItemV3Input):boolean {
  if(!['equipment','magicItem','weapon','armor'].includes(item.kind))return false;
  const raw=record(record(record(item.payload)?.mechanics)?.upstreamItem);
  return item.metadata?.homebrewCustomCurrencyReview!==undefined||(Array.isArray(item.metadata?.reviewCodes)&&item.metadata.reviewCodes.includes('homebrewCustomCurrencyReviewPending'))||
    item.provenance.origin==='homebrew'&&!!raw&&Object.hasOwn(raw,'currencyConversion');
}
function isReviewOnlyCustomCurrency(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if((item.kind!=='equipment'&&item.kind!=='magicItem')||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined||item.metadata?.variantTemplateKey!==undefined||item.payload.cost!==undefined)return false;
  const mechanics=record(item.payload.mechanics),raw=record(mechanics?.upstreamItem),review=record(item.metadata?.homebrewReview),e=record(item.metadata?.homebrewCustomCurrencyReview),m=record(e?.metadata),meta=record(m?.value),defs=record(meta?.currencyConversions);
  if(!raw||raw.name!==item.name||raw.source!==item.provenance.sourceCode||typeof raw.currencyConversion!=='string'||!raw.currencyConversion||raw.currencyConversion.trim()!==raw.currencyConversion||raw.weapon===true||raw.armor===true||typeof raw.type==='string'&&['M','R','LA','MA','HA','S'].includes(raw.type.split('|')[0])||mechanics?.baseEquipment!==undefined||
     ['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))||!review||review.activation!=='review-required'||review.distribution!=='blocked'||review.sourceId!==item.source.id||review.path!==item.provenance.path||review.blob!==item.provenance.blob||review.rulesEra!==item.source.rulesEra||review.classification!==item.source.contentType||
     !e||e.status!=='localCurrencyDefinitionReview'||e.currencyId!==raw.currencyConversion||e.costConversionAuthorized!==false||e.activation!=='review-required'||e.runtimeEligible!==false||typeof e.inputFingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(e.inputFingerprint)||
     !m||m.coordinate!==JSON.stringify(['homebrew',item.provenance.path,'_meta',null])||m.inputFingerprint!==review.fileMetadataFingerprint||typeof m.inputFingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(m.inputFingerprint)||!Array.isArray(meta?.sources)||meta.sources.length!==1||record(meta.sources[0])?.json!==raw.source||!defs||!Object.hasOwn(defs,raw.currencyConversion)||!Array.isArray(e.table)||!e.table.length||JSON.stringify(defs[raw.currencyConversion])!==JSON.stringify(e.table)||(!Array.isArray(item.metadata?.reviewCodes)||!item.metadata.reviewCodes.includes('homebrewCustomCurrencyReviewPending')))return false;
  const coins=new Set<string>();let fallback=0;
  for(const v of e.table){
    const c=record(v);
    if(!c||typeof c.coin!=='string'||!c.coin||c.coin.trim()!==c.coin||coins.has(c.coin.toLowerCase())||typeof c.mult!=='number'||!Number.isFinite(c.mult)||c.mult<=0||Object.keys(c).some(k=>!['coin','mult','isFallback'].includes(k))||Object.hasOwn(c,'isFallback')&&typeof c.isFallback!=='boolean')return false;
    coins.add(c.coin.toLowerCase());if(c.isFallback===true)fallback++;
  }
  return fallback<=1;
}

function isReviewOnlyUnresolvedWeapon(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if(item.kind!=='weapon'||item.payload.damageMode!=='unresolved'||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||
     item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined||item.metadata?.variantTemplateKey!==undefined||item.metadata?.versionOrigin!==undefined)return false;
  const mechanics=record(item.payload.mechanics),raw=record(mechanics?.upstreamItem),review=record(item.metadata?.homebrewReview),e=record(item.metadata?.homebrewWeaponDamageReview),notes=item.metadata?.reviewCodes;
  if(!raw||raw.name!==item.name||raw.source!==item.provenance.sourceCode||raw.weapon!==true||raw.armor===true||raw.magic===true||raw.wondrous===true||typeof raw.type!=='string'||!['M','R'].includes(raw.type.split('|')[0])||
     !['_copy','_versions','_templates','_mod','currencyConversion'].every(k=>!Object.hasOwn(raw,k))||
     !(raw.rarity==='none'||raw.rarity==='unknown'&&raw.mundane!==false||raw.rarity===undefined&&raw.mundane===true)||
     raw.reqAttune===true||typeof raw.reqAttune==='string'&&!!raw.reqAttune.trim()||
     !review||review.activation!=='review-required'||review.distribution!=='blocked'||review.sourceId!==item.source.id||review.path!==item.provenance.path||review.blob!==item.provenance.blob||review.rulesEra!==item.source.rulesEra||review.classification!==item.source.contentType||
     !e||e.activation!=='review-required'||e.runtimeEligible!==false||typeof e.inputFingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(e.inputFingerprint)||!Array.isArray(notes)||!notes.includes('homebrewWeaponDamageReviewPending'))return false;
  const issues:{field:string;reason:string}[]=[];
  const d=raw.dmg1,t=raw.dmgType;
  if(!Object.hasOwn(raw,'dmg1'))issues.push({field:'dmg1',reason:'notDeclared'});
  else if(d===null||typeof d==='number'&&Number.isFinite(d)||typeof d==='string'&&!supportedWeaponDamage.test(d.trim()))issues.push({field:'dmg1',reason:'unsupportedLiteral'});
  else if(typeof d!=='string')return false;
  if(!Object.hasOwn(raw,'dmgType'))issues.push({field:'dmgType',reason:'notDeclared'});
  else if(t===null||typeof t==='string'&&!supportedWeaponDamageTypes.has(t))issues.push({field:'dmgType',reason:'unsupportedLiteral'});
  else if(typeof t!=='string')return false;
  return issues.length>0&&JSON.stringify(issues)===JSON.stringify(e.issues)&&
    !['damageFormula','damageDie','damageType','damageAbility','versatileDamageFormula','magicBonus','attacksCount','grantsActions','effectTemplates'].some(k=>Object.hasOwn(item.payload,k));
}

function isReviewOnlyNonDamagingWeapon(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if(item.kind !== 'weapon' || pack.source.status !== 'needsReview' || pack.metadata?.activation !== 'review-required' ||
      item.source.status !== 'needsReview' || item.source.rulesEra !== '2014' || item.source.id !== 'upstream:main:PHB' ||
      item.name !== 'Net' || item.identity.canonicalKey !== 'weapon:net' ||
      item.provenance.origin !== '5etools' || item.provenance.repository !== '5etools-mirror-3/5etools-src' ||
      item.provenance.path !== 'data/items-base.json' || item.provenance.sourceCode !== 'PHB' ||
      item.payload.weaponCategory !== 'martial' || item.payload.damageMode !== 'nonDamaging' ||
      item.payload.weaponType !== 'thrown')return false;
  const notes=item.metadata?.reviewCodes, mechanics=record(item.payload.mechanics), raw=record(mechanics?.upstreamItem);
  return Array.isArray(notes) && notes.includes('nonDamagingWeaponSemanticsPending') &&
    !!raw && raw.name === 'Net' && raw.source === 'PHB' && raw.edition === 'classic' &&
    raw.type === 'R' && raw.rarity === 'none' && raw.weapon === true && raw.net === true &&
    raw.weaponCategory === 'martial' && raw.range === '5/15' &&
    Array.isArray(raw.property) && raw.property.length === 2 && raw.property.includes('S') && raw.property.includes('T') &&
    Array.isArray(raw.entries) && raw.entries.length > 0 &&
    !['dmg1','dmg2','dmgType'].some(key=>Object.prototype.hasOwnProperty.call(raw,key)) &&
    item.payload.range?.normal === 5 && item.payload.range.long === 15 &&
    !['magicBonus','attacksCount','grantsActions','effectTemplates'].some(key=>Object.prototype.hasOwnProperty.call(item.payload,key));
}

// No class-list inheritance from a generated Main lookup. A copy with no
// observed class access can be kept in V3 review, never projected to V2.
function isReviewOnlyClasslessHomebrewCopy(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if(item.kind!=='spell'||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||
     item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||
     item.payload.classes.length!==0||(item.payload.classIds?.length??0)!==0)return false;
  // Capture the narrowed upstream provenance before entering the callback.
  const lineage=item.provenance.lineage;
  const review=record(item.metadata?.homebrewReview),copy=record(item.metadata?.homebrewCopyReview),raw=record(copy?.raw);
  const access=record(item.metadata?.homebrewSpellAccess),resolved=record(item.payload.mechanics?.upstreamSpellRecord);
  const upstream=record(item.payload.mechanics?.upstreamSpell);
  return !!review&&review.activation==='review-required'&&review.distribution==='blocked'&&review.sourceId===item.source.id&&
    review.path===item.provenance.path&&review.blob===item.provenance.blob&&review.rulesEra===item.source.rulesEra&&review.classification===item.source.contentType&&
    !!copy&&copy.activation==='review-required'&&copy.runtimeEligible===false&&!!raw&&!!record(raw._copy)&&
    raw.source===item.provenance.sourceCode&&raw.name===item.name&&!Object.hasOwn(raw,'classes')&&
    !!resolved&&resolved.name===item.name&&resolved.source===item.provenance.sourceCode&&!Object.hasOwn(resolved,'classes')&&
    Array.isArray(copy.chain)&&copy.chain.length>0&&copy.chain.length===lineage.length&&
    copy.chain.every((entry,i)=>{const c=record(entry);return !!c&&typeof c.key==='string'&&
      ['main','homebrew'].includes(String(c.origin))&&lineage[i]===JSON.stringify([c.origin,c.key]);})&&
    !!access&&access.policy==='copyClassAccessNotObserved'&&access.activation==='review-required'&&access.runtimeEligible===false&&
    Array.isArray(access.direct)&&access.direct.length===0&&!!upstream&&Array.isArray(upstream.selectedClassAccess)&&upstream.selectedClassAccess.length===0;
}

// An independently declared Brew spell with qualified but missing class
// identities remains a review record, not a V2 spell or a class grant.
// No component declaration is not a declaration of zero components.
// Exclude the entire spell from V2 projection; do not manufacture flags.
// Exceptional creature stats are retained for consultation only. Do not
// choose a size, clamp a score or expose the record in the V2 probe.
const exceptionalSizeLabels:Record<string,string>={T:'Tiny',S:'Small',M:'Medium',L:'Large',H:'Huge',G:'Gargantuan',V:'Varies'};
function exceptionalCreatureStats(raw:Record<string,unknown>){
  const abilityScores:{field:string;reason:string}[]=[];
  for(const field of ['str','dex','con','int','wis','cha']){
    const v=raw[field];
    if(v===null)abilityScores.push({field,reason:'explicitNull'});
    else if(typeof v==='number'&&Number.isFinite(v)&&(!Number.isInteger(v)||v<1||v>30))abilityScores.push({field,reason:'outsideSupportedScoreDomain'});
  }
  const variableSize=Array.isArray(raw.size)&&raw.size.includes('V')&&raw.size.every(v=>typeof v==='string'&&Object.hasOwn(exceptionalSizeLabels,v));
  return {abilityScores,variableSize};
}
function needsExceptionalCreatureReview(item:CompendiumImportItemV3Input):boolean {
  if(item.kind!=='creatureStatBlock')return false;
  const raw=record(item.payload.mechanics?.upstreamCreature);
  if(item.metadata?.homebrewCreatureExceptionalStatsReview!==undefined)return true;
  if(item.provenance.origin!=='homebrew'||!raw)return false;
  const x=exceptionalCreatureStats(raw);
  return x.variableSize||x.abilityScores.length>0;
}
function isReviewOnlyExceptionalCreature(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if(item.kind!=='creatureStatBlock'||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||
     item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||
     item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined)return false;
  const review=record(item.metadata?.homebrewReview),evidence=record(item.metadata?.homebrewCreatureExceptionalStatsReview),raw=record(item.payload.mechanics?.upstreamCreature),codes=item.metadata?.reviewCodes;
  if(!review||review.activation!=='review-required'||review.distribution!=='blocked'||review.sourceId!==item.source.id||
     review.path!==item.provenance.path||review.blob!==item.provenance.blob||review.rulesEra!==item.source.rulesEra||review.classification!==item.source.contentType||
     !evidence||evidence.activation!=='review-required'||evidence.runtimeEligible!==false||typeof evidence.inputFingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(evidence.inputFingerprint)||
     !raw||raw.name!==item.name||raw.source!==item.provenance.sourceCode||['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))||!Array.isArray(codes))return false;
  const expected=exceptionalCreatureStats(raw);
  if(!expected.abilityScores.length&&!expected.variableSize||JSON.stringify(evidence.abilityScores)!==JSON.stringify(expected.abilityScores)||evidence.variableSize!==expected.variableSize||
     codes.includes('homebrewCreatureAbilityScoreReviewPending')!==!!expected.abilityScores.length||codes.includes('homebrewCreatureVariableSizeReviewPending')!==expected.variableSize)return false;
  // Validate the rest of the score and size shapes too; the exception must
  // not conceal an unrelated malformed value.
  for(const field of ['str','dex','con','int','wis','cha']){
    if(!Object.hasOwn(raw,field)||expected.abilityScores.some(x=>x.field===field))continue;
    const v=raw[field],special=record(v);
    if(!(typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=30)&&!(special&&Object.keys(special).length===1&&typeof special.special==='string'&&special.special.trim()))return false;
  }
  if(expected.abilityScores.length&&['abilityScores','abilities','abilityModifiers'].some(k=>Object.hasOwn(item.payload,k)))return false;
  const rawSizes=typeof raw.size==='string'?[raw.size]:raw.size;
  if(!Array.isArray(rawSizes)||!rawSizes.length||!rawSizes.every(v=>typeof v==='string'&&Object.hasOwn(exceptionalSizeLabels,v)&&(v!=='V'||expected.variableSize)))return false;
  const sizes=rawSizes.map(v=>exceptionalSizeLabels[v as string]);
  return JSON.stringify(item.payload.size)===JSON.stringify(sizes.length===1?sizes[0]:sizes);
}

// Detect the unresolved physical declaration independently of its review
// marker. Removing metadata cannot make an incomplete spell V2-eligible.
function needsIncompleteSpellReview(item:CompendiumImportItemV3Input,field:'components'|'school'):boolean {
  if(item.kind!=='spell')return false;
  const marker=field==='components'?'homebrewSpellComponentsReview':'homebrewSpellCustomSchoolReview';
  const code=field==='components'?'homebrewSpellComponentsReviewPending':'homebrewSpellCustomSchoolReviewPending';
  if(item.metadata?.[marker]!==undefined||Array.isArray(item.metadata?.reviewCodes)&&item.metadata.reviewCodes.includes(code))return true;
  if(item.provenance.origin!=='homebrew'||item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined)return false;
  const raw=record(item.payload.mechanics?.upstreamSpellRecord);
  if(!raw)return false;
  return field==='components'?!Object.hasOwn(raw,'components'):typeof raw.school!=='string'||!['A','C','D','E','V','I','N','T'].includes(raw.school);
}
function isReviewOnlyIncompleteSpell(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input,field:'components'|'school'):boolean {
  if(item.kind!=='spell'||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||
     item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||
     item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined||item.payload[field]!==undefined)return false;
  const review=record(item.metadata?.homebrewReview),evidence=record(field==='components'?item.metadata?.homebrewSpellComponentsReview:item.metadata?.homebrewSpellCustomSchoolReview);
  const raw=record(item.payload.mechanics?.upstreamSpellRecord),upstream=record(item.payload.mechanics?.upstreamSpell);
  const access=record(item.metadata?.homebrewSpellAccess);
  const codes=item.metadata?.reviewCodes;
  if(!review||review.activation!=='review-required'||review.distribution!=='blocked'||review.sourceId!==item.source.id||
     review.path!==item.provenance.path||review.blob!==item.provenance.blob||review.rulesEra!==item.source.rulesEra||review.classification!==item.source.contentType||
     !evidence||evidence.activation!=='review-required'||evidence.runtimeEligible!==false||
     typeof evidence.inputFingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(evidence.inputFingerprint)||
     !raw||raw.name!==item.name||raw.source!==item.provenance.sourceCode||['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))||
     !upstream||!Array.isArray(codes)||
     !access||access.activation!=='review-required'||access.runtimeEligible!==false||!Array.isArray(access.direct))return false;
  if(field==='components'){
    if(evidence.observation!=='componentsNotDeclared'||Object.hasOwn(raw,'components')||Object.hasOwn(upstream,'components')||!codes.includes('homebrewSpellComponentsReviewPending'))return false;
  }else{
    const standard=new Set(['A','C','D','E','V','I','N','T','ABJURATION','CONJURATION','DIVINATION','ENCHANTMENT','EVOCATION','ILLUSION','NECROMANCY','TRANSMUTATION']);
    const m=record(evidence.metadata),meta=record(m?.value),defs=record(meta?.spellSchools),def=record(evidence.definition),source=Array.isArray(meta?.sources)&&meta.sources.length===1?record(meta.sources[0]):undefined;
    if(typeof raw.school!=='string'||!/^[A-Za-z0-9_-]+$/.test(raw.school)||standard.has(raw.school.toUpperCase())||evidence.code!==raw.school||source?.json!==raw.source||
       m?.coordinate!==JSON.stringify(['homebrew',item.provenance.path,'_meta',null])||m?.inputFingerprint!==review.fileMetadataFingerprint||typeof m?.inputFingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(m.inputFingerprint)||!codes.includes('homebrewSpellCustomSchoolReviewPending'))return false;
    if(evidence.status==='localCustomSchoolDefinitionReview'){
      if(!def||typeof def.full!=='string'||!def.full||def.full.trim()!==def.full||standard.has(def.full.toUpperCase())||typeof def.short!=='string'||!def.short||def.short.trim()!==def.short||
         !defs||!Object.hasOwn(defs,raw.school)||JSON.stringify(defs[raw.school])!==JSON.stringify(def))return false;
    }else if(evidence.status==='localCustomSchoolDefinitionNotObserved'){
      if(!meta||Object.hasOwn(meta,'spellSchools')&&!defs||defs&&Object.hasOwn(defs,raw.school)||Object.hasOwn(evidence,'definition')||
         evidence.definitionScope!=='localFileOnly'||evidence.schoolIdentityEstablished!==false)return false;
    }else return false;
  }
  // An omitted spell must still retain the exact direct membership evidence.
  const classes=record(raw.classes);
  if(Object.hasOwn(raw,'classes')&&!classes)return false;
  const direct=classes?.fromClassList;
  if(direct!==undefined&&!Array.isArray(direct))return false;
  const declared=direct??[],observations=access.direct;
  if(observations.length!==declared.length||JSON.stringify(upstream.access)!==JSON.stringify(classes??{}))return false;
  const ids:string[]=[],names:string[]=[];
  for(let n=0;n<declared.length;n++){
    const o=record(observations[n]),c=record(declared[n]);
    if(!o||o.ordinal!==n||o.activation!=='review-required'||JSON.stringify(o.raw)!==JSON.stringify(declared[n]))return false;
    if(o.status==='resolvedIdentity'){
      if(!c||typeof c.name!=='string'||typeof c.source!=='string'||typeof o.targetId!=='string'||!o.targetId||ids.includes(o.targetId))return false;
      ids.push(o.targetId);names.push(c.name);
    }else if(Object.hasOwn(o,'targetId'))return false;
  }
  return JSON.stringify([...ids].sort())===JSON.stringify([...(item.payload.classIds??[])].sort())&&
    JSON.stringify([...new Set(names)].sort())===JSON.stringify([...item.payload.classes].sort())&&
    (ids.length>0||['explicitClassIdentityMissing','directClassListNotObserved'].includes(String(access.policy)));
}

function isReviewOnlyMissingHomebrewClass(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if(item.kind!=='spell'||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||
     item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||
     item.payload.classes.length!==0||(item.payload.classIds?.length??0)!==0||
     item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined)return false;
  const review=record(item.metadata?.homebrewReview),access=record(item.metadata?.homebrewSpellAccess);
  const raw=record(item.payload.mechanics?.upstreamSpellRecord),upstream=record(item.payload.mechanics?.upstreamSpell);
  const classes=record(raw?.classes),direct=classes?.fromClassList;
  if(!review||review.activation!=='review-required'||review.distribution!=='blocked'||review.sourceId!==item.source.id||
     review.path!==item.provenance.path||review.blob!==item.provenance.blob||review.rulesEra!==item.source.rulesEra||review.classification!==item.source.contentType||
     !raw||raw.name!==item.name||raw.source!==item.provenance.sourceCode||
     ['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))||
     !access||access.policy!=='explicitClassIdentityMissing'||access.activation!=='review-required'||access.runtimeEligible!==false||
     !upstream||!Array.isArray(upstream.selectedClassAccess)||upstream.selectedClassAccess.length!==0||
     JSON.stringify(upstream.access)!==JSON.stringify(classes)||
     !Array.isArray(direct)||!direct.length||!Array.isArray(access.direct)||access.direct.length!==direct.length)return false;
  const observations=access.direct;
  return direct.every((value,index)=>{
    const c=record(value),o=record(observations[index]);
    return !!c&&typeof c.name==='string'&&!!c.name.trim()&&typeof c.source==='string'&&!!c.source.trim()&&
      Object.keys(c).every(k=>['name','source'].includes(k))&&!!o&&o.ordinal===index&&o.status==='missingUpstreamIdentity'&&
      o.activation==='review-required'&&!Object.hasOwn(o,'targetId')&&JSON.stringify(o.raw)===JSON.stringify(value);
  });
}

// A direct spell without a declared class list has no class grant. The
// absence is verified against its exact retained raw record, not guessed.
function isReviewOnlyUnlistedHomebrewSpell(pack:CompendiumImportV3Input,item:CompendiumImportItemV3Input):boolean {
  if(item.kind!=='spell'||pack.source.status!=='needsReview'||pack.metadata?.activation!=='review-required'||
     item.source.status!=='needsReview'||!['homebrew','third-party'].includes(item.source.contentType)||
     item.provenance.origin!=='homebrew'||item.provenance.repository!=='TheGiddyLimit/homebrew'||
     item.payload.classes.length!==0||(item.payload.classIds?.length??0)!==0||
     item.provenance.lineage.length!==0||item.metadata?.homebrewCopyReview!==undefined)return false;
  const review=record(item.metadata?.homebrewReview),access=record(item.metadata?.homebrewSpellAccess);
  const raw=record(item.payload.mechanics?.upstreamSpellRecord),upstream=record(item.payload.mechanics?.upstreamSpell);
  if(!review||review.activation!=='review-required'||review.distribution!=='blocked'||review.sourceId!==item.source.id||
     review.path!==item.provenance.path||review.blob!==item.provenance.blob||review.rulesEra!==item.source.rulesEra||review.classification!==item.source.contentType||
     !raw||raw.name!==item.name||raw.source!==item.provenance.sourceCode||
     ['_copy','_versions','_templates','_mod'].some(k=>Object.hasOwn(raw,k))||
     !access||access.policy!=='directClassListNotObserved'||access.activation!=='review-required'||access.runtimeEligible!==false||
     !Array.isArray(access.direct)||access.direct.length!==0||
     !upstream||!Array.isArray(upstream.selectedClassAccess)||upstream.selectedClassAccess.length!==0)return false;
  const classes=record(raw.classes);
  if(Object.hasOwn(raw,'classes')&&!classes)return false;
  const direct=classes?.fromClassList;
  if(direct!==undefined&&(!Array.isArray(direct)||direct.length!==0))return false;
  const observation=!Object.hasOwn(raw,'classes')?'classesAbsent':direct===undefined?'directListAbsent':'directListEmpty';
  const alternatives=Object.keys(classes??{}).filter(k=>k!=='fromClassList').sort();
  const otherAccess=['races','backgrounds','optionalfeatures','feats','subclasses','classList','additionalSpells'].filter(k=>Object.hasOwn(raw,k));
  return access.listObservation===observation&&JSON.stringify(upstream.access)===JSON.stringify(classes??{})&&
    JSON.stringify(access.alternativeFields)===JSON.stringify(alternatives)&&JSON.stringify(access.otherAccessFields)===JSON.stringify(otherAccess);
}

export function stageImportV3(input:unknown,options:ImportSemanticValidationOptions = {}) {
  let value = input;
  if (typeof input === 'string') {
    try { value = JSON.parse(input); }
    catch { return {ok:false as const,activation:'review-required' as const,issues:[{severity:'error',code:'V3_JSON_ERROR',message:'Invalid JSON'}]}; }
  }
  const parsed = compendiumImportV3Schema.safeParse(value);
  if (!parsed.success) return {
    ok:false as const,activation:'review-required' as const,
    issues:parsed.error.issues.map(issue => ({severity:'error',code:'V3_SCHEMA_ERROR',message:issue.path.join('.')+': '+issue.message}))
  };
  const precedenceIssues = validateV3Precedence(parsed.data);
  if (precedenceIssues.some(i => i.severity === 'error')) return {ok:false as const,activation:'review-required' as const,issues:precedenceIssues};
  // Non-damaging records cannot enter the V2 compatibility projection.
  // Preserve their V3 identity for reference checks, not mechanical execution.
  const omitted = parsed.data.items.filter(i=>i.kind === 'weapon' && (i.payload.damageMode === 'nonDamaging'||i.payload.damageMode==='unresolved'||i.metadata?.homebrewWeaponDamageReview!==undefined)||i.kind==='spell'&&(['copyClassAccessNotObserved','explicitClassIdentityMissing','directClassListNotObserved'].includes(String(record(i.metadata?.homebrewSpellAccess)?.policy))||needsIncompleteSpellReview(i,'components')||needsIncompleteSpellReview(i,'school'))||needsExceptionalCreatureReview(i)||needsCustomCurrencyReview(i));
  const omissionIssues:V3StagingIssue[] = [];
  for(const item of omitted){
    if(needsCustomCurrencyReview(item)){
      if(!isReviewOnlyCustomCurrency(parsed.data,item))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_CURRENCY_EVIDENCE_REQUIRED',message:'Custom currency requires bound local definition evidence without official cost',itemId:item.id});
      else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_CURRENCY_REVIEW_REQUIRED',message:'Item retained in V3 only; currency conversion pending',itemId:item.id});
      continue;
    }
    if(item.kind==='creatureStatBlock'){
      if(!isReviewOnlyExceptionalCreature(parsed.data,item))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_CREATURE_STATS_EVIDENCE_REQUIRED',message:'Exceptional creature stats require exact review evidence',itemId:item.id});
      else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_CREATURE_STATS_REVIEW_REQUIRED',message:'Creature retained in V3 only; exceptional stats pending',itemId:item.id});
      continue;
    }
    if(item.kind==='spell'){
      const componentsPending=needsIncompleteSpellReview(item,'components');
      if(componentsPending){
        if(!isReviewOnlyIncompleteSpell(parsed.data,item,'components'))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_COMPONENTS_EVIDENCE_REQUIRED',message:'Undeclared components require exact review evidence',itemId:item.id});
        else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_COMPONENTS_REVIEW_REQUIRED',message:'Spell retained in V3 only; components not declared',itemId:item.id});
      }
      const schoolPending=needsIncompleteSpellReview(item,'school');
      if(schoolPending){
        if(!isReviewOnlyIncompleteSpell(parsed.data,item,'school'))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_CUSTOM_SCHOOL_EVIDENCE_REQUIRED',message:'Custom spell school requires bound local definition evidence',itemId:item.id});
        else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_CUSTOM_SCHOOL_REVIEW_REQUIRED',message:'Spell retained in V3 only; custom school pending',itemId:item.id});
      }
      // Every simultaneous classless policy must pass independently.
      if((componentsPending||schoolPending)&&!['copyClassAccessNotObserved','explicitClassIdentityMissing','directClassListNotObserved'].includes(String(record(item.metadata?.homebrewSpellAccess)?.policy)))continue;
      if(record(item.metadata?.homebrewSpellAccess)?.policy==='directClassListNotObserved'){
        if(!isReviewOnlyUnlistedHomebrewSpell(parsed.data,item))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_UNLISTED_CLASS_EVIDENCE_REQUIRED',message:'Absent class list requires exact review evidence',itemId:item.id});
        else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_UNLISTED_CLASS_REVIEW_REQUIRED',message:'Spell retained in V3 only; no direct class list observed',itemId:item.id});
        continue;
      }
      if(record(item.metadata?.homebrewSpellAccess)?.policy==='explicitClassIdentityMissing'){
        if(!isReviewOnlyMissingHomebrewClass(parsed.data,item))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_MISSING_CLASS_EVIDENCE_REQUIRED',message:'Missing class identity requires qualified review evidence',itemId:item.id});
        else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_MISSING_CLASS_REVIEW_REQUIRED',message:'Spell retained in V3 only; no resolved class access',itemId:item.id});
        continue;
      }
      if(!isReviewOnlyClasslessHomebrewCopy(parsed.data,item))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_COPY_ACCESS_EVIDENCE_REQUIRED',message:'Classless copy requires qualified review evidence',itemId:item.id});
      else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_COPY_ACCESS_REVIEW_REQUIRED',message:'Copy retained in V3 only; class access not observed',itemId:item.id});
      continue;
    }
    if(item.kind==='weapon'&&(item.payload.damageMode==='unresolved'||item.metadata?.homebrewWeaponDamageReview!==undefined)){
      if(!isReviewOnlyUnresolvedWeapon(parsed.data,item))omissionIssues.push({severity:'error',code:'V3_HOMEBREW_WEAPON_DAMAGE_EVIDENCE_REQUIRED',message:'Unresolved weapon damage requires exact review evidence',itemId:item.id});
      else omissionIssues.push({severity:'warning',code:'V3_HOMEBREW_WEAPON_DAMAGE_REVIEW_REQUIRED',message:'Weapon retained in V3 only; damage unresolved',itemId:item.id});
      continue;
    }
    if(!isReviewOnlyNonDamagingWeapon(parsed.data,item)){
      omissionIssues.push({severity:'error',code:'V3_NON_DAMAGING_WEAPON_EVIDENCE_REQUIRED',message:'Non-damaging weapon requires verified review scope and upstream evidence',itemId:item.id});
    }else{
      omissionIssues.push({severity:'warning',code:'V3_NON_DAMAGING_WEAPON_REVIEW_REQUIRED',message:'Weapon retained in V3 only; V2 compatibility projection excludes it',itemId:item.id});
    }
  }
  if(omissionIssues.some(i=>i.severity === 'error'))return {ok:false as const,activation:'review-required' as const,issues:[...precedenceIssues,...omissionIssues]};
  const projectionExcludedIds=omitted.map(i=>i.id);
  const excluded=new Set(projectionExcludedIds);
  const projection=projectV3ToV2ForValidation({...parsed.data,items:parsed.data.items.filter(i=>!excluded.has(i.id))});
  const semantic = analyzeCompendiumImportV2Semantics(projection,{
    ...options,externalItems:[...Array.from(options.externalItems ?? []).filter(i=>!excluded.has(i.id)),...omitted.map(i=>({id:i.id,kind:i.kind}))]
  },reviewOnlyAlternativeSpellIds(parsed.data));
  return {ok:semantic.valid,activation:'review-required' as const,pack:parsed.data,
    projection,projectionExcludedIds,semantic,issues:[...precedenceIssues,...omissionIssues,...semantic.issues]};
}
