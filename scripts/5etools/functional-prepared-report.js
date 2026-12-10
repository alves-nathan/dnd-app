'use strict';
// Opt-in for private read-only rehearsals. Reports contain only newly built
// plain JSON values; never pass a shared raw input object to this boundary.
// Default callers retain the historical detached mutable export.
function exposePrepared(prepared,sharedReadOnly=false){
 if(!sharedReadOnly)return JSON.parse(JSON.stringify(prepared));
 function freeze(value){
  if(value!==null&&typeof value==='object'&&!Object.isFrozen(value)){
   for(const child of Object.values(value))freeze(child);
   Object.freeze(value);
  }
  return value;
 }
 return freeze(prepared);
}
module.exports={exposePrepared};
