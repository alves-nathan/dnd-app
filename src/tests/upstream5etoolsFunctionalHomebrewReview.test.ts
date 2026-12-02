const {buildHomebrewReviewBindings,reviewForRow}=require('../../scripts/5etools/functional-homebrew-review');
const {sourceId}=require('../../scripts/5etools/homebrew-policy');
const {digest}=require('../../scripts/5etools/integrated-review');
const commits={main:'a'.repeat(40),homebrew:'b'.repeat(40),application:'c'.repeat(40)};
const blob='d'.repeat(40),path='spell/fixture.json',source={json:'FIX',full:'Fixture',authors:['Fixture']};
function fixture(){
 const data:Record<string,any>={'_generated/index-sources.json':{FIX:path},[path]:{_meta:{sources:[source],edition:'one'},spell:[{name:'Fixture',source:'FIX'}]}};
 const snapshot={commit:commits.homebrew,files:new Map(Object.keys(data).map(k=>[k,blob])),readJson:(p:string)=>data[p]};
 const inventory={sources:[{origin:'main',code:'XPHB'}]},selected=JSON.stringify(['homebrew','FIX']),scope=new Map([[selected,'include']]);
 const approval={sourceId:sourceId('FIX'),fingerprint:digest({commits:{main:commits.main,homebrew:commits.homebrew},path,blob,source,metaEdition:'one',licenseHints:[]}),mainCommit:commits.main,homebrewCommit:commits.homebrew,approved:true,reviewer:'fixture',evidence:'fixture',classification:'third-party',rulesEra:'2024',usagePolicy:'localReviewOnly'};
 const row={origin:'homebrew',sourceId:selected,path,blob,attribution:'explicitRecord',rootArray:true,disposition:'included'};
 return {data,snapshot,inventory,scope,approval,row,selected};
}
test('binds local review to exact selected source and immutable declaration; no implicit approval',()=>{
 const f=fixture(),run=(decisions:any[]=[])=>buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,decisions);
 expect(run().size).toBe(0);
 const bindings=run([f.approval]),b=bindings.get(f.selected);
 expect(b).toMatchObject({sourceId:f.approval.sourceId,sourceFingerprint:f.approval.fingerprint,path,blob,declarationIndex:0,classification:'third-party',rulesEra:'2024',distribution:'blocked',activation:'review-required'});
 expect(reviewForRow(f.row,bindings)).toEqual(b);
 for(const extra of [{origin:'main'},{path:'other.json'},{blob:'wrong'},{sourceId:'other'},{disposition:'excluded'},{attribution:'uniqueIndexedFile'},{rootArray:false}])expect(reviewForRow({...f.row,...extra},bindings)).toBeNull();
 expect(()=>run([{...f.approval,homebrewCommit:'stale'}])).toThrow('functionalHomebrewReviewStale');
 expect(()=>run([{...f.approval,classification:'official-reproduction'}])).toThrow('functionalHomebrewReviewNotAuthorized');
 expect(()=>run([{...f.approval,approved:false}])).toThrow('functionalHomebrewReviewNotAuthorized');
 expect(()=>run([f.approval,f.approval])).toThrow('functionalHomebrewReviewInvalid');
 f.scope.set(f.selected,'exclude');
 expect(()=>run([f.approval])).toThrow('functionalHomebrewSourceIdentityPending');
});
test('rejects source namespace collisions and ambiguous declarations',()=>{
 const f=fixture(),run=()=>buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[f.approval]);
 f.inventory.sources.push({origin:'main',code:'fix'});
 expect(run).toThrow('functionalHomebrewSourceIdentityPending');
 f.inventory.sources.pop();
 f.data[path]._meta.sources.push({...source,json:'fix'});
 expect(run).toThrow('functionalHomebrewSourceIdentityPending');
});

test('binds only exact nonarray metadata of a single indexed declaration',()=>{
 const f=fixture(),run=()=>buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[f.approval]);
 const meta={...f.row,kind:'_meta',lane:'supportMetadata',rootArray:false,index:null,attribution:'uniqueIndexedFile',valueFingerprint:digest(f.data[path]._meta)};
 expect(reviewForRow(meta,run())).toMatchObject({fileMetadataFingerprint:meta.valueFingerprint});
 for(const extra of [{kind:'_other'},{lane:'supportValue'},{valueFingerprint:'wrong'},{attribution:'explicitRecord'},{disposition:'excluded'}])expect(reviewForRow({...meta,...extra},run())).toBeNull();
 f.data[path]._meta.sources.push({json:'OTHER',full:'Other'});
 f.data['_generated/index-sources.json'].OTHER=path;
 expect(reviewForRow({...meta,valueFingerprint:digest(f.data[path]._meta)},run())).toBeNull();
});

test('recovers exact unique unindexed physical declarations without modifying upstream index or autoapproval',()=>{
 const {inspectHomebrewSources}=require('../../scripts/5etools/functional-homebrew-review');
 const f=fixture();delete f.data['_generated/index-sources.json'].FIX;
 const inspect=()=>inspectHomebrewSources(f.snapshot,f.inventory,commits,f.scope).get(f.selected);
 const candidate=inspect();
 expect(candidate).toMatchObject({status:'reviewRequired',identityBasis:'unindexedPhysicalDeclaration',path,blob,editionCandidate:'2024'});
 expect(candidate.fileMetadataFingerprint).toBeUndefined();
 expect(f.data['_generated/index-sources.json']).toEqual({});
 expect(buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope).size).toBe(0);
 expect(()=>buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[f.approval])).toThrow('functionalHomebrewReviewStale');
 const b=buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[{...f.approval,fingerprint:candidate.fingerprint}]);
 expect(reviewForRow(f.row,b)).toMatchObject({identityBasis:'unindexedPhysicalDeclaration',activation:'review-required'});
 f.data[path].spell[0].source='OTHER';
 expect(inspect().status).toBe('identityPending');
 f.data[path].spell[0].source='FIX';
 f.scope.set(JSON.stringify(['main','fix']),'include');
 expect(inspect().status).toBe('identityPending');
 f.scope.delete(JSON.stringify(['main','fix']));
 const other='spell/other.json';
 f.data[other]=JSON.parse(JSON.stringify(f.data[path]));f.snapshot.files.set(other,'e'.repeat(40));
 expect(inspect().status).toBe('identityPending');
});

test('recovers an omitted declaration in a partially indexed file, only from exact unique physical evidence',()=>{
 const {inspectHomebrewSources}=require('../../scripts/5etools/functional-homebrew-review');
 const f=fixture(),extra={json:'EXTRA',full:'Extra'},selected=JSON.stringify(['homebrew','EXTRA']);
 f.scope.set(selected,'include');
 f.data[path]._meta.sources.push(extra);
 f.data[path].spell.push({name:'Extra spell',source:'EXTRA'});
 const inspect=()=>inspectHomebrewSources(f.snapshot,f.inventory,commits,f.scope).get(selected);
 const candidate=inspect();
 expect(candidate).toMatchObject({status:'reviewRequired',identityBasis:'partiallyIndexedPhysicalDeclaration',path,blob,declarationIndex:1,fileDeclarationCount:2,fileIndexCount:1});
 expect(candidate.fileMetadataFingerprint).toBeUndefined();
 expect(f.data['_generated/index-sources.json']).toEqual({FIX:path});
 const approval={...f.approval,sourceId:sourceId('EXTRA'),fingerprint:candidate.fingerprint};
 const bindings=buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[approval]);
 expect(reviewForRow({...f.row,sourceId:selected,lane:'resolverEntity'},bindings)).toMatchObject({identityBasis:'partiallyIndexedPhysicalDeclaration'});
 expect(reviewForRow({...f.row,sourceId:selected,kind:'_meta',rootArray:false,attribution:'uniqueIndexedFile'},bindings)).toBeNull();
 expect(buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope).size).toBe(0);
 f.scope.set(JSON.stringify(['homebrew','extra']),'include');
 expect(inspect().status).toBe('identityPending');
 f.scope.delete(JSON.stringify(['homebrew','extra']));
 f.scope.set(JSON.stringify(['main','extra']),'include');
 expect(inspect().status).toBe('identityPending');
 f.scope.delete(JSON.stringify(['main','extra']));
 f.data[path].spell[1].source='OTHER';
 expect(inspect().status).toBe('identityPending');
 f.data[path].spell[1].source='EXTRA';
 f.data['_generated/index-sources.json'].WRONG=path;
 expect(inspect().status).toBe('identityPending');
 delete f.data['_generated/index-sources.json'].WRONG;
 const other='spell/other.json';
 f.data[other]={_meta:{sources:[extra]},spell:[{name:'Duplicate',source:'EXTRA'}]};
 f.snapshot.files.set(other,'e'.repeat(40));
 expect(inspect().status).toBe('identityPending');
});


test('recovers only complete collision-free unindexed multifile declarations with literal root evidence',()=>{
 const {inspectHomebrewSources}=require('../../scripts/5etools/functional-homebrew-review');
 const f=fixture(),extra={json:'EXTRA',full:'Extra'},selected=JSON.stringify(['homebrew','EXTRA']);
 delete f.data['_generated/index-sources.json'].FIX;
 f.scope.set(selected,'include');
 f.data[path]._meta.sources.push(extra);
 f.data[path].spell.push({name:'Extra spell',source:'EXTRA'});
 const inspect=()=>inspectHomebrewSources(f.snapshot,f.inventory,commits,f.scope);
 const a=inspect().get(f.selected),b=inspect().get(selected);
 for(const c of [a,b])expect(c).toMatchObject({status:'reviewRequired',identityBasis:'unindexedPhysicalDeclaration',fileDeclarationCount:2,fileIndexCount:0,editionCandidate:'2024'});
 expect(a.fileMetadataFingerprint).toBeUndefined();
 expect(b.fileMetadataFingerprint).toBeUndefined();
 expect(buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope).size).toBe(0);
 const bindings=buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[{...f.approval,fingerprint:a.fingerprint},{...f.approval,sourceId:sourceId('EXTRA'),fingerprint:b.fingerprint}]);
 expect(reviewForRow(f.row,bindings)).toMatchObject({identityBasis:'unindexedPhysicalDeclaration',declarationIndex:0});
 expect(reviewForRow({...f.row,sourceId:selected},bindings)).toMatchObject({declarationIndex:1});
 expect(reviewForRow({...f.row,rootArray:false,attribution:'uniqueIndexedFile'},bindings)).toBeNull();
 expect(f.data['_generated/index-sources.json']).toEqual({});
 f.data[path].spell[1].source='UNDECLARED';
 expect(inspect().get(f.selected)).toMatchObject({status:'reviewRequired',identityBasis:'isolatedPhysicalDeclaration'});
 f.data[path].spell[1].source='EXTRA';
 f.scope.set(selected,'exclude');
 expect(inspect().get(f.selected)).toMatchObject({status:'reviewRequired',identityBasis:'isolatedPhysicalDeclaration'});
 f.scope.set(selected,'include');
 f.inventory.sources.push({origin:'main',code:'extra'});
 expect(inspect().get(f.selected)).toMatchObject({status:'reviewRequired',identityBasis:'isolatedPhysicalDeclaration'});
 f.inventory.sources.pop();
 f.data[path]._meta.dependencies={spell:['PHB']};
 expect(inspect().get(f.selected)).toMatchObject({status:'reviewRequired',identityBasis:'isolatedPhysicalDeclaration'});
 delete f.data[path]._meta.dependencies;
 const other='spell/other.json';
 f.data[other]={_meta:{sources:[extra]},spell:[{name:'Duplicate',source:'EXTRA'}]};f.snapshot.files.set(other,'e'.repeat(40));
 expect(inspect().get(f.selected)).toMatchObject({status:'reviewRequired',identityBasis:'isolatedPhysicalDeclaration'});
});

test('isolated declaration remains review-only even when sibling metadata cannot establish a complete file',()=>{
 const {inspectHomebrewSources}=require('../../scripts/5etools/functional-homebrew-review');
 const f=fixture(),selected=JSON.stringify(['homebrew','EXTRA']);
 delete f.data['_generated/index-sources.json'].FIX;
 f.data[path]._meta.sources.push({json:'EXTRA',full:'Extra'});
 f.scope.set(selected,'include');
 const candidate=inspectHomebrewSources(f.snapshot,f.inventory,commits,f.scope).get(f.selected);
 expect(candidate).toMatchObject({status:'reviewRequired',identityBasis:'isolatedPhysicalDeclaration',fileDeclarationCount:2,fileIndexCount:0});
 expect(candidate.fileMetadataFingerprint).toBeUndefined();
 expect(inspectHomebrewSources(f.snapshot,f.inventory,commits,f.scope).get(selected).status).toBe('identityPending');
 const b=buildHomebrewReviewBindings(f.snapshot,f.inventory,commits,f.scope,[{...f.approval,fingerprint:candidate.fingerprint}]);
 const row={...f.row,kind:'spell',index:0,lane:'unscannedEntity'};
 expect(reviewForRow(row,b)).toMatchObject({identityBasis:'isolatedPhysicalDeclaration'});
 expect(reviewForRow({...row,lane:'resolverEntity'},b)).toBeNull();
 expect(reviewForRow({...row,sourceId:selected},b)).toBeNull();
 expect(reviewForRow({...row,path:'other.json'},b)).toBeNull();
 f.data[path].spell.push({name:'Case Alias',source:'fix'});
 expect(inspectHomebrewSources(f.snapshot,f.inventory,commits,f.scope).get(f.selected).status).toBe('identityPending');
});
