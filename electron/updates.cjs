// Desktop-only updates. Never install an ad-hoc or unsigned replacement.
const {app, autoUpdater, dialog, shell} = require('electron');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const RELEASES = 'https://github.com/c15c/orderly/releases';
const FEED = RELEASES + '/latest/download/RELEASES.json';
function hasDeveloperSignature() {
  if (!app.isPackaged || process.platform !== 'darwin') return false;
  const bundle = path.resolve(path.dirname(process.execPath), '../..');
  try {
    execFileSync('/usr/bin/codesign',['--verify','--strict','-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists',bundle],{stdio:'ignore'});
    return true;
  } catch { return false; }
}
function createUpdateController(getWindow) {
  let busy = false, ready = false, initialized = false;
  function show(options) {
    const window = getWindow();
    return window && !window.isDestroyed() ? dialog.showMessageBox(window,options) : dialog.showMessageBox(options);
  }
  function promptRestart() {
    return show({type:'info',title:'Orderly update',message:'An update is ready.',detail:'Your existing board settings will be retained. Restart Orderly to install the update.',buttons:['Restart & update','Later'],defaultId:0,cancelId:1})
      .then(({response})=>{if(response===0) autoUpdater.quitAndInstall();});
  }
  function error() {
    busy = false;
    void show({type:'warning',title:'Orderly update',message:'Could not check for or install an update.',detail:'Your installed version is unchanged. A signed release must be available and reachable.',buttons:['OK']});
  }
  return async function check() {
    if (ready) return promptRestart();
    if (busy) return show({type:'info',message:'An update check is already running.',buttons:['OK']});
    if (!hasDeveloperSignature()) {
      const {response}=await show({type:'info',title:'Orderly update',message:'This build is not eligible for automatic installation.',detail:'A Developer ID-signed Orderly build is required. You can check the releases page for new builds.',buttons:['View releases','Cancel'],defaultId:0,cancelId:1});
      if(response===0) await shell.openExternal(RELEASES);
      return;
    }
    try {
      if (!initialized) {
        autoUpdater.on('error',error);
        autoUpdater.on('update-not-available',()=>{busy=false;void show({type:'info',message:'Orderly is up to date.',buttons:['OK']});});
        autoUpdater.on('update-downloaded',()=>{busy=false;ready=true;void promptRestart();});
        autoUpdater.setFeedURL({url:FEED,serverType:'json'});
        initialized=true;
      }
      busy=true;
      autoUpdater.checkForUpdates();
    } catch { error(); }
  };
}
module.exports = {createUpdateController};
