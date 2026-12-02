const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildGraph}=require('./graph');
const step=(text,type='Context',argument=null)=>({text,type,argument,line:1});
const path=(name,steps)=>({name,uri:'a.feature',steps});
test('shares only common prefixes and preserves provenance',()=>{
 const g=buildGraph([path('a',[step('login'),step('create'),step('done')]),path('b',[step('login'),step('delete'),step('done')])]);
 assert.equal(g.nodes.length,5); assert.equal(g.nodes[0].occurrences.length,2); assert.equal(g.nodes.filter(n=>n.text==='done').length,2); assert.equal(g.edges.length,5);
});
test('different arguments and types do not merge',()=>{
 const g=buildGraph([path('a',[step('x','Context','a')]),path('b',[step('x','Context','b')]),path('c',[step('x','Action','a')])]); assert.equal(g.nodes.length,3);
});
test('empty paths produce empty graph',()=>assert.deepEqual(buildGraph([]),{nodes:[],edges:[]}));
