// Connection to the Cosmos brain (Python backend) + voice playback with lip-sync.

export class Link {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.ws = null;
    this.cfg = null;
    this.connected = false;
    this.queue = [];
  }

  async connect() {
    try {
      this.cfg = await window.cosmos.getConfig();
    } catch (e) {
      this.cfg = { port: 8765, token: '' };
    }
    if (!this.cfg.token) { this.retry(); return; }
    const url = `ws://127.0.0.1:${this.cfg.port}/ws?token=${encodeURIComponent(this.cfg.token)}`;
    let ws;
    try { ws = new WebSocket(url); } catch { this.retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.onStatus(true);
      while (this.queue.length) ws.send(this.queue.shift());
    };
    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.connected) this.onStatus(false);
      this.connected = false;
      this.retry();
    };
    ws.onerror = () => { try { ws.close(); } catch { /* ignore */ } };
  }

  retry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), 2500);
  }

  send(obj) {
    const s = JSON.stringify(obj);
    if (this.connected && this.ws && this.ws.readyState === 1) this.ws.send(s);
    else if (this.queue.length < 20) this.queue.push(s);
  }

  url(path) {
    const sep = path.includes('?') ? '&' : '?';
    return `http://127.0.0.1:${this.cfg.port}${path}${sep}token=${encodeURIComponent(this.cfg.token)}`;
  }
}

/** Plays speech audio and reports a 0..1 "mouth" level for lip sync. */
export class Speaker {
  constructor() {
    this.ctx = null;
    this.source = null;
    this.analyser = null;
    this.level = 0;
    this.playing = false;
    this.buf = new Uint8Array(1024);
    this.fakeT = 0;
  }
  ensure() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  async playUrl(url, onEnd) {
    this.stop();
    this.ensure();
    const token = {};
    this.current = token;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('tts ' + res.status);
      const data = await res.arrayBuffer();
      const audio = await this.ctx.decodeAudioData(data);
      if (this.current !== token) return; // interrupted while loading
      const src = this.ctx.createBufferSource();
      src.buffer = audio;
      src.connect(this.analyser);
      src.onended = () => { if (this.source === src) { this.playing = false; this.source = null; onEnd && onEnd(); } };
      this.source = src;
      this.playing = true;
      src.start();
    } catch (e) {
      this.playing = false;
      onEnd && onEnd(e);
    }
  }

  speakFallback(text, onEnd) {
    // Offline fallback using the OS voices.
    this.stop();
    if (!('speechSynthesis' in window)) { onEnd && onEnd(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05; u.pitch = 1.35;
    const voices = speechSynthesis.getVoices();
    const v = voices.find(v => /en-IN/i.test(v.lang)) || voices.find(v => /en/i.test(v.lang));
    if (v) u.voice = v;
    this.playing = true; this.fake = true;
    u.onend = u.onerror = () => { this.playing = false; this.fake = false; onEnd && onEnd(); };
    speechSynthesis.speak(u);
  }

  stop() {
    this.current = null;
    if (this.source) { try { this.source.onended = null; this.source.stop(); } catch { /* ignore */ } this.source = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.playing = false; this.fake = false;
  }

  /** returns smoothed 0..1 level */
  sample(dt) {
    let target = 0;
    if (this.playing && this.fake) {
      this.fakeT += dt;
      target = 0.25 + 0.45 * Math.abs(Math.sin(this.fakeT * 11)) * (0.6 + 0.4 * Math.sin(this.fakeT * 3.7));
    } else if (this.playing && this.analyser) {
      this.analyser.getByteTimeDomainData(this.buf);
      let sum = 0;
      for (let i = 0; i < this.buf.length; i++) { const v = (this.buf[i] - 128) / 128; sum += v * v; }
      target = Math.min(1, Math.sqrt(sum / this.buf.length) * 5.5);
    }
    this.level += (target - this.level) * Math.min(1, dt * 18);
    return this.level;
  }

  chime(kind = 'listen') {
    try {
      this.ensure();
      const notes = kind === 'listen' ? [880, 1320] : kind === 'done' ? [1320, 880] : [660];
      notes.forEach((f, i) => {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t0 = this.ctx.currentTime + i * 0.09;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
        o.connect(g); g.connect(this.ctx.destination);
        o.start(t0); o.stop(t0 + 0.16);
      });
    } catch { /* audio not available */ }
  }
}
