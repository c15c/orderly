const test=require('node:test'),assert=require('node:assert/strict');
const {geometry,contains}=require('./peek.cjs');
test('right edge tab and centered panel respect monitor work area',()=>{
  const a={x:-1440,y:24,width:1440,height:876},g=geometry(a,{width:378,height:760});
  assert.deepEqual(g.tab,{x:-46,y:424,width:46,height:76});
  assert.deepEqual(g.panel,{x:-378,y:82,width:378,height:760});
  assert.equal(contains(g.tab,{x:-1,y:450}),true);
  assert.equal(contains(g.tab,{x:0,y:450}),false);
});
test('small monitor clamps panel size',()=>{
  const g=geometry({x:10,y:20,width:320,height:600},{width:378,height:760});
  assert.deepEqual(g.panel,{x:10,y:20,width:320,height:600});
});

test('explicit click pins Peek until focus leaves; pointer movement does not unpin',async()=>{
  const {EventEmitter}=require('node:events'),{createPeek}=require('./peek.cjs');
  const area={x:0,y:0,width:1440,height:900};
  class Mock extends EventEmitter{
    constructor(opts={}){super();this.bounds={x:opts.x??1062,y:opts.y??70,width:opts.width??378,height:opts.height??760};this.visible=true;this.focused=false;this.webContents=new EventEmitter();this.webContents.executeJavaScript=async()=>({count:3,busy:false});this.webContents.getURL=()=> 'https://c15c.github.io/orderly/';this.webContents.setWindowOpenHandler=()=>{}}
    getBounds(){return this.bounds}setBounds(b){this.bounds=b}isAlwaysOnTop(){return false}setAlwaysOnTop(){}isDestroyed(){return false}isFullScreen(){return false}isMinimized(){return false}isVisible(){return this.visible}isFocused(){return this.focused}show(){this.visible=true}showInactive(){this.visible=true}hide(){this.visible=false}focus(){this.focused=true;this.emit('focus')}destroy(){}async loadURL(){}
  }
  const win=new Mock(),screen={getDisplayMatching:()=>({id:1,workArea:area}),getAllDisplays:()=>[{id:1,workArea:area}],getPrimaryDisplay:()=>({id:1,workArea:area}),getCursorScreenPoint:()=>({x:10,y:10})};
  const peek=createPeek(win,{BrowserWindow:Mock,screen,isBoard:()=>true,autoPoll:false,animate:false});
  try{
    await peek.start();await peek.tuck();await peek.reveal();
    assert.equal(peek.state().pinned,false);
    win.webContents.emit('before-mouse-event',{}, {type:'mouseDown',button:'left'});
    assert.equal(peek.state().pinned,true);
    win.webContents.emit('before-mouse-event',{}, {type:'mouseMove'});
    await peek.tuck();assert.equal(win.isVisible(),true);
    win.focused=false;win.emit('blur');await new Promise(r=>setTimeout(r,220));
    assert.equal(peek.state().pinned,false);assert.equal(win.isVisible(),false);
  }finally{peek.stop()}
});
