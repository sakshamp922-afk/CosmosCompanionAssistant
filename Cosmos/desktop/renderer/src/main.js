// Cosmos desktop overlay: wires the robot, the bubble UI and the brain together.
import { Pet } from './pet.js';
import { UI } from './ui.js';
import { Link, Speaker } from './link.js';
import { DESIGN_LIST } from './robots.js';

const api = window.cosmos || {
  // fallback stub so the page also runs in a normal browser for testing
  getConfig: async () => ({ port: 8765, token: '', settings: {} }),
  setIgnore: () => {}, focus: () => {}, showMenu: () => {}, openExternal: (u) => window.open(u),
  saveSettings: () => {}, notify: () => {}, onCommand: () => {}, restartBackend: () => {},
};

async function start() {
  const cfg = await api.getConfig().catch(() => ({ settings: {} }));
  let settings = Object.assign({ design: 'pip', size: 'medium', roam: true, voice: true }, cfg.settings || {});
  applyAccent(settings.design);

  let interactive = false;
  const setInteractive = (on) => {
    if (on === interactive) return;
    interactive = on;
    api.setIgnore(!on);
  };

  const ui = new UI({
    onLink: (url) => api.openExternal(url),
    onAsk: (text) => ask(text),
    onInteractiveChange: (what) => {
      if (what === 'focus') { setInteractive(true); api.focus(true); }
      if (what === 'blur-if-idle' && !ui.askOpen && !(ui.bubbleOpen && ui.sticky)) api.focus(false);
    },
  });
  const canvas = document.getElementById('robot');
  const pet = new Pet(canvas, ui, settings);
  pet.hold = () => ui.bubbleOpen || ui.askOpen;
  const speaker = new Speaker();
  let brainOnline = false;
  let speakingId = null;
  let pendingConfirm = null;
  let pendingAsk = null;
  let mailItems = [];

  // ------------------------------------------------------------------ brain link
  const link = new Link({
    onStatus: (online) => {
      brainOnline = online;
      if (online) {
        ui.flashChip('Brain connected', 1800, 'ok');
        link.send({ type: 'set_design', key: settings.design });
        link.send({ type: 'voice_replies', enabled: settings.voice !== false });
        link.send({ type: 'mic', enabled: settings.mic !== false });
      } else {
        pet.setBusy(null);
        ui.flashChip('Brain offline – reconnecting…', 4000, 'warn');
      }
    },
    onMessage: (m) => handle(m),
  });
  link.connect();

  function ask(text) {
    pet.touch();
    if (!brainOnline) {
      ui.showBubble("My brain isn't running yet. I'm trying to start it — give me a few seconds and ask again.", { kind: 'notice' });
      api.restartBackend();
      return;
    }
    ui.flashChip('“' + text.slice(0, 60) + (text.length > 60 ? '…' : '') + '”', 2500, 'heard');
    link.send({ type: 'ask', text });
  }

  function handle(m) {
    switch (m.type) {
      case 'hello':
        if (m.mail) { mailItems = m.mail.items || []; ui.setBadge(m.mail.count || 0); }
        if (m.greeting) say({ text: m.greeting, emotion: 'wave', speak: false });
        break;
      case 'state': {
        const s = m.state;
        if (s === 'listening') {
          speaker.stop();
          pet.setBusy('listening'); speaker.chime('listen');
          ui.setChip(m.detail || 'Listening…', 'listening');
        } else if (s === 'thinking') {
          pet.setBusy('thinking'); ui.setChip(m.detail || 'Thinking…', 'thinking');
        } else if (s === 'working') {
          pet.setBusy('working'); ui.setChip(m.detail || 'Working on it…', 'working');
        } else if (s === 'idle') {
          if (!speaker.playing) pet.setBusy(null);
          ui.setChip('');
        }
        break;
      }
      case 'heard':
        ui.flashChip('“' + m.text + '”', 3000, 'heard');
        break;
      case 'say':
        say(m);
        break;
      case 'stop_speaking':
        speaker.stop(); finishSpeaking();
        break;
      case 'confirm':
        pendingConfirm = m.id;
        pet.setBusy(null);
        pet.robot.setExpression('think', 4000);
        ui.showBubble(`**${m.title}**\n${m.details || ''}`, {
          kind: 'confirm', sticky: true, header: 'Please confirm',
          actions: [
            { label: m.yes || 'Yes, do it', primary: true, onClick: () => answerConfirm(true) },
            { label: m.no || 'No', onClick: () => answerConfirm(false) },
          ],
        });
        break;
      case 'ask':
        pendingAsk = m.id;
        ui.showBubble(m.question, {
          kind: 'question', sticky: true, header: 'Cosmos needs your answer',
          input: { placeholder: 'Type or just say it…', onSubmit: (v) => answerAsk(v) },
          actions: [{ label: 'Cancel', onClick: () => answerAsk(null) }],
        });
        break;
      case 'resolved': // answered by voice or timed out
        if (m.id === pendingConfirm) { pendingConfirm = null; ui.hideBubble(true); }
        if (m.id === pendingAsk) { pendingAsk = null; ui.hideBubble(true); }
        break;
      case 'emotion':
        pet.emotion(m.name);
        break;
      case 'mail':
        mailItems = m.items || [];
        ui.setBadge(m.count || 0);
        if (m.count) pet.robot.setExpression('surprised', 1200);
        break;
      case 'notify':
        api.notify(m.title || 'Cosmos', m.text || '');
        break;
      case 'design':
        changeDesign(m.key, true);
        break;
      case 'settings':
        if (m.roam != null) { settings.roam = m.roam; pet.roam = m.roam; api.saveSettings({ roam: m.roam }); }
        if (m.size) { setSize(m.size); }
        break;
      default: break;
    }
  }

  function say(m) {
    pet.touch();
    if (m.bubble !== false) ui.showBubble(m.text || '', { kind: m.kind || 'answer', header: m.header });
    const wantVoice = m.speak !== false && settings.voice !== false;
    if (wantVoice) pet.setBusy('speaking');
    if (m.emotion) pet.emotion(m.emotion);
    if (!wantVoice) { if (m.id) link.send({ type: 'spoken', id: m.id }); return; }
    speakingId = m.id || null;
    pet.robot.talking = true;
    const done = () => finishSpeaking();
    if (m.audio) speaker.playUrl(link.url(m.audio), (err) => { if (err) speaker.speakFallback(m.speech || m.text, done); else done(); });
    else speaker.speakFallback(m.speech || m.text, done);
  }

  function finishSpeaking() {
    pet.robot.talking = false;
    if (pet.busy === 'speaking') pet.setBusy(null);
    if (speakingId) link.send({ type: 'spoken', id: speakingId });
    speakingId = null;
    ui.setChip('');
  }

  function answerConfirm(ok) {
    if (!pendingConfirm) return;
    link.send({ type: 'confirm_reply', id: pendingConfirm, ok });
    pendingConfirm = null;
    ui.hideBubble(true);
    if (ok) pet.emotion('happy');
  }
  function answerAsk(text) {
    if (!pendingAsk) return;
    link.send({ type: 'ask_reply', id: pendingAsk, text });
    pendingAsk = null;
    ui.hideBubble(true);
  }

  function changeDesign(key, fromBrain = false) {
    if (!DESIGN_LIST.find(d => d.key === key)) return;
    settings.design = key;
    applyAccent(key);
    pet.setDesign(key);
    api.saveSettings({ design: key });
    if (!fromBrain) link.send({ type: 'set_design', key });
  }
  function setSize(size) {
    settings.size = size;
    pet.setSize(size, settings.design);
    api.saveSettings({ size });
  }

  function showMail() {
    if (!mailItems.length) {
      link.send({ type: 'quick', name: 'mail' });
      return;
    }
    const lines = mailItems.slice(0, 8).map(i => `- **${i.label || i.category}** · ${i.from}: ${i.subject}${i.summary ? ' — ' + i.summary : ''}`);
    ui.showBubble(lines.join('\n'), { kind: 'mail', header: `📬 ${mailItems.length} email${mailItems.length > 1 ? 's' : ''} need you`, timeout: 30000 });
  }

  // ------------------------------------------------------------------ commands from main process
  api.onCommand((c) => {
    switch (c.type) {
      case 'listen': pet.touch(); if (brainOnline) link.send({ type: 'listen' }); else ask('hi'); break;
      case 'type': pet.touch(); ui.showAsk(); setInteractive(true); break;
      case 'design': changeDesign(c.key); break;
      case 'size': setSize(c.size); break;
      case 'roam': settings.roam = c.on; pet.roam = c.on; pet.task = null; break;
      case 'voice': settings.voice = c.on; link.send({ type: 'voice_replies', enabled: c.on }); if (!c.on) speaker.stop(); break;
      case 'mic': link.send({ type: 'mic', enabled: c.on }); break;
      case 'perform': pet.emotion(c.name); break;
      case 'quick': link.send({ type: 'quick', name: c.name }); break;
      case 'mailbox': showMail(); break;
      case 'stop': speaker.stop(); finishSpeaking(); link.send({ type: 'cancel' }); break;
      default: break;
    }
  });

  // ------------------------------------------------------------------ mouse
  let press = null;
  window.addEventListener('mousemove', (e) => {
    const mx = e.clientX, my = e.clientY;
    if (pet.hit(mx, my) && pet.hit(pet.mouse.x, pet.mouse.y)) {
      const r = pet.rect();
      if (my < r.top + (r.bottom - r.top) * 0.5) {
        pet.pet.acc += Math.abs(mx - pet.mouse.x) + Math.abs(my - pet.mouse.y);
        pet.pet.t = performance.now();
      }
    }
    pet.mouse.x = mx; pet.mouse.y = my;
    if (press) {
      if (pet.mode !== 'drag' && Math.hypot(mx - press.x, my - press.y) > 6) pet.startDrag(press.x, press.y);
      if (pet.mode === 'drag') pet.dragTo(mx, my);
      return;
    }
    updateInteractive(mx, my);
  });
  function updateInteractive(mx, my) {
    let on = pet.hit(mx, my);
    canvas.style.cursor = on ? 'grab' : 'default';
    if (!on) for (const r of ui.interactiveRects()) if (mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom) { on = true; break; }
    setInteractive(on);
  }
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (pet.hit(e.clientX, e.clientY)) { press = { x: e.clientX, y: e.clientY, t: performance.now() }; e.preventDefault(); }
  });
  window.addEventListener('mouseup', (e) => {
    if (!press) return;
    const wasDrag = pet.mode === 'drag';
    press = null;
    if (wasDrag) { pet.endDrag(); }
    else onRobotClick();
    updateInteractive(e.clientX, e.clientY);
  });
  let clickTimer = null;
  function onRobotClick() {
    pet.touch();
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => {
      clickTimer = null;
      if (speaker.playing) { speaker.stop(); finishSpeaking(); link.send({ type: 'cancel_speech' }); return; }
      if (!brainOnline) { ask('hi'); return; }
      link.send({ type: 'listen' });
    }, 260);
  }
  window.addEventListener('dblclick', (e) => {
    if (!pet.hit(e.clientX, e.clientY)) return;
    clearTimeout(clickTimer); clickTimer = null;
    pet.emotion('dance');
  });
  window.addEventListener('contextmenu', (e) => {
    if (pet.hit(e.clientX, e.clientY)) { e.preventDefault(); api.showMenu(); }
  });
  document.getElementById('badge').addEventListener('click', () => showMail());
  window.addEventListener('blur', () => { if (ui.askOpen) ui.hideAsk(); });
  window.addEventListener('resize', () => { pet.stage.resizeOverlay(); pet.computeGeometry(); });

  // ------------------------------------------------------------------ render loop
  let last = performance.now();
  let lastX = -1, lastY = -1;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pet.update(dt);
    pet.robot.mouth = speaker.sample(dt);
    pet.stage.setBox(Math.round(pet.x), Math.round(pet.y));
    pet.stage.render(dt);
    if (Math.abs(pet.x - lastX) > 0.2 || Math.abs(pet.y - lastY) > 0.2) {
      lastX = pet.x; lastY = pet.y;
      ui.setAnchor(pet.rect());
    } else if (ui.bubbleOpen || ui.askOpen) {
      ui.place();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // remember where Cosmos was standing
  setInterval(() => api.saveSettings({ x: Math.round(pet.x) }), 30000);

  window.__cosmos = { pet, ui, link, speaker, handle, say, changeDesign }; // for debugging
}

function applyAccent(key) {
  const d = DESIGN_LIST.find(x => x.key === key) || DESIGN_LIST[0];
  document.documentElement.style.setProperty('--accent', d.accent);
}

export function startRobot() { start(); }
