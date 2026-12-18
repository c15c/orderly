// Native edge tab. No credentials, storage, network calls or renderer IPC.
const TAB_W=46,TAB_H=76;
function geometry(area,size){
  const width=Math.min(size.width,area.width),height=Math.min(size.height,area.height);
  return {panel:{x:area.x+area.width-width,y:area.y+Math.round((area.height-height)/2),width,height},
    tab:{x:area.x+area.width-TAB_W,y:area.y+Math.round((area.height-TAB_H)/2),width:TAB_W,height:TAB_H}};
}
const contains=(r,p)=>p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
const TAB_HTML='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#151515;color:#fafaf7;font:600 15px -apple-system,BlinkMacSystemFont,sans-serif;user-select:none}body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border:1px solid #555;border-right:0;border-radius:10px 0 0 10px}#count{font-size:19px;font-variant-numeric:tabular-nums}#arrow{font-size:19px;line-height:16px;color:#aaa}#label{font-size:8px;letter-spacing:.5px;color:#bbb}</style></head><body><span id="arrow" aria-hidden="true">‹</span><span id="count">…</span><span id="label">OPEN</span></body></html>';
async function readBoardState(window){
  if(window.isDestroyed())return null;
  try{
    const result=await window.webContents.executeJavaScript(`(() => {
      if(typeof data!=='function'||typeof isOpen!=='function'||typeof mode!=='function')return null;
      return {count:mode()&&!connected?null:data().filter(t=>isOpen(t)||t.status==='Waiting').length,
        busy:!!document.querySelector('dialog[open]')||(typeof dragging!=='undefined'&&!!dragging)};
    })()`);
    return result&&typeof result.busy==='boolean'&&(result.count===null||Number.isSafeInteger(result.count)&&result.count>=0)?result:null;
  }catch{return null}
}
function createPeek(window,{BrowserWindow,screen,isBoard,autoPoll=true,animate=true}){
  let tab=null,timer=null,phase='off',generation=0,original=null,displayId=null,size=null,lastInside=0;
  let pinned=false,blurTimer=null,held=false,reading=false,lastRead=0,boardBusy=false,lastCount=null,lastLabel='';
  const currentDisplay=()=>screen.getAllDisplays().find(d=>d.id===displayId)||screen.getPrimaryDisplay();
  const layout=()=>geometry(currentDisplay().workArea,size);
  function updateLabel(){
    if(!tab||tab.isDestroyed())return;
    const label=lastCount===null?'…':lastCount>999?'999+':String(lastCount);
    if(label===lastLabel)return;
    lastLabel=label;
    void tab.webContents.executeJavaScript('document.getElementById("count").textContent='+JSON.stringify(label)).catch(()=>{lastLabel=''});
  }
  async function refresh(){
    if(reading||phase==='off'||window.isDestroyed()||!isBoard(window.webContents.getURL()))return;
    reading=true;const token=generation;
    try{
      const state=await readBoardState(window);
      if(token!==generation||phase==='off')return;
      if(state){boardBusy=state.busy;lastCount=state.count;updateLabel()}
      else{lastCount=null;updateLabel()}
    }finally{reading=false}
  }
  async function start(){
    if(phase!=='off')return;
    original={bounds:window.getBounds(),top:window.isAlwaysOnTop()};
    displayId=screen.getDisplayMatching(original.bounds).id;
    size={width:original.bounds.width,height:original.bounds.height};
    const bounds=layout().tab;
    tab=new BrowserWindow({...bounds,show:false,frame:false,resizable:false,movable:false,focusable:true,skipTaskbar:true,
      alwaysOnTop:true,hasShadow:false,backgroundColor:'#151515',title:'Orderly outstanding orders',
      webPreferences:{partition:'orderly-peek-tab',sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
    tab.webContents.on('before-mouse-event',onTabMouse);
    window.webContents.on('before-mouse-event',onPanelMouse);
    window.on('blur',onBlur);window.on('focus',cancelBlur);
    tab.webContents.on('will-navigate',e=>e.preventDefault());
    tab.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    try{
      await tab.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(TAB_HTML));
      if(window.isDestroyed()||!tab||tab.isDestroyed())throw Error('Window closed');
      phase='open';window.setAlwaysOnTop(true);lastInside=Date.now();lastLabel='';lastCount=null;
      if(autoPoll)timer=setInterval(tick,100);
      await refresh();
    }catch(e){stop();throw e}
  }
  function move(bounds){if(!window.isDestroyed())window.setBounds(bounds,false)}
  async function slide(from,to,token){
    if(!animate){move(to);return}
    for(let i=1;i<=5;i++){
      if(token!==generation||window.isDestroyed())return;
      const k=i/5;move({...to,x:Math.round(from.x+(to.x-from.x)*k)});
      if(i<5)await new Promise(r=>setTimeout(r,22));
    }
  }
  function cancelBlur(){clearTimeout(blurTimer);blurTimer=null;}
  function pin(){cancelBlur();pinned=true;}
  function onTabMouse(_event,mouse){if(mouse.type==='mouseDown'&&mouse.button==='left'){pin();void reveal(true).catch(()=>stop());}}
  function onPanelMouse(_event,mouse){if(mouse.type==='mouseDown'&&(phase==='open'||phase==='moving'))pin();}
  function onBlur(){
    if(!pinned||phase!=='open')return;
    cancelBlur();
    blurTimer=setTimeout(()=>{
      blurTimer=null;
      if(phase!=='open'||window.isDestroyed()||window.isFocused())return;
      pinned=false;lastInside=Date.now();
      void tuck().catch(()=>stop());
    },150);
  }
  async function tuck(){
    if(phase!=='open'||pinned||held||boardBusy||window.isDestroyed()||!tab||tab.isDestroyed()||window.isFullScreen())return;
    const bounds=window.getBounds();size={width:bounds.width,height:bounds.height};
    const target=layout();phase='moving';const token=++generation;
    tab.setBounds(target.tab);tab.showInactive();updateLabel();
    // Only slide a panel already docked to the edge; never move a free window across the desktop.
    if(animate&&Math.abs(bounds.x-target.panel.x)<4&&Math.abs(bounds.y-target.panel.y)<4)
      await slide(bounds,{...target.panel,x:target.panel.x+36},token);
    if(token!==generation||window.isDestroyed())return;
    if(pinned){move(target.panel);tab.hide();phase='open';window.show();window.focus();return;}
    window.hide();move(target.panel);phase='hidden';lastInside=Date.now();void refresh();
  }
  async function reveal(activate=false){
    if(activate)pin();
    if(phase==='open'){lastInside=Date.now();if(window.isMinimized())window.restore();if(activate){window.show();window.focus()}else window.showInactive();return}
    if(phase!=='hidden'||window.isDestroyed()||!tab||tab.isDestroyed())return;
    phase='moving';const token=++generation,target=layout().panel;
    if(window.isMinimized())window.restore();
    const start={...target,x:target.x+(animate?36:0)};
    move(start);window.showInactive();
    await slide(start,target,token);
    if(token!==generation||window.isDestroyed())return;
    phase='open';tab.hide();lastInside=Date.now();if(pinned){window.show();window.focus()}void refresh();
  }
  function tick(){
    if(phase==='off'||window.isDestroyed()||!tab||tab.isDestroyed())return;
    const now=Date.now();
    if(now-lastRead>=1000){lastRead=now;void refresh()}
    if(phase==='moving')return;
    const point=screen.getCursorScreenPoint();
    if(phase==='hidden'){
      const b=layout().tab;
      const old=tab.getBounds();if(old.x!==b.x||old.y!==b.y)tab.setBounds(b);
      if(contains(b,point))void reveal().catch(()=>stop());
      return;
    }
    if(pinned||held||boardBusy||window.isFullScreen()||contains(window.getBounds(),point)){lastInside=now;return}
    if(now-lastInside>=650)void tuck().catch(()=>stop());
  }
  function stop(restore=true){
    generation++;phase='off';pinned=false;cancelBlur();window.removeListener('focus',cancelBlur);window.removeListener('blur',onBlur);if(!window.isDestroyed())window.webContents.removeListener('before-mouse-event',onPanelMouse);held=false;boardBusy=false;clearInterval(timer);timer=null;
    if(tab&&!tab.isDestroyed())tab.destroy();tab=null;
    if(restore&&original&&!window.isDestroyed()){
      const d=screen.getDisplayMatching(original.bounds),a=d.workArea,b=original.bounds;
      const width=Math.min(b.width,a.width),height=Math.min(b.height,a.height);
      window.setBounds({x:Math.max(a.x,Math.min(b.x,a.x+a.width-width)),y:Math.max(a.y,Math.min(b.y,a.y+a.height-height)),width,height});
      window.setAlwaysOnTop(original.top);if(window.isMinimized())window.restore();window.show();
    }
    original=null;
  }
  return {start,stop,tuck,reveal,refresh,hold(value){held=value;lastInside=Date.now()},setNormalTop(value){if(original)original.top=value},
    active:()=>phase!=='off',state:()=>({phase,pinned,count:lastCount,tabVisible:!!tab&&!tab.isDestroyed()&&tab.isVisible(),tabBounds:tab&&!tab.isDestroyed()?tab.getBounds():null})};
}
module.exports={createPeek,geometry,contains,readBoardState};
