// Cosmos desktop robot — Electron main process.
// Creates a transparent, click-through, always-on-top overlay across the screen
// where the 3D robot lives, plus a tray icon, hotkeys and the robot picker.
const { app, BrowserWindow, screen, ipcMain, Menu, Tray, nativeImage, globalShortcut, shell, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');

// When started by the one-file launcher (cosmos.py) we get a small JSON config with all paths.
const LAUNCH = (() => {
  const arg = process.argv.find(a => a.startsWith('--cosmos-config='));
  if (!arg) return null;
  try { return JSON.parse(fs.readFileSync(arg.slice('--cosmos-config='.length), 'utf8')); } catch { return null; }
})();
const ROOT = path.join(__dirname, '..');
const BACKEND = (LAUNCH && LAUNCH.backend_dir) || path.join(ROOT, 'backend');
const TOKEN_FILE = (LAUNCH && LAUNCH.token_file) || path.join(BACKEND, 'data', 'ui_token.txt');
const PORT = parseInt((LAUNCH && LAUNCH.port) || process.env.COSMOS_PORT || readEnvValue('COSMOS_PORT') || '8765', 10);
const SETTINGS_FILE = (LAUNCH && LAUNCH.settings_file) || path.join(BACKEND, '.env');
const DESIGNS = [['pip', 'Pip'], ['rusty', 'Rusty'], ['mochi', 'Mochi'], ['orbit', 'Orbit']];

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.setAppUserModelId('com.cosmos.desktoprobot');
// Transparent overlays need GPU compositing; keep the robot animating when unfocused.
app.commandLine.appendSwitch('disable-renderer-backgrounding');

let overlay = null, picker = null, tray = null;
let hidden = false;

// ------------------------------------------------------------------ settings
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = { design: 'pip', size: 'medium', roam: true, voice: true, mic: true, autostart: true, x: null };
let settings = { ...DEFAULTS };
function loadSettings() {
  if (LAUNCH && LAUNCH.default_design) DEFAULTS.design = LAUNCH.default_design;
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
}
let saveTimer = null;
function saveSettings(patch) {
  Object.assign(settings, patch || {});
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error(e); }
  }, 400);
}

function readEnvValue(key) {
  try {
    const txt = fs.readFileSync(path.join(BACKEND, '.env'), 'utf8');
    const m = txt.match(new RegExp('^\\s*' + key + '\\s*=\\s*(.*)\\s*$', 'm'));
    return m ? m[1].trim().replace(/^['"]|['"]$/g, '') : '';
  } catch { return ''; }
}
function readToken() {
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { return ''; }
}

// ------------------------------------------------------------------ backend (the brain)
function pingBackend() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/health', timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
function findPython() {
  if (LAUNCH && LAUNCH.python && fs.existsSync(LAUNCH.python)) return LAUNCH.python;
  const win = process.platform === 'win32';
  const candidates = win
    ? [path.join(BACKEND, '.venv', 'Scripts', 'pythonw.exe'), path.join(BACKEND, '.venv', 'Scripts', 'python.exe')]
    : [path.join(BACKEND, '.venv', 'bin', 'python3'), path.join(BACKEND, '.venv', 'bin', 'python')];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return win ? 'pythonw' : 'python3';
}
let starting = false;
async function ensureBackend(force = false) {
  if (starting) return;
  if (!force && await pingBackend()) return;
  starting = true;
  try {
    const py = findPython();
    const child = spawn(py, ['cosmos_supervisor.py'], { cwd: BACKEND, detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (e) => console.error('Could not start backend:', e.message));
    child.unref();
  } catch (e) {
    console.error('Backend start failed', e);
  }
  setTimeout(() => { starting = false; }, 8000);
}
function postBackend(pathname) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method: 'POST', headers: { 'X-Cosmos-Token': readToken() }, timeout: 3000 }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', () => resolve(0));
    req.end();
  });
}

// ------------------------------------------------------------------ windows
function createOverlay() {
  const wa = screen.getPrimaryDisplay().workArea;
  overlay = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height,
    transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: true,
    backgroundColor: '#00000000', title: 'Cosmos',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  overlay.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  overlay.webContents.on('will-navigate', (e) => e.preventDefault());
  const fit = () => {
    if (!overlay || overlay.isDestroyed()) return;
    const w = screen.getPrimaryDisplay().workArea;
    overlay.setBounds({ x: w.x, y: w.y, width: w.width, height: w.height });
  };
  screen.on('display-metrics-changed', fit);
  screen.on('display-added', fit);
  screen.on('display-removed', fit);
  // re-assert topmost now and then (some full-screen apps steal it)
  setInterval(() => { if (overlay && !overlay.isDestroyed() && !hidden) overlay.setAlwaysOnTop(true, 'screen-saver'); }, 15000);
}

function openPicker() {
  if (picker && !picker.isDestroyed()) { picker.focus(); return; }
  picker = new BrowserWindow({
    width: 1000, height: 480, resizable: true, title: 'Choose your Cosmos robot', autoHideMenuBar: true,
    backgroundColor: '#12142a',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  picker.loadFile(path.join(__dirname, 'renderer', 'gallery.html'), { query: { current: settings.design } });
}

function send(msg) { if (overlay && !overlay.isDestroyed()) overlay.webContents.send('cmd', msg); }

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
}

function toggleHidden(force) {
  hidden = force != null ? force : !hidden;
  if (!overlay) return;
  if (hidden) overlay.hide(); else { overlay.showInactive(); overlay.setAlwaysOnTop(true, 'screen-saver'); }
  buildTray();
}

// ------------------------------------------------------------------ menus
function menuTemplate() {
  return [
    { label: 'Talk to Cosmos', accelerator: 'Ctrl+Alt+C', click: () => send({ type: 'listen' }) },
    { label: 'Type a question', accelerator: 'Ctrl+Alt+Space', click: () => typeQuestion() },
    { label: 'Stop / be quiet', click: () => send({ type: 'stop' }) },
    { type: 'separator' },
    { label: 'Read me the news', click: () => send({ type: 'quick', name: 'news' }) },
    { label: "What's important in my email?", click: () => send({ type: 'quick', name: 'mail' }) },
    { label: 'Email me the news briefing now', click: () => send({ type: 'quick', name: 'news_email' }) },
    {
      label: 'Fun', submenu: [
        { label: 'Dance!', click: () => send({ type: 'perform', name: 'dance' }) },
        { label: 'Wave', click: () => send({ type: 'perform', name: 'wave' }) },
        { label: 'Run around', click: () => send({ type: 'perform', name: 'run' }) },
        { label: 'Sit down', click: () => send({ type: 'perform', name: 'sit' }) },
        { label: 'Go to sleep', click: () => send({ type: 'perform', name: 'sleep' }) },
      ],
    },
    { type: 'separator' },
    { label: 'Choose robot…', click: () => openPicker() },
    {
      label: 'Robot', submenu: DESIGNS.map(([key, name]) => ({
        label: name, type: 'radio', checked: settings.design === key,
        click: () => { saveSettings({ design: key }); send({ type: 'design', key }); buildTray(); },
      })),
    },
    {
      label: 'Size', submenu: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']].map(([key, name]) => ({
        label: name, type: 'radio', checked: settings.size === key,
        click: () => { saveSettings({ size: key }); send({ type: 'size', size: key }); buildTray(); },
      })),
    },
    { label: 'Walk around the screen', type: 'checkbox', checked: settings.roam, click: (i) => { saveSettings({ roam: i.checked }); send({ type: 'roam', on: i.checked }); } },
    { label: 'Speak replies out loud', type: 'checkbox', checked: settings.voice, click: (i) => { saveSettings({ voice: i.checked }); send({ type: 'voice', on: i.checked }); } },
    { label: 'Listen for "Cosmos" (microphone)', type: 'checkbox', checked: settings.mic, click: (i) => { saveSettings({ mic: i.checked }); send({ type: 'mic', on: i.checked }); } },
    { type: 'separator' },
    { label: hidden ? 'Show Cosmos' : 'Hide Cosmos', accelerator: 'Ctrl+Alt+H', click: () => toggleHidden() },
    { label: process.platform === 'darwin' ? 'Start when I log in' : 'Start with Windows', type: 'checkbox', checked: settings.autostart, click: (i) => { saveSettings({ autostart: i.checked }); applyAutostart(); } },
    {
      label: 'Advanced', submenu: [
        { label: 'Open settings', click: () => shell.openPath(SETTINGS_FILE) },
        { label: 'Open logs folder', click: () => shell.openPath(path.join(BACKEND, 'data', 'logs')) },
        { label: 'Restart the brain', click: async () => { await postBackend('/api/restart'); setTimeout(() => ensureBackend(), 4000); } },
      ],
    },
    { type: 'separator' },
    { label: 'Close robot (brain keeps working)', click: () => app.quit() },
    { label: 'Quit everything', click: async () => { await postBackend('/api/shutdown'); app.quit(); } },
  ];
}
function buildTray() {
  let icon = nativeImage.createFromPath(path.join(__dirname, 'assets', process.platform === 'darwin' ? 'icon.png' : 'tray.png'));
  if (process.platform === 'darwin') icon = icon.resize({ height: 18 }); // menu-bar size
  if (!tray) {
    tray = new Tray(icon);
    tray.setToolTip('Cosmos — your desktop robot');
    tray.on('click', () => { if (hidden) toggleHidden(false); else send({ type: 'listen' }); });
  }
  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate()));
}
function typeQuestion() {
  if (hidden) toggleHidden(false);
  overlay.setIgnoreMouseEvents(false);
  if (process.platform === 'darwin') app.focus({ steal: true }); // macOS: bring the app forward so the box gets the keyboard
  overlay.focus();
  send({ type: 'type' });
}
function applyAutostart() {
  if (LAUNCH) {
    // one-file mode: a tiny script in the Windows Startup folder runs cosmos.py at login
    if (!LAUNCH.autostart_file) return;
    try {
      if (settings.autostart) fs.writeFileSync(LAUNCH.autostart_file, LAUNCH.autostart_content);
      else if (fs.existsSync(LAUNCH.autostart_file)) fs.unlinkSync(LAUNCH.autostart_file);
    } catch (e) { console.error('autostart', e.message); }
    return;
  }
  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: !!settings.autostart, path: process.execPath, args: app.isPackaged ? [] : [path.resolve(__dirname)] });
  }
}

// ------------------------------------------------------------------ IPC
ipcMain.handle('get-config', () => ({ port: PORT, token: readToken(), settings }));
ipcMain.on('set-ignore', (_e, ignore) => { if (overlay && !overlay.isDestroyed()) overlay.setIgnoreMouseEvents(ignore, { forward: true }); });
ipcMain.on('focus', (_e, on) => {
  if (!overlay) return;
  if (on) {
    overlay.setIgnoreMouseEvents(false);
    if (process.platform === 'darwin') app.focus({ steal: true });
    overlay.focus();
  } else { overlay.blur(); }
});
ipcMain.on('show-menu', () => { Menu.buildFromTemplate(menuTemplate()).popup({ window: overlay }); });
ipcMain.on('open-external', (_e, url) => openExternal(url));
ipcMain.on('save-settings', (_e, patch) => {
  const allowed = {};
  for (const k of ['design', 'size', 'roam', 'voice', 'x']) if (patch && k in patch) allowed[k] = patch[k];
  saveSettings(allowed);
});
ipcMain.on('notify', (_e, title, body) => {
  if (Notification.isSupported()) new Notification({ title, body, icon: path.join(__dirname, 'assets', 'icon.png') }).show();
});
ipcMain.on('restart-backend', () => ensureBackend());
ipcMain.on('choose-design', (_e, key) => {
  if (!DESIGNS.find(d => d[0] === key)) return;
  saveSettings({ design: key });
  send({ type: 'design', key });
  buildTray();
});

// ------------------------------------------------------------------ app lifecycle
app.on('second-instance', () => { toggleHidden(false); send({ type: 'perform', name: 'wave' }); });
app.whenReady().then(async () => {
  if (!gotLock) return;
  if (process.platform === 'darwin' && app.dock) app.dock.hide(); // live in the menu bar, not the Dock
  loadSettings();
  applyAutostart();
  await ensureBackend();
  createOverlay();
  buildTray();
  globalShortcut.register('Control+Alt+C', () => { if (hidden) toggleHidden(false); send({ type: 'listen' }); });
  globalShortcut.register('Control+Alt+Space', () => typeQuestion());
  globalShortcut.register('Control+Alt+H', () => toggleHidden());
  // keep the brain alive: if it ever stops, start it again
  setInterval(() => ensureBackend(), 60000);
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => { /* keep running in the tray */ });
