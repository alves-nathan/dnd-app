const {closureCauses,endpointCause,knownClassDiagnostics,featureUidShape,featureOwnerShape,shapeCode}=require('../../scripts/5etools/functional-homebrew-class-block-causes');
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
test('class UID shapes and owner mismatches remain bounded and propagate without changing the primary reason',()=>{
 const uid='Fixture|Class|FIX|';
 expect(featureUidShape('classFeature',uid)).toBe('homebrewClassBlockShapeUidLevelMissing');
 expect(featureUidShape('classFeature',uid+'21')).toBe('homebrewClassBlockShapeUidLevelAboveMaximum');
 expect(featureUidShape('classFeature',uid+'1.5')).toBe('homebrewClassBlockShapeUidLevelNonInteger');
 expect(featureUidShape('classFeature','Private')).toBe('homebrewClassBlockShapeUidSegmentCount');
 expect(featureUidShape('subclassFeature','Name|Class|FIX||FIX|3')).toBe('homebrewClassBlockShapeUidSubclassMissing');
 const recipient={id:'recipient',kind:'subclass',payload:{classId:'owner'},source:{id:'brew',rulesEra:'2014'},provenance:{origin:'homebrew',path:'fixture',blob:'blob',sourceCode:'FIX'}};
 const target={kind:'feature',payload:{classId:'different',levelGained:3}};
 expect(featureOwnerShape(recipient,target,null,3)).toBe('homebrewClassBlockShapeClassOwnerDifferent');
 expect(featureOwnerShape(recipient,target,null,2)).toBe('homebrewClassBlockShapeTargetLevel');
 const feature={...target,payload:{classId:'owner',levelGained:3},source:recipient.source,provenance:recipient.provenance};
 const original={...recipient,id:'original',provenance:{...recipient.provenance,origin:'5etools'}};
 expect(featureOwnerShape(recipient,feature,original,3)).toBe('homebrewClassBlockShapeOriginalOwnerMain');
 const detail=shapeCode('UidLevelAboveMaximum'),primary=endpointCause('classFeature','unsupportedExpression');
 const result=closureCauses(new Map([['a',{code:'homebrewClassEndpointPending',detail:primary,shape:detail}],['b',{code:'homebrewClassGraphNotClosed'}]]),new Map([['b',new Set(['a'])]]));
 expect([...result.get('b')].sort()).toEqual([detail,primary].sort());
 expect(knownClassDiagnostics.has(detail)).toBe(true);
 expect(shapeCode('private arbitrary text')).toBe('homebrewClassBlockShapeUidOther');
});
export {};
