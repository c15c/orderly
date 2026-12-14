const {webkit} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({viewport:{width:378,height:760}});
    await page.addInitScript(() => { window.__originalFetch = window.fetch; });
    await page.addInitScript({content:fs.readFileSync('src-tauri/src/compact.js','utf8')});
    await page.goto('https://c15c.github.io/orderly/', {waitUntil:'domcontentloaded', timeout:60000});
    const result = await page.evaluate(async () => {
      const unchanged = window.fetch === window.__originalFetch;
      const compact = [...document.querySelectorAll('style')].some(s=>s.textContent.includes('grid-template-columns:minmax(0,1fr)'));
      const r = await fetch('https://orderly-bridge.cisco-sara.workers.dev/tasks', {
        headers:{Authorization:'Bearer orderly-connectivity-probe-not-a-secret'}, cache:'no-store',
        signal:AbortSignal.timeout(30000)
      });
      return {unchanged,compact,status:r.status,body:await r.text()};
    });
    assert.equal(result.unchanged,true,'desktop script must not override fetch');
    assert.equal(result.compact,true,'desktop styling must be installed');
    assert.equal(result.status,401,'expected Worker authentication response');
    assert.match(result.body,/Invalid access key/);
    console.log('WebKit browser fetch, Worker CORS/auth and compact styling verified.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
