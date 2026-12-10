'use strict';
// Direct reference calculation, independent from the session and its rounding representation.
function expectedChallengeRating(rows,stats,mode){
 let defense='0',offense='0';
 const shift=(i,reference,actual)=>{
  const diff=reference-actual;
  const adjusted=i-(diff>0?Math.floor(diff/2):Math.ceil(diff/2));
  return rows[Math.min(rows.length-1,Math.max(0,adjusted))]._cr;
 };
 for(const [i,row] of rows.entries()){
  if(Math.min(stats.hp,850)>=row.hpMin&&Math.min(stats.hp,850)<=row.hpMax)defense=shift(i,row.ac,stats.ac);
  if(Math.min(stats.dpr,320)>=row.dprMin&&Math.min(stats.dpr,320)<=row.dprMax)offense=shift(i,row[mode],stats[mode]);
 }
 const decimal=s=>s.includes('/')?1/Number(s.split('/')[1]):Number(s);
 const mean=(decimal(defense)+decimal(offense))/2;
 const fractions=new Map([[0.0625,'1/8'],[0.125,'1/8'],[0.1875,'1/8'],[0.25,'1/4'],[0.3125,'1/4'],[0.375,'1/4'],[0.5,'1/2'],[0.5625,'1/2']]);
 const rating=fractions.get(mean)??String(Math.round(mean));
 return {rating,proficiencyBonus:rows.find(r=>r._cr===rating).pb,defensiveRating:defense,offensiveRating:offense};
}
module.exports={expectedChallengeRating};
