'use strict';
// Pinned Renderer.item.isMundane: exact "unknown" is distinct from
// "unknown (magic)". Restrict to already supported typed physical bases.
const unknownMundaneBase=(r,e)=>r.kind==='baseitem'&&e.rarity==='unknown'&&
 e.wondrous!==true&&e.magic!==true&&e.mundane!==false&&e.reqAttune===undefined&&
 (e.weapon===true&&e.armor!==true&&['M','R'].includes(e.type?.split?.('|')[0])||
  e.armor===true&&e.weapon!==true&&['LA','MA','HA','S'].includes(e.type?.split?.('|')[0]));
module.exports={unknownMundaneBase};
