// Desktop-only styling. The public web app is unchanged.
(() => {
  if (location.origin !== 'https://c15c.github.io' || !/^\/orderly(?:\/|$)/.test(location.pathname)) return;

  // The native request is restricted to Orderly's Worker task endpoints.
  // Other requests retain normal browser behaviour. Never retry a write automatically.
  const browserFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (typeof input !== 'string') return browserFetch(input, init);
    let url;
    try { url = new URL(input, location.href); } catch { return browserFetch(input, init); }
    const method = (init?.method || 'GET').toUpperCase();
    const allowed = url.protocol === 'https:' && /^orderly-bridge\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname)
      && !url.port && !url.username && !url.password && !url.search && !url.hash
      && ((method === 'GET' && url.pathname === '/tasks') ||
          (method === 'PATCH' && /^\/tasks\/[0-9a-f-]{36}$/i.test(url.pathname)));
    if (!allowed) return browserFetch(input, init);
    const auth = new Headers(init?.headers).get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) throw new Error('Missing bridge key');
    const invoke = window.__TAURI__?.core?.invoke;
    if (!invoke) throw new Error('Native bridge connection is unavailable');
    try {
      const [status, body] = await invoke('bridge_request', {
        url: url.href, method, token: auth.slice(7), body: init?.body ?? null
      });
      return new Response([204,205,304].includes(status) ? null : body, {status, headers:{'Content-Type':'application/json'}});
    } catch (error) {
      throw new Error(typeof error === 'string' ? error : error?.message || 'Native bridge connection failed');
    }
  };

  const apply = () => {
    const style = document.createElement('style');
    style.textContent = `
      @media(max-width:420px) {
        .shell {padding:8px 8px 12px; min-width:0;}
        .top {gap:5px; padding-bottom:8px;}
        .brand {font-size:21px; gap:5px; letter-spacing:-1px;}
        .brand svg {width:20px;height:20px;flex-shrink:0;}
        .topright {gap:4px;}
        .iconbtn {padding:6px;min-height:30px;}
        .toolbar {flex-wrap:wrap;gap:5px;}
        .tabs {gap:10px;flex-wrap:wrap;}
        .board {grid-template-columns:minmax(0,1fr);grid-auto-rows:auto;align-items:start;gap:8px;}
        .ticket {padding:11px 10px 17px;min-width:0;max-width:100%;gap:8px;overflow-wrap:anywhere;}
        .ticket-head,.ticket-meta,.ticket-foot {flex-wrap:wrap;gap:5px;}
        .ticket h2 {font-size:17px;}
        .complete {padding:10px 8px;min-height:38px;}
        .check span {min-width:0;overflow-wrap:anywhere;}
        .modal {padding:12px;}
        .modal .actions {flex-wrap:wrap;}
      }
    `;
    document.head.append(style);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, {once:true});
  else apply();
})();
