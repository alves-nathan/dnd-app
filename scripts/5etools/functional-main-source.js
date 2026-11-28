'use strict';
// Main namespace establishes provenance, not edition or licensing.
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0;
const era=v=>v==='classic'||v==='2014'?'2014':v==='one'||v==='2024'?'2024':null;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
// Explicit publication-level rules-family review, not a publication-date rule.
// Restrict to known D&D releases; a record-level contradiction stays unknown.
const legacyPublications=new Set('PHB DMG MM SCAG VGM XGE GGR AI ERLW EGW MOT TCE FTD BAM AAG LoX SAiS BGG BMT MPMM MTF VRGR SCC OotA ToA LLK BGDIA CRCotN DSotDQ CoA DitLCoT LMoP HotDQ RoT PotA CoS SKT TftYP WDH WDMM DIP IDRotF CM WBtW JttRC KftGV DoSI QftIS VEoR'.split(' '));
const revisedPublications=new Set('XPHB XDMG XMM FRHoF FRAiF ABH NF LFL EFA RHW AU AUD HotB XSAC'.split(' '));
const curatedEra=code=>legacyPublications.has(code)?'2014':revisedPublications.has(code)?'2024':null;
// A known WotC co-publication can have a non-WotC author credit.
// The source classification is a review candidate, not a licensing decision.
const knownOfficial=new Set([...legacyPublications,...revisedPublications].filter(code=>!['LLK'].includes(code)));
function readMainPublications(snapshot){
 const result=new Map();
 for(const [file,kind] of [['data/books.json','book'],['data/adventures.json','adventure']]){
  if(!snapshot.files.has(file))continue;
  const rows=snapshot.readJson(file)[kind];
  if(!Array.isArray(rows))throw Error('functionalPublicationIndexInvalid');
  for(const row of rows){
   const code=row?.source??row?.id;
   if(!text(code))continue;
   const list=result.get(code)||[];list.push({row,file});result.set(code,list);
  }
 }
 return result;
}
function projectMainSource(code,publications,record,knownEra){
 if(!text(code))throw Error('functionalSourceCodeInvalid');
 const matches=publications.get(code)||[],dates=[...new Set(matches.map(p=>p.row.published).filter(validDate))];
 const titles=[...new Set(matches.map(p=>p.row.name).filter(text))];
 const explicit=era(record?.edition),inherited=era(record?.inherits?.edition),declared=[...new Set(matches.map(p=>era(p.row.edition)).filter(Boolean))];
 const publicationFamily=curatedEra(code);
 const evidence=new Set([explicit,inherited,...declared,era(knownEra),publicationFamily].filter(Boolean));
 const rulesEra=evidence.size===1?[...evidence][0]:'unknown';
 const partner=matches.some(p=>p.row.isPartnered===true||['partnered','partner'].includes(p.row.group));
 const authors=[...new Set(matches.map(p=>p.row.author).filter(text))].sort();
 const creditedWotc=authors.length>0&&authors.every(a=>['Wizards RPG Team','Wizards MTG Team'].includes(a));
 const official=!partner&&(knownOfficial.has(code)||creditedWotc);
 const classification=partner?'explicitPartner':knownOfficial.has(code)?'curatedPublication':creditedWotc?'wotcAuthorCredit':'unclassified';
 const source={id:'upstream:main:'+code,book:titles.length===1?titles[0]:code,status:'needsReview',confidence:'importedNeedsReview',
  rulesEra,contentType:official?'official':'third-party',precedenceScope:official?'official-dnd':partner?'main-partner:'+code:'main-unclassified:'+code,
  publication:dates.length===1?{precision:'day',date:dates[0],year:Number(dates[0].slice(0,4)),evidence:'5etools:publicationIndex'}:{precision:'unknown',date:null,year:null,evidence:'5etools:publicationNotEstablished'}};
 const notes=['sourceClassificationReviewPending'];
 if(classification==='unclassified')notes.push('sourceClassificationUnestablished');
 if(!matches.length)notes.push('publicationNotEstablished');
 if(dates.length>1||titles.length>1)notes.push('publicationMetadataConflict');
 if(evidence.size>1)notes.push('sourceEditionConflict');
 if(rulesEra==='unknown')notes.push('rulesEraPending');
 return {source,notes,classificationEvidence:{basis:classification,authors,provisional:true},editionEvidence:{record:explicit,inherited,publication:declared,publicationFamily,pilot:era(knownEra),status:evidence.size>1?'conflict':evidence.size===1?'explicit':'unknown'}};
}
module.exports={readMainPublications,projectMainSource};
