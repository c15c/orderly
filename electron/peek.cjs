// Native edge tab. No credentials, storage, network calls or renderer IPC.
const TAB_W=20,TAB_H=46;
function geometry(area,size){
  const width=Math.min(size.width,area.width),height=Math.min(size.height,area.height);
  return {panel:{x:area.x+area.width-width,y:area.y+Math.round((area.height-height)/2),width,height},
    tab:{x:area.x+area.width-TAB_W,y:area.y+Math.round((area.height-TAB_H)/2),width:TAB_W,height:TAB_H}};
}
const contains=(r,p)=>p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
const TAB_HTML="<!doctype html><html><head><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color:#fafafa;font:600 11px -apple-system,BlinkMacSystemFont,sans-serif;user-select:none}body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border:1px solid rgba(255,255,255,.25);border-right:0;border-radius:10px 0 0 10px;background:linear-gradient(100deg,rgba(90,93,99,.94),rgba(47,49,54,.94))}#count{font-size:11px;font-weight:650;font-variant-numeric:tabular-nums;line-height:13px;letter-spacing:-.4px;text-align:center;max-width:19px}#count.compact{font-size:8px;letter-spacing:-.5px}#arrow{width:6px;height:6px;border-left:1.5px solid rgba(255,255,255,.85);border-bottom:1.5px solid rgba(255,255,255,.85);transform:rotate(45deg);margin-left:2px}</style></head><body><span id=\"count\" aria-label=\"Outstanding orders\">…</span><span id=\"arrow\" aria-hidden=\"true\"></span></body></html>";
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
  let held=false,reading=false,lastRead=0,boardBusy=false,lastCount=null,lastLabel='';
  const currentDisplay=()=>screen.getAllDisplays().find(d=>d.id===displayId)||screen.getPrimaryDisplay();
  const layout=()=>geometry(currentDisplay().workArea,size);
  function updateLabel(){
    if(!tab||tab.isDestroyed())return;
    const label=lastCount===null?'…':lastCount>99?'99+':String(lastCount);
    if(label===lastLabel)return;
    lastLabel=label;
    void tab.webContents.executeJavaScript(`(() => {const el=document.getElementById('count');el.textContent=${JSON.stringify(label)};el.classList.toggle('compact',${label.length>2});el.setAttribute('aria-label',${JSON.stringify(lastCount===null?'Outstanding order count unavailable':lastCount+' outstanding orders')})})()`).catch(()=>{lastLabel=''});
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
    tab=new BrowserWindow({...bounds,show:false,frame:false,resizable:false,movable:false,focusable:false,skipTaskbar:true,
      alwaysOnTop:true,hasShadow:false,transparent:true,backgroundColor:'#00000000',title:'Orderly outstanding orders',
      webPreferences:{partition:'orderly-peek-tab',sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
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
    for(let i=1;i<=10;i++){
      if(token!==generation||window.isDestroyed())return;
      const t=i/10,k=t*t*(3-2*t);move({...to,x:Math.round(from.x+(to.x-from.x)*k)});
      if(i<10)await new Promise(r=>setTimeout(r,20));
    }
  }
  async function tuck(){
    if(phase!=='open'||held||boardBusy||window.isDestroyed()||!tab||tab.isDestroyed()||window.isFullScreen())return;
    const bounds=window.getBounds();size={width:bounds.width,height:bounds.height};
    const target=layout();phase='moving';const token=++generation;
    tab.setBounds(target.tab);tab.showInactive();updateLabel();
    // Only slide a panel already docked to the edge; never move a free window across the desktop.
    if(animate&&Math.abs(bounds.x-target.panel.x)<4&&Math.abs(bounds.y-target.panel.y)<4)
      await slide(bounds,{...target.panel,x:target.panel.x+36},token);
    if(token!==generation||window.isDestroyed())return;
    window.hide();move(target.panel);phase='hidden';lastInside=Date.now();void refresh();
  }
  async function reveal(){
    if(phase==='open'){lastInside=Date.now();if(window.isMinimized())window.restore();window.show();return}
    if(phase!=='hidden'||window.isDestroyed()||!tab||tab.isDestroyed())return;
    phase='moving';const token=++generation,target=layout().panel;
    if(window.isMinimized())window.restore();
    const start={...target,x:target.x+(animate?36:0)};
    move(start);window.showInactive();tab.hide();
    await slide(start,target,token);
    if(token!==generation||window.isDestroyed())return;
    phase='open';lastInside=Date.now();void refresh();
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
    if(held||boardBusy||window.isFullScreen()||contains(window.getBounds(),point)){lastInside=now;return}
    if(now-lastInside>=650)void tuck().catch(()=>stop());
  }
  function stop(restore=true){
    generation++;phase='off';held=false;boardBusy=false;clearInterval(timer);timer=null;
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
    active:()=>phase!=='off',state:()=>({phase,count:lastCount,tabVisible:!!tab&&!tab.isDestroyed()&&tab.isVisible(),tabBounds:tab&&!tab.isDestroyed()?tab.getBounds():null})};
}
module.exports={createPeek,geometry,contains,readBoardState};
