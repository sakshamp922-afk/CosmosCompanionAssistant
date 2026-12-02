// Desktop-pet behaviour: walking, running, dancing, sitting, sleeping,
// being dragged and thrown (with gravity), and reacting to the brain's state.
import { Stage } from './stage.js';

export const SIZES = { small: 0.78, medium: 1, large: 1.3 };
const BASE_W = 240, BASE_H = 300;
const GRAVITY = 2600;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export class Pet {
  constructor(canvas, ui, settings = {}) {
    this.canvas = canvas;
    this.ui = ui;
    this.roam = settings.roam !== false;
    this.sleepAfter = (settings.sleepAfterMin ?? 8) * 60000;
    this.stage = null;
    this.setSize(settings.size || 'medium', settings.design || 'pip');
    this.x = settings.x != null ? clamp(settings.x, 0, innerWidth - this.W) : innerWidth - this.W - 140;
    this.y = -this.H;               // entrance: drop in from the top of the screen
    this.vx = 0; this.vy = 0;
    this.mode = 'fall';             // auto | drag | fall | land
    this.busy = null;               // listening | thinking | working | speaking
    this.task = null;
    this.perform = null;
    this.sleeping = false;
    this.lastInteraction = performance.now();
    this.mouse = { x: -9999, y: -9999 };
    this.pet = { acc: 0, t: 0 };
    this.shake = { n: 0, lastSign: 0, t: 0 };
    this.landT = 0;
    this.hold = null;
    this.entering = true;
  }

  get robot() { return this.stage.robot; }

  setSize(size, design) {
    this.size = SIZES[size] ? size : 'medium';
    this.scale = SIZES[this.size];
    this.W = Math.round(BASE_W * this.scale);
    this.H = Math.round(BASE_H * this.scale);
    if (!this.stage) this.stage = new Stage(this.canvas, { width: this.W, height: this.H, design, overlay: true });
    else this.stage.setSize(this.W, this.H);
    this.computeGeometry();
    if (this.mode === 'auto') this.y = this.floorY();
  }

  setDesign(key) {
    const facing = this.robot ? this.robot.facing : 0;
    this.stage.setDesign(key);
    this.robot.facing = facing;
    this.computeGeometry();
    this.robot.setAction('hop', { restart: true });
    this.robot.setExpression('star', 1800);
    this.perform = { action: 'hop', until: performance.now() + 1400 };
    this.ui.burst('spark', this.rect().x, this.rect().top + 20, 6);
  }

  computeGeometry() {
    const s = this.stage;
    const feet = s.project(0, 0, 0);
    const head = s.project(0, 2.4, 0);
    const side = s.project(0.72, 1.2, 0);
    this.footY = feet.y;
    this.headTopY = head.y;
    this.cx = feet.x;
    this.halfW = Math.abs(side.x - this.cx);
  }

  floorY() { return innerHeight - this.footY; }

  rect() {
    return {
      x: this.x + this.cx,
      left: this.x + this.cx - this.halfW, right: this.x + this.cx + this.halfW,
      top: this.y + this.headTopY, bottom: this.y + this.footY,
    };
  }

  hit(px, py) {
    const r = this.rect();
    return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
  }

  touch() {
    this.lastInteraction = performance.now();
    if (this.sleeping) this.wake();
  }

  wake() {
    if (!this.sleeping) return;
    this.sleeping = false;
    this.ui.setSleeping(false);
    this.robot.setExpression('surprised', 700);
    this.play('wave', 1.8);
  }

  setBusy(state) {
    this.busy = state || null;
    if (state) {
      this.touch();
      this.task = null;
      if (state !== 'speaking') this.perform = null; // it can keep dancing while it talks
    }
  }

  /** Play a short performance (dance, wave, hop, celebrate, run...). */
  play(action, seconds = 3, opts = {}) {
    this.touch();
    if (action === 'run') {
      const target = this.x < innerWidth / 2 ? innerWidth - this.W - rand(20, 120) : rand(20, 120);
      this.task = { type: 'move', run: true, target };
      this.perform = null;
      return;
    }
    this.perform = { action, until: performance.now() + seconds * 1000 };
    this.robot.setAction(action, Object.assign({ restart: true }, opts));
  }

  emotion(name) {
    const r = this.robot;
    switch (name) {
      case 'dance': this.play('dance', 8); this.ui.burst('note', undefined, undefined, 4); break;
      case 'happy': this.play('hop', 1.4); r.setExpression('happy', 2500); break;
      case 'celebrate': this.play('celebrate', 2.8); this.ui.burst('star', undefined, undefined, 6); break;
      case 'wave': this.play('wave', 2.2); break;
      case 'love': r.setExpression('love', 3000); this.ui.burst('heart'); break;
      case 'sad': r.setExpression('sad', 3500); break;
      case 'surprised': r.setExpression('surprised', 2000); break;
      case 'think': r.setExpression('think', 2500); break;
      case 'wink': r.setExpression('wink', 1500); break;
      case 'sleep': this.goSleep(); break;
      case 'run': this.play('run'); break;
      case 'sit': this.task = { type: 'sit', until: performance.now() + 15000 }; break;
      default: break;
    }
  }

  goSleep() {
    this.sleeping = true;
    this.task = null; this.perform = null;
    this.ui.setSleeping(true);
  }

  // ---------------------------------------------------------- dragging
  startDrag(mx, my) {
    this.touch();
    this.mode = 'drag';
    this.drag = { offX: mx - this.x, offY: my - this.y, lx: mx, ly: my, t: performance.now() };
    this.vx = this.vy = 0;
    this.shake = { n: 0, lastSign: 0, t: 0 };
    this.task = null; this.perform = null;
    this.robot.dizzy = false;
  }
  dragTo(mx, my) {
    if (this.mode !== 'drag') return;
    const now = performance.now();
    const dt = Math.max(1, now - this.drag.t) / 1000;
    const nvx = (mx - this.drag.lx) / dt, nvy = (my - this.drag.ly) / dt;
    this.vx = this.vx * 0.6 + nvx * 0.4;
    this.vy = this.vy * 0.6 + nvy * 0.4;
    const sign = Math.sign(nvx);
    if (Math.abs(nvx) > 900 && sign !== 0 && sign !== this.shake.lastSign) {
      this.shake.n++; this.shake.lastSign = sign;
      if (this.shake.n >= 6) this.robot.dizzy = true;
    }
    this.drag.lx = mx; this.drag.ly = my; this.drag.t = now;
    this.x = mx - this.drag.offX;
    this.y = my - this.drag.offY;
  }
  endDrag() {
    if (this.mode !== 'drag') return;
    this.mode = 'fall';
    this.vx = clamp(this.vx, -2200, 2200);
    this.vy = clamp(this.vy, -2200, 2200);
  }

  // ---------------------------------------------------------- per-frame
  update(dt) {
    const r = this.robot;
    const now = performance.now();
    const floor = this.floorY();
    const minX = -(this.cx - this.halfW), maxX = innerWidth - (this.cx + this.halfW);

    // look at the mouse when it's near
    const rc = this.rect();
    const hx = rc.x, hy = rc.top + (rc.bottom - rc.top) * 0.25;
    const dx = this.mouse.x - hx, dy = this.mouse.y - hy;
    const near = Math.hypot(dx, dy) < 650;
    const lookT = near ? { x: clamp(dx / 320, -1, 1), y: clamp(dy / 280, -1, 1) } : { x: Math.sin(now / 2900) * 0.25, y: 0 };
    r.look.x += (lookT.x - r.look.x) * Math.min(1, dt * 6);
    r.look.y += (lookT.y - r.look.y) * Math.min(1, dt * 6);

    if (this.mode === 'drag') {
      r.setAction('drag');
      r.velocity.x = this.vx; r.velocity.y = this.vy;
      r.facing = 0;
      this.stage.shadowFade = 0;
      return;
    }
    if (this.mode === 'fall') {
      this.vy += GRAVITY * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.x < minX) { this.x = minX; this.vx = -this.vx * 0.5; }
      if (this.x > maxX) { this.x = maxX; this.vx = -this.vx * 0.5; }
      if (this.y < -this.H * 0.5 && this.vy < 0) { this.vy *= 0.5; }
      r.setAction('fall');
      r.velocity.x = this.vx; r.velocity.y = this.vy;
      const dist = Math.max(0, floor - this.y);
      this.stage.shadowFade = clamp(1 - dist / 400, 0, 1);
      if (this.y >= floor) {
        const impact = this.vy;
        this.y = floor; this.vy = 0; this.vx = 0;
        this.mode = 'land';
        this.landT = now;
        r.setAction('land', { restart: true });
        if (this.entering) {
          // first landing after start-up: a happy hello instead of dizzy eyes
          this.entering = false;
          r.dizzy = false;
          this.perform = { action: 'wave', until: now + 2200 };
          r.setExpression('happy', 2200);
        } else if (impact > 1700 || r.dizzy) { r.dizzy = true; r.setExpression('dizzy', 2600); this.ui.burst('star', rc.x, rc.top + 20, 4); }
      }
      return;
    }
    this.stage.shadowFade = 1;
    if (this.mode === 'land') {
      if (now - this.landT < (r.dizzy ? 2400 : 500)) { if (r.dizzy) r.setAction('idle'); return; }
      r.dizzy = false;
      this.mode = 'auto';
    }

    // standing on the floor
    if (Math.abs(this.y - floor) > 1) {
      if (this.y < floor) { this.mode = 'fall'; this.vx = 0; this.vy = 0; return; }
      this.y = floor;
    }
    this.x = clamp(this.x, minX, maxX);

    // petting: wiggle the mouse over the robot's head
    if (this.hit(this.mouse.x, this.mouse.y) && this.mouse.y < rc.top + (rc.bottom - rc.top) * 0.5) {
      if (now - this.pet.t > 1800) this.pet.acc = 0;
      if (this.pet.acc > 700) {
        this.pet.acc = 0;
        r.setExpression('love', 2600);
        this.ui.burst('heart', rc.x, rc.top + 10, 4);
        this.touch();
      }
    }

    // brain states take priority
    const performingWhileTalking = this.busy === 'speaking' && this.perform && now < this.perform.until;
    if (this.busy && !performingWhileTalking) {
      this.sleeping = false; this.ui.setSleeping(false);
      r.facing = clamp(r.look.x * 0.3, -0.3, 0.3);
      const map = { listening: 'listen', thinking: 'think', working: 'work', speaking: 'talk' };
      r.setAction(map[this.busy] || 'idle');
      return;
    }
    if (this.hold && this.hold()) {
      // a bubble or the ask box is open: stand still and look at the user so it's easy to read and click
      this.task = null;
      this.sleeping = false; this.ui.setSleeping(false);
      if (!this.perform || now >= this.perform.until) { this.perform = null; r.setAction(r.talking ? 'talk' : 'idle'); r.facing = clamp(r.look.x * 0.3, -0.3, 0.3); return; }
    }
    if (this.perform) {
      if (now < this.perform.until) { r.setAction(this.perform.action); r.facing = 0; return; }
      this.perform = null;
      this.task = { type: 'idle', until: now + rand(1500, 3000) };
    }
    if (this.sleeping) { r.setAction('sleep'); r.facing = 0; return; }
    if (now - this.lastInteraction > this.sleepAfter) { this.goSleep(); return; }

    if (!this.task || (this.task.until && now > this.task.until)) this.task = this.pickTask(now);
    const t = this.task;
    switch (t.type) {
      case 'move': {
        const dir = Math.sign(t.target - this.x);
        const speed = (t.run ? 270 : 78) * this.scale;
        r.setAction(t.run ? 'run' : 'walk', { speed: 1 });
        r.facing = dir * 1.05;
        this.x += dir * speed * dt;
        if (Math.abs(t.target - this.x) < speed * dt + 1 || this.x <= minX || this.x >= maxX) {
          this.x = clamp(t.target, minX, maxX);
          this.task = { type: 'idle', until: now + rand(1500, 4000) };
        }
        break;
      }
      case 'idle': r.setAction('idle'); r.facing = r.look.x * 0.35; break;
      case 'sit': r.setAction('sit'); r.facing = r.look.x * 0.3; break;
      case 'dance': r.setAction('dance'); r.facing = 0; break;
      case 'wave': r.setAction('wave'); r.facing = r.look.x * 0.4; break;
      case 'hop': r.setAction('hop'); r.facing = 0; break;
      default: r.setAction('idle');
    }
  }

  pickTask(now) {
    const minX = -(this.cx - this.halfW), maxX = innerWidth - (this.cx + this.halfW);
    const options = this.roam
      ? [['walk', 42], ['idle', 22], ['sit', 10], ['run', 6], ['dance', 7], ['hop', 5], ['wave', 4]]
      : [['idle', 55], ['sit', 20], ['dance', 10], ['hop', 8], ['wave', 7]];
    let total = options.reduce((s, o) => s + o[1], 0), pick = Math.random() * total, kind = 'idle';
    for (const [k, w] of options) { pick -= w; if (pick <= 0) { kind = k; break; } }
    if (kind === 'walk' || kind === 'run') {
      let target;
      for (let i = 0; i < 6; i++) {
        target = rand(minX, maxX);
        if (Math.abs(target - this.x) > (kind === 'run' ? 400 : 140)) break;
      }
      return { type: 'move', run: kind === 'run', target };
    }
    if (kind === 'dance') { this.robot.setAction('dance', { restart: true }); return { type: 'dance', until: now + rand(5000, 8000) }; }
    if (kind === 'sit') return { type: 'sit', until: now + rand(7000, 14000) };
    if (kind === 'hop') { this.robot.setAction('hop', { restart: true }); return { type: 'hop', until: now + 1400 }; }
    if (kind === 'wave') { this.robot.setAction('wave', { restart: true }); return { type: 'wave', until: now + 2000 }; }
    return { type: 'idle', until: now + rand(2500, 6000) };
  }
}
