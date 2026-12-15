// Desktop-only styling. The public web app is unchanged.
(() => {
  if (location.origin !== 'https://c15c.github.io' || !/^\/orderly(?:\/|$)/.test(location.pathname)) return;

  // Keep the original Chromium fetch and normal HTTPS, CORS and system trust.
  const apply = () => {
    const style = document.createElement('style');
    style.textContent = `
      /* Reserve room for the original macOS traffic lights at every width. */
      .shell {padding-top:36px !important;}
      /* Leave the native traffic lights free; the rest of the strip moves the window. */
      #orderly-window-drag {position:fixed;top:0;left:80px;right:0;height:32px;z-index:1000;-webkit-app-region:drag;app-region:drag;user-select:none;}
      button,input,textarea,select,a,[draggable=true] {-webkit-app-region:no-drag;app-region:no-drag;}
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
    const drag = document.createElement('div');
    drag.id = 'orderly-window-drag';
    drag.setAttribute('aria-hidden','true');
    document.body.prepend(drag);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, {once:true});
  else apply();
})();
