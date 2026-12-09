const {closureCauses,endpointCause,knownClassDiagnostics}=require('../../scripts/5etools/functional-homebrew-class-block-causes');
test('attributes all blocked class graph paths including cycles without publishing raw identifiers',()=>{
 const a=endpointCause('classFeature','targetNotEmitted'),b=endpointCause('class','namespaceCollisionPending');
 const removed=new Map([
  ['private-root-a',{code:'homebrewClassEndpointPending',detail:a}],
  ['private-root-b',{code:'homebrewClassEndpointPending',detail:b}],
  ['private-feature',{code:'homebrewClassGraphNotClosed'}],
  ['private-owner',{code:'homebrewClassGraphNotClosed'}],
  ['private-invalid',{code:'invalidFeatureUid'}]
 ]);
 const deps=new Map([
  ['private-feature',new Set(['private-root-a','private-owner'])],
  ['private-owner',new Set(['private-root-b','private-feature','private-invalid','surviving'])],
  ['surviving',new Set(['private-root-b'])]
 ]);
 const result=closureCauses(removed,deps);
 const expected=[a,b,'homebrewClassClosureRootInvalidFeatureUid'].sort();
 expect([...result.get('private-feature')].sort()).toEqual(expected);
 expect([...result.get('private-owner')].sort()).toEqual(expected);
 expect(result.has('surviving')).toBe(false);
 expect(expected.every(c=>knownClassDiagnostics.has(c))).toBe(true);
 expect(endpointCause('classFeature','private arbitrary UID')).toBe('homebrewClassEndpointCauseClassFeatureOther');
 expect(JSON.stringify(expected)).not.toContain('private');
});
export {};
