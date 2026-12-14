const test = require('node:test');
const assert = require('node:assert/strict');
const {HOME,WORKER,isBoard,isNotion,isWorker} = require('./rules.cjs');
test('only the existing board is allowed in the desktop window',()=>{
  assert.ok(isBoard(HOME)); assert.ok(isBoard(HOME+'index.html'));
  for(const u of ['http://c15c.github.io/orderly/','https://c15c.github.io/elsewhere','https://c15c.github.io.evil.test/orderly/','https://user@c15c.github.io/orderly/','file:///tmp/test']) assert.equal(isBoard(u),false);
});
test('Notion links are restricted to HTTPS Notion domains',()=>{
  assert.ok(isNotion('https://www.notion.so/a'));
  for(const u of ['https://notion.so.evil.test/','http://notion.so/','https://notion.so:444/','https://user@notion.so/','javascript:alert(1)']) assert.equal(isNotion(u),false);
});
test('diagnostics select only the task bridge host',()=>{
  assert.ok(isWorker(WORKER));
  assert.equal(isWorker('https://orderly-bridge.x.workers.dev.evil.test/'),false);
});
