// Safe bridge between the robot page and the Electron main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cosmos', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  setIgnore: (ignore) => ipcRenderer.send('set-ignore', !!ignore),
  focus: (on) => ipcRenderer.send('focus', !!on),
  showMenu: () => ipcRenderer.send('show-menu'),
  openExternal: (url) => ipcRenderer.send('open-external', String(url)),
  saveSettings: (patch) => ipcRenderer.send('save-settings', patch),
  notify: (title, body) => ipcRenderer.send('notify', String(title), String(body)),
  restartBackend: () => ipcRenderer.send('restart-backend'),
  chooseDesign: (key) => ipcRenderer.send('choose-design', String(key)),
  onCommand: (cb) => ipcRenderer.on('cmd', (_e, msg) => cb(msg)),
});
