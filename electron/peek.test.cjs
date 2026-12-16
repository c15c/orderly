const test=require('node:test'),assert=require('node:assert/strict');
const {geometry,contains}=require('./peek.cjs');
test('right edge tab and centered panel respect monitor work area',()=>{
  const a={x:-1440,y:24,width:1440,height:876},g=geometry(a,{width:378,height:760});
  assert.deepEqual(g.tab,{x:-20,y:439,width:20,height:46});
  assert.deepEqual(g.panel,{x:-378,y:82,width:378,height:760});
  assert.equal(contains(g.tab,{x:-1,y:450}),true);
  assert.equal(contains(g.tab,{x:0,y:450}),false);
});
test('small monitor clamps panel size',()=>{
  const g=geometry({x:10,y:20,width:320,height:600},{width:378,height:760});
  assert.deepEqual(g.panel,{x:10,y:20,width:320,height:600});
});
