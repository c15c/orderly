const {app,BrowserWindow,Menu,dialog,shell,session,nativeTheme,screen,systemPreferences} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawn}=require('node:child_process');
const {HOME,WORKER,isBoard,isNotion,isWorker} = require('./rules.cjs');

const {createPeek,readBoardState} = require('./peek.cjs');
const selfTest = process.argv.includes('--self-test');
app.setName('Orderly');
// Keep the existing Chromium and preferences profile independent of bundle branding.
if(!selfTest)app.setPath('userData',path.join(app.getPath('appData'),'Orderly'));
if (selfTest) app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'orderly-smoke-')));
let dockStatus='Not running', dockReport={};
let docked=false, dockBounds=null, dockTimer=null, reserveSpace=false, dockHelper=null, helperSignature='', helperGeneration=0, helperPrompt=false;
let win, peek=null, peekSwitching=false, normalTop=false, boardLoad = null, lastNetworkError = 'No network error recorded', lastStatus = null;
function preferencePath() { return path.join(app.getPath('userData'),'window-settings.json'); }
function loadPreferences() {
  try { const p=JSON.parse(fs.readFileSync(preferencePath(),'utf8'));return {alwaysOnTop:p.alwaysOnTop===true,peekMode:p.peekMode===true,docked:p.docked===true,reserveSpace:p.reserveSpace===true}; }
  catch { return {alwaysOnTop:false,peekMode:false}; }
}
function savePreferences() {
  if (selfTest || !win || win.isDestroyed()) return;
  try {
    fs.mkdirSync(app.getPath('userData'),{recursive:true});
    fs.writeFileSync(preferencePath(),JSON.stringify({alwaysOnTop:normalTop,peekMode:!!peek?.active(),docked,reserveSpace}),{mode:0o600});
  } catch { console.error('Could not save window preference'); }
}
function openNotion(url) { if (isNotion(url)) void shell.openExternal(url).catch(()=>{}); }
async function setPeekMode(enabled){
  if(peekSwitching||!win||win.isDestroyed())return;
  peekSwitching=true;
  const item=Menu.getApplicationMenu()?.getMenuItemById('peek-mode');
  if(item)item.enabled=false;
  try{
    if(enabled){
      if(docked)setDock(false);
      if(!peek)peek=createPeek(win,{BrowserWindow,screen,isBoard});
      await peek.start();
    }else{peek?.stop();peek=null;}
  }catch(e){peek?.stop();peek=null;console.error('Peek mode:',e.message);if(win&&!win.isDestroyed())void dialog.showMessageBox(win,{type:'warning',message:'Peek mode could not start.',buttons:['OK']});}
  finally{peekSwitching=false;if(item){item.checked=!!peek?.active();item.enabled=true}savePreferences();}
}
function stopDockHelper(){
  helperGeneration++;helperSignature='';dockStatus='Not running';
  const old=dockHelper;dockHelper=null;
  if(old&&!old.killed)old.kill('SIGTERM');
  return old;
}
function syncDockHelper(){
  if(!docked||!reserveSpace||selfTest||process.platform!=='darwin'||!win||win.isDestroyed())return;
  const a=screen.getDisplayMatching(win.getBounds()).workArea;
  const width=win.getBounds().width,signature=[a.x,a.y,a.width,a.height,width].join(',');
  if(signature===helperSignature)return;
  const old=stopDockHelper(),generation=helperGeneration;
  helperSignature=signature;
  const start=()=>{
    if(generation!==helperGeneration||!docked||!reserveSpace)return;
    const bin=app.isPackaged?path.join(process.resourcesPath,'orderly-dock'):path.join(__dirname,'build','orderly-dock');
    const prompt=helperPrompt?'prompt':'quiet';helperPrompt=false;
    if(!systemPreferences.isTrustedAccessibilityClient(false)&&prompt==='prompt')systemPreferences.isTrustedAccessibilityClient(true);
    dockStatus='Starting helper';dockReport={};
    const child=spawn(bin,[a.x,a.y,a.width,a.height,width,process.pid,process.pid,prompt].map(String),{stdio:['ignore','pipe','pipe']});
    let buffer='';child.stdout.on('data',chunk=>{if(generation!==helperGeneration)return;buffer+=chunk.toString();let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);try{dockReport=JSON.parse(line);dockStatus=dockReport.trusted?'Running':'Waiting for Accessibility permission';}catch{}}if(buffer.length>8192)buffer='';});
    child.stderr.on('data',()=>{if(generation===helperGeneration)dockStatus='Helper reported an error';});
    dockHelper=child;
    const failed=(reason)=>{
      if(generation!==helperGeneration)return;
      dockHelper=null;helperSignature='';reserveSpace=false;dockStatus='Stopped: '+reason;
      const item=Menu.getApplicationMenu()?.getMenuItemById('reserve-space');if(item)item.checked=false;
      savePreferences();
      if(win&&!win.isDestroyed())void dialog.showMessageBox(win,{type:'info',message:'Allow Orderly to manage window positions in macOS Accessibility settings, then enable Reserve desktop space again.',detail:'System Settings > Privacy & Security > Accessibility. Dock right remains available.',buttons:['OK']});
    };
    child.once('error',error=>failed(error.code||'launch error'));child.once('exit',(code,signal)=>{if(generation===helperGeneration&&reserveSpace)failed('exit '+(code??signal))});
  };
  if(old&&old.exitCode===null)old.once('close',start);else start();
}
function alignDock(){
  if(!docked||!win||win.isDestroyed())return;
  const current=win.getBounds(),a=screen.getDisplayMatching(current).workArea;
  const width=Math.min(a.width,Math.max(220,current.width));
  const target={x:a.x+a.width-width,y:a.y,width,height:a.height};
  if(Object.keys(target).some(k=>target[k]!==current[k]))win.setBounds(target);
  syncDockHelper();
}
function scheduleDock(){if(!docked)return;clearTimeout(dockTimer);dockTimer=setTimeout(alignDock,120);}
function setDock(enabled){
  if(!win||win.isDestroyed())return;
  if(enabled&&peek?.active()){peek.stop();peek=null;const item=Menu.getApplicationMenu()?.getMenuItemById('peek-mode');if(item)item.checked=false;}
  if(enabled){
    if(!docked)dockBounds=win.getBounds();
    docked=true;alignDock();win.setAlwaysOnTop(true);
  }else{
    docked=false;stopDockHelper();clearTimeout(dockTimer);if(dockBounds)win.setBounds(dockBounds);dockBounds=null;win.setAlwaysOnTop(normalTop);
  }
  const item=Menu.getApplicationMenu()?.getMenuItemById('dock-right');if(item)item.checked=docked;
  savePreferences();
}
async function dockDiagnostics(){
  if(!win||win.isDestroyed())return;
  const info=dockReport;
  const result=await dialog.showMessageBox(win,{type:'info',title:'orderly. desktop space',message:dockStatus,detail:[
    'Orderly Accessibility: '+(systemPreferences.isTrustedAccessibilityClient(false)?'Granted':'Not granted'),
    'Helper Accessibility: '+(info.trusted===true?'Granted':info.trusted===false?'Not granted':'Not reported'),
    'Docked: '+docked+' · Reserve enabled: '+reserveSpace,
    'Windows examined: '+(info.examined??0)+' · Overlapping: '+(info.overlapping??0),
    'Adjusted: '+(info.adjusted??0)+' · Failed: '+(info.failed??0),
    'Last AX error: '+(info.error??'None reported'),
    'Only ordinary resizable windows on this display are managed.'
  ].join('\n'),buttons:['OK','Open Accessibility settings'],defaultId:0,cancelId:0});
  if(result.response===1)void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
}
function installMenu() {
  const menu = Menu.buildFromTemplate([
    {role:'appMenu'}, {role:'editMenu'},
    {label:'Orderly Window',submenu:[
      {label:'Always on Top',type:'checkbox',id:'floating',checked:loadPreferences().alwaysOnTop,click(item) {
        if (win && !win.isDestroyed()) {normalTop=item.checked;if(peek?.active())peek.setNormalTop(normalTop);else if(!docked)win.setAlwaysOnTop(normalTop);savePreferences();}
      }},
      {label:'Dock right (always on top)',type:'checkbox',id:'dock-right',checked:false,click(item){setDock(item.checked);}},
      {label:'Reserve desktop space (Accessibility)',type:'checkbox',id:'reserve-space',checked:loadPreferences().reserveSpace===true,click(item){reserveSpace=item.checked;if(reserveSpace){helperPrompt=true;if(!docked)setDock(true);else syncDockHelper();}else stopDockHelper();savePreferences();}},
      {label:'Desktop space diagnostics',click:()=>{peek?.hold(true);void dockDiagnostics().finally(()=>peek?.hold(false));}},
      {label:'Peek Mode',type:'checkbox',id:'peek-mode',checked:false,click(item){void setPeekMode(item.checked);}},
      {label:'Reload Orderly',accelerator:'CmdOrCtrl+R',click(){if(win&&!win.isDestroyed())void loadBoard(win).catch(()=>{});}},
      {label:'Connection Diagnostics',click:()=>{peek?.hold(true);void diagnostics().finally(()=>peek?.hold(false));}}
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
  const target=new URL(HOME);target.searchParams.set('desktop',app.getVersion());target.searchParams.set('fresh',String(Date.now()));
  const navigation=window.loadURL(target.href,{extraHeaders:'Cache-Control: no-cache, no-store, max-age=0\nPragma: no-cache\n'});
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
  normalTop=loadPreferences().alwaysOnTop;reserveSpace=loadPreferences().reserveSpace===true;
  win=new BrowserWindow({
    title:'orderly.',width:378,height:760,minWidth:220,minHeight:280,
    resizable:true,show:false,titleBarStyle:'hidden',backgroundColor:'#080808',
    alwaysOnTop:normalTop,
    webPreferences:{
      preload:path.join(__dirname,'compact.cjs'),
      sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,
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
  window.on('move',scheduleDock);window.on('resize',scheduleDock);
  screen.on('display-metrics-changed',scheduleDock);
  window.on('closed',()=>{screen.removeListener('display-metrics-changed',scheduleDock);clearTimeout(dockTimer);stopDockHelper();if(win===window){peek?.stop(false);peek=null;win=null;docked=false;dockBounds=null;}});
  window.show();
  if(selfTest) assert.equal(window.isVisible(),true,'window must be visible before navigation');
  await loadBoard(window);
  if(!selfTest&&loadPreferences().docked)setDock(true);else if(!selfTest&&loadPreferences().peekMode)void setPeekMode(true);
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
  const nativePeek=createPeek(window,{BrowserWindow,screen,isBoard,autoPoll:false,animate:false});
  const boardState=await readBoardState(window);
  assert.ok(boardState&&Number.isSafeInteger(boardState.count),'outstanding count must be available for local demo board');
  const originalTop=window.isAlwaysOnTop();
  await nativePeek.start();await nativePeek.tuck();
  assert.equal(nativePeek.state().count,boardState.count);
  assert.equal(nativePeek.state().tabVisible,true);
  assert.equal(window.isVisible(),false);
  assert.equal(await window.webContents.executeJavaScript('document.hidden'),false,'board refresh must remain active when tucked');
  await nativePeek.reveal();assert.equal(window.isVisible(),true);assert.equal(nativePeek.state().tabVisible,false);
  await nativePeek.reveal(true);assert.equal(nativePeek.state().pinned,true);await nativePeek.tuck();assert.equal(window.isVisible(),true,'clicked Peek stays open');
  nativePeek.stop();assert.equal(window.isAlwaysOnTop(),originalTop);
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
  app.on('activate',()=>{if(!win)void createWindow().catch(()=>{});else if(!win.isDestroyed()){if(peek?.active())void peek.reveal(true);else win.show();}});
  void createWindow().catch(error=>{console.error('Orderly startup:',error.message);if(!win)dialog.showErrorBox('Orderly','Unable to create the application window.');});
});
app.on('before-quit',()=>stopDockHelper());
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
