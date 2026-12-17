const {app,BrowserWindow,Menu,dialog,shell,session,nativeTheme} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {HOME,WORKER,isBoard,isNotion,isWorker} = require('./rules.cjs');

const selfTest = process.argv.includes('--self-test');
app.setName('Orderly');
if (selfTest) app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'orderly-smoke-')));
let win, boardLoad = null, lastNetworkError = 'No network error recorded', lastStatus = null;
function preferencePath() { return path.join(app.getPath('userData'),'window-settings.json'); }
function loadPreferences() {
  try { return {alwaysOnTop: JSON.parse(fs.readFileSync(preferencePath(),'utf8')).alwaysOnTop === true}; }
  catch { return {alwaysOnTop:false}; }
}
function savePreferences() {
  if (selfTest || !win || win.isDestroyed()) return;
  try {
    fs.mkdirSync(app.getPath('userData'),{recursive:true});
    fs.writeFileSync(preferencePath(),JSON.stringify({alwaysOnTop:win.isAlwaysOnTop()}),{mode:0o600});
  } catch { console.error('Could not save window preference'); }
}
function openNotion(url) { if (isNotion(url)) void shell.openExternal(url).catch(()=>{}); }
function installMenu() {
  const menu = Menu.buildFromTemplate([
    {role:'appMenu'}, {role:'editMenu'},
    {label:'Orderly Window',submenu:[
      {label:'Always on Top',type:'checkbox',id:'floating',checked:loadPreferences().alwaysOnTop,click(item) {
        if (win && !win.isDestroyed()) {win.setAlwaysOnTop(item.checked);savePreferences();}
      }},
      {label:'Reload Orderly',accelerator:'CmdOrCtrl+R',click(){if(win&&!win.isDestroyed())void loadBoard(win).catch(()=>{});}},
      {label:'Connection Diagnostics',click:()=>void diagnostics()}
    ]}, {role:'windowMenu'}
  ]);
  Menu.setApplicationMenu(menu);
}
async function diagnostics() {
  if (!win || win.isDestroyed() || !isBoard(win.webContents.getURL())) return;
  let proxy='Unavailable',probe;
  try {
    const result=await win.webContents.session.resolveProxy(WORKER);
    proxy=result === 'DIRECT' ? 'Direct according to Chromium system settings' : 'System proxy selected';
  } catch {}
  try {probe=await probeWorker(win);}
  catch {probe={error:'Could not run browser probe'};}
  await dialog.showMessageBox(win,{
    type:'info',title:'Orderly connection diagnostics',message:'Chromium connection diagnostics',
    detail:['Electron '+process.versions.electron,'Proxy: '+proxy,
      'Vercel bridge probe: '+(probe.error || 'HTTP '+probe.status+' (401 expected)'),
      'Last transport error: '+lastNetworkError,
      'Last HTTP status: '+(lastStatus ?? 'None'),
      'No access key or task data included.'].join('\n')
  });
}
async function probeWorker(window) {
  return window.webContents.executeJavaScript(`(async () => {
    try {
      const r = await fetch(${JSON.stringify(WORKER)},{
        headers:{Authorization:'Bearer orderly-connectivity-probe-not-a-secret'},cache:'no-store',
        signal:AbortSignal.timeout(30000)
      });
      return {status:r.status,expected:(await r.text()).includes('Invalid access key')};
    } catch(e) {return {error:e.name+': '+e.message};}
  })()`);
}
// Show the native window before any remote navigation. Bound every startup/retry.
function loadBoard(window) {
  if (boardLoad) return boardLoad;
  const navigation = window.loadURL(HOME + '?desktop=' + encodeURIComponent(app.getVersion()) + '&fresh=' + Date.now(), {
    extraHeaders: 'Cache-Control: no-cache, no-store, max-age=0\nPragma: no-cache\n'
  });
  let timer;
  const timeout = new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('Board navigation timed out')),20000);
  });
  boardLoad=Promise.race([navigation,timeout]).catch(error=>{
    if(!window.isDestroyed()) {
      window.webContents.stop();
      if(!selfTest) void dialog.showMessageBox(window,{type:'warning',title:'Orderly',message:'Unable to load the board.',detail:'Use Orderly Window > Reload Orderly to try again.',buttons:['OK']});
    }
    throw error;
  }).finally(()=>{clearTimeout(timer);boardLoad=null;});
  return boardLoad;
}
async function createWindow() {
  const ses = session.defaultSession;
  // Default Chromium system proxy, OS trust and normal web security.
  // No proxy overrides, certificate exceptions, custom headers or fetch overrides.
  ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  ses.setPermissionCheckHandler(()=>false);
  ses.webRequest.onErrorOccurred({urls:['https://orderly-bridge.vercel.app/*']},d=>{
    if (isWorker(d.url)) lastNetworkError=d.error;
  });
  ses.webRequest.onCompleted({urls:['https://orderly-bridge.vercel.app/*']},d=>{
    if (isWorker(d.url)) lastStatus=d.statusCode;
  });
  nativeTheme.themeSource='dark';
  win=new BrowserWindow({
    title:'Orderly',width:378,height:760,minWidth:220,minHeight:280,
    resizable:true,show:false,titleBarStyle:'hidden',backgroundColor:'#080808',
    alwaysOnTop:loadPreferences().alwaysOnTop,
    webPreferences:{
      preload:path.join(__dirname,'compact.cjs'),
      sandbox:true,contextIsolation:true,nodeIntegration:false,
      webSecurity:true,allowRunningInsecureContent:false,webviewTag:false
    }
  });
  const window=win;
  window.webContents.on('will-navigate',(event,url)=>{
    if (!isBoard(url)) {event.preventDefault();openNotion(url);}
  });
  window.webContents.on('will-redirect',(event,url)=>{
    if (!isBoard(url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({url})=>{openNotion(url);return {action:'deny'};});
  window.webContents.on('will-attach-webview',event=>event.preventDefault());
  window.on('closed',()=>{if(win===window)win=null;});
  window.show();
  if(selfTest) assert.equal(window.isVisible(),true,'window must be visible before navigation');
  await loadBoard(window);
  return window;
}
async function runSelfTest() {
  const window=await createWindow();
  const security=window.webContents.getLastWebPreferences();
  assert.equal(security.nodeIntegration,false);
  assert.equal(security.contextIsolation,true);
  assert.equal(security.sandbox,true);
  assert.equal(security.webSecurity,true);
  assert.ok(isBoard(window.webContents.getURL()));
  const compact=await window.webContents.executeJavaScript(
    "Array.from(document.querySelectorAll('style')).some(s=>s.textContent.includes('grid-template-columns:minmax(0,1fr)'))"
  );
  assert.equal(compact,true,'compact styling must load');
  const tabs = await window.webContents.executeJavaScript(`(() => {
    const row = document.querySelector('.tabs');
    const radar = row?.querySelector('[data-view="radar"]');
    const open = row?.querySelector('[data-view="open"]');
    if (!radar || !open || !radar.getBoundingClientRect().width) return false;
    radar.click();
    const board = document.getElementById('board');
    const active = radar.getAttribute('aria-pressed') === 'true' &&
      board.classList.contains('radar-list');
    open.click();
    return active && open.getAttribute('aria-pressed') === 'true' &&
      !board.classList.contains('radar-list');
  })()`);
  assert.ok(tabs, 'Radar and Open must switch inside the Orderly window');
  console.log('Radar tab verified in the packaged Mac window.');
  const drag = await window.webContents.executeJavaScript(`(() => {
    const el = document.getElementById('orderly-window-drag');
    if (!el) return null;
    const r=el.getBoundingClientRect(), css=getComputedStyle(el);
    return {left:r.left,top:r.top,height:r.height,width:r.width,region:css.getPropertyValue('app-region')||css.getPropertyValue('-webkit-app-region'),headerTop:document.querySelector('.top').getBoundingClientRect().top};
  })()`);
  assert.ok(drag && drag.left>=80 && drag.top===0 && drag.height===32 && drag.width>0 && drag.region==='drag' && drag.headerTop>=32,'dedicated window drag strip must not overlap controls or board: '+JSON.stringify(drag));
  assert.equal(window.isAlwaysOnTop(),false);
  window.setAlwaysOnTop(true);
  assert.equal(window.isAlwaysOnTop(),true);
  window.setAlwaysOnTop(false);
  const probe=await probeWorker(window);
  assert.equal(probe.status,401,JSON.stringify(probe)+'; '+lastNetworkError);
  assert.equal(probe.expected,true);
  console.log('Packaged Electron app: renderer security, compact layout, floating window and live Vercel bridge HTTPS/CORS passed (HTTP 401 expected).');
}
app.whenReady().then(async()=>{
  if(selfTest) {
    const timeout=setTimeout(()=>{console.error('Electron self-test timed out');app.exit(1);},90000);
    try {await runSelfTest();clearTimeout(timeout);app.exit(0);}
    catch(e){clearTimeout(timeout);console.error(e);app.exit(1);}
    return;
  }
  installMenu();
  app.on('activate',()=>{if(!win)void createWindow().catch(()=>{});else if(!win.isDestroyed())win.show();});
  void createWindow().catch(error=>{console.error('Orderly startup:',error.message);if(!win)dialog.showErrorBox('Orderly','Unable to create the application window.');});
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
