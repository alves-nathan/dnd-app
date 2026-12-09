'use strict';
// Explicit bounded coverage windows for the pinned standalone proposal.
// Partition runs are independent synthetic rehearsals, not approval or a
// replacement for a joint/full audit. A changed denominator fails closed.
const windows=Object.freeze(["1,2,3,4,5,6,7,8,9","10,11,12,13,14,15,16,17","18,19,20,21,22,23,24"]);
function validateStandaloneAuditPartition(proposal,partition,ordinal){
 if(!partition)return;
 const byEra=proposal?.summary?.byEra,classic=byEra?.['2014'],revised=byEra?.['2024'];
 if(!windows.includes(partition)||partition!==ordinal||classic?.waves!==24||revised?.waves!==1||
    classic.oversizedSources!==0||revised.oversizedSources!==0||
    classic.eligibleSources!==classic.scheduledSources||revised.eligibleSources!==revised.scheduledSources||
    classic.eligibleRootRows!==classic.scheduledRootRows||revised.eligibleRootRows!==revised.scheduledRootRows)
  throw Error('functionalStandaloneAuditPartitionMismatch');
 const all=windows.flatMap(w=>w.split(',').map(Number));
 if(all.length!==classic.waves||new Set(all).size!==all.length||all.some((n,i)=>n!==i+1))throw Error('functionalStandaloneAuditPartitionMismatch');
}
module.exports={windows,validateStandaloneAuditPartition};
