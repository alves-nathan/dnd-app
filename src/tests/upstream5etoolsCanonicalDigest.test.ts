const {createHash}=require('node:crypto');
const {digest}=require('../../scripts/5etools/integrated-review');
// Exact previous implementation: independent byte-level regression oracle.
function previousCanonical(x:any):any{
 if(Array.isArray(x))return x.map(v=>v===undefined?null:previousCanonical(v));
 if(x!==null&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,previousCanonical(x[k])]));
 return x;
}
test('canonical fingerprints retain the prior representation including special keys',()=>{
 const special=JSON.parse('{"__proto__":{"fixture":true},"10":1,"2":2,"constructor":{"z":0},"a":"Unicode: ç 🐉"}');
 const sparse=[1,,undefined,null,{b:2,a:1}];
 const inputs=[null,0,-0,undefined,true,'é',special,sparse,{z:undefined,a:[special,sparse],b:{x:null,y:false}},Array.from({length:1000},(_,i)=>({id:i,items:[{name:'Fixture '+i,raw:{b:2,a:1}}],status:'review'}))];
 for(const value of inputs.filter(v=>v!==undefined)){
  const expected=createHash('sha256').update(JSON.stringify(previousCanonical(value))).digest('hex');
  expect(digest(value)).toBe(expected);
 }
 expect(digest({b:2,a:1})).toBe(digest({a:1,b:2}));
 expect(digest({a:1,b:undefined})).toBe(digest({a:1}));
 expect(Object.prototype).not.toHaveProperty('fixture');
});
export {};
