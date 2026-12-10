import fs from 'node:fs';
import path from 'node:path';
const {windows,validateStandaloneAuditPartition}=require('../../scripts/5etools/functional-standalone-audit-partitions');
test('explicit CI partition windows cover the pinned wave denominator exactly once',()=>{
 const stats=(waves:number)=>({waves,oversizedSources:0,eligibleSources:100,scheduledSources:100,eligibleRootRows:500,scheduledRootRows:500});
 const proposal={summary:{byEra:{'2014':stats(24),'2024':stats(1)}}};
 const workflow=fs.readFileSync(path.join(process.cwd(),'.github/workflows/upstream-structural-audit.yml'),'utf8');
 expect(workflow).toContain(JSON.stringify(windows));
 expect(windows.flatMap((w:string)=>w.split(',').map(Number))).toEqual(Array.from({length:24},(_,i)=>i+1));
 for(const w of windows)expect(()=>validateStandaloneAuditPartition(proposal,w,w)).not.toThrow();
 expect(()=>validateStandaloneAuditPartition(proposal,'', '2')).not.toThrow();
 expect(()=>validateStandaloneAuditPartition(proposal,windows[0],windows[1])).toThrow('functionalStandaloneAuditPartitionMismatch');
 expect(()=>validateStandaloneAuditPartition(proposal,'25','25')).toThrow('functionalStandaloneAuditPartitionMismatch');
 expect(()=>validateStandaloneAuditPartition({summary:{byEra:{'2014':stats(25),'2024':stats(1)}}},windows[0],windows[0])).toThrow('functionalStandaloneAuditPartitionMismatch');
 expect(()=>validateStandaloneAuditPartition({summary:{byEra:{'2014':{...stats(24),oversizedSources:1},'2024':stats(1)}}},windows[0],windows[0])).toThrow('functionalStandaloneAuditPartitionMismatch');
});
