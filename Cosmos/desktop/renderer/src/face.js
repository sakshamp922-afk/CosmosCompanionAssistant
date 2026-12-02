// Cosmos face: an animated 2D face drawn onto a canvas and used as a texture
// on the robot's face screen. Supports expressions, blinking, eye tracking and
// a talking mouth driven by the voice volume.
import * as THREE from 'three';

const TAU = Math.PI * 2;

export const EXPRESSIONS = [
  'normal', 'happy', 'love', 'star', 'sleep', 'think', 'listen',
  'surprised', 'sad', 'wink', 'dizzy', 'focus',
];

export class FaceScreen {
  /**
   * @param {object} o
   * @param {'screen'|'decal'} o.style  screen = glowing eyes on a dark panel, decal = printed eyes on a transparent face
   * @param {'pill'|'pixel'|'anime'|'moon'} o.eyeShape
   */
  constructor(o) {
    this.o = Object.assign({
      width: 512, height: 320, style: 'screen', eyeShape: 'pill',
      bg: '#11162a', eye: '#7ff5d9', cheek: 'rgba(255,120,150,0.45)',
      spacing: 0.25, eyeW: 0.11, eyeH: 0.34, eyeY: 0.44, mouthY: 0.74,
      scanlines: false, border: null, radius: 0.18,
    }, o);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.o.width;
    this.canvas.height = this.o.height;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.expression = 'normal';
    this.blink = 0;          // 0 open .. 1 closed
    this.look = { x: 0, y: 0 }; // -1..1
    this.mouth = 0;          // 0..1 how open (talking)
    this.talking = false;
    this.time = 0;
    this.draw(0);
  }

  draw(t) {
    this.time = t;
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height, o = this.o;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (o.style === 'screen') {
      const g = ctx.createRadialGradient(W * 0.5, H * 0.4, H * 0.1, W * 0.5, H * 0.5, W * 0.6);
      g.addColorStop(0, shade(o.bg, 0.18));
      g.addColorStop(1, o.bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (o.scanlines) {
        ctx.globalAlpha = 0.10;
        ctx.fillStyle = '#000';
        for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
        ctx.globalAlpha = 1;
      }
      // soft screen reflection
      const r = ctx.createLinearGradient(0, 0, W, H);
      r.addColorStop(0, 'rgba(255,255,255,0.06)');
      r.addColorStop(0.35, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, W, H);
    }

    const ex = this.expression;
    const lx = this.look.x * W * 0.045, ly = this.look.y * H * 0.06;
    const cx = W / 2 + lx, cy = H * o.eyeY + ly;
    const dx = W * o.spacing;
    const ew = W * o.eyeW, eh = H * o.eyeH;
    const color = ex === 'love' ? '#ff6b9a' : o.eye;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (o.style === 'screen') { ctx.shadowColor = color; ctx.shadowBlur = 22; }

    const left = { x: cx - dx, y: cy }, right = { x: cx + dx, y: cy };
    switch (ex) {
      case 'happy':
        this.arcEye(left, ew, eh, color); this.arcEye(right, ew, eh, color); break;
      case 'love':
        this.heart(left.x, left.y, ew * 1.5, color, t); this.heart(right.x, right.y, ew * 1.5, color, t); break;
      case 'star':
        this.star(left.x, left.y, ew * 1.35, color, t); this.star(right.x, right.y, ew * 1.35, color, -t); break;
      case 'sleep':
        this.closedEye(left, ew, color); this.closedEye(right, ew, color); break;
      case 'wink':
        this.eye(left, ew, eh, color, 0); this.arcEye(right, ew, eh, color); break;
      case 'dizzy':
        this.spiral(left.x, left.y, ew * 1.2, color, t); this.spiral(right.x, right.y, ew * 1.2, color, t); break;
      case 'surprised':
        this.eye(left, ew * 1.25, eh * 1.1, color, 0, true); this.eye(right, ew * 1.25, eh * 1.1, color, 0, true); break;
      case 'think':
        this.eye({ x: left.x + ew * 0.3, y: left.y - eh * 0.12 }, ew, eh * 0.55, color, 0);
        this.eye({ x: right.x + ew * 0.3, y: right.y - eh * 0.18 }, ew, eh * 0.95, color, 0); break;
      case 'focus':
        this.eye(left, ew, eh * 0.45, color, 0); this.eye(right, ew, eh * 0.45, color, 0); break;
      case 'sad':
        this.eye(left, ew, eh * 0.8, color, this.blink); this.eye(right, ew, eh * 0.8, color, this.blink);
        ctx.strokeStyle = color; ctx.lineWidth = W * 0.018;
        line(ctx, left.x - ew, left.y - eh * 0.75, left.x + ew * 0.8, left.y - eh * 0.95);
        line(ctx, right.x + ew, right.y - eh * 0.75, right.x - ew * 0.8, right.y - eh * 0.95);
        break;
      case 'listen':
        this.eye(left, ew * 1.1, eh * 1.05, color, this.blink); this.eye(right, ew * 1.1, eh * 1.05, color, this.blink); break;
      default:
        this.eye(left, ew, eh, color, this.blink); this.eye(right, ew, eh, color, this.blink);
    }

    ctx.shadowBlur = 0;
    // cheeks
    if (o.cheek && ex !== 'sleep' && ex !== 'focus') {
      ctx.fillStyle = ex === 'love' || ex === 'happy' ? o.cheek.replace(/[\d.]+\)$/, '0.75)') : o.cheek;
      ellipse(ctx, cx - dx * 1.45, cy + eh * 0.55, ew * 0.9, eh * 0.18);
      ellipse(ctx, cx + dx * 1.45, cy + eh * 0.55, ew * 0.9, eh * 0.18);
    }
    this.drawMouth(W / 2 + lx * 0.6, H * o.mouthY + ly * 0.6, W, H, color, t);
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  // ---------- eye primitives ----------
  eye(p, w, h, color, blink, round = false) {
    const { ctx, o } = this;
    const hh = Math.max(h * (1 - blink), h * 0.06);
    if (o.eyeShape === 'pixel') {
      // chunky pixel eyes for the retro CRT
      const px = w * 0.5;
      ctx.fillStyle = color;
      const rows = Math.max(1, Math.round((hh / px)));
      const cols = 2;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        ctx.fillRect(p.x - px + c * px + 1, p.y - (rows * px) / 2 + r * px + 1, px - 2, px - 2);
      }
      return;
    }
    if (o.eyeShape === 'anime') {
      ctx.fillStyle = '#1b1530';
      ellipse(ctx, p.x, p.y, w * 1.05, hh * 0.62);
      if (blink < 0.6) {
        // iris shine + two highlights
        const g = ctx.createLinearGradient(p.x, p.y - hh * 0.6, p.x, p.y + hh * 0.6);
        g.addColorStop(0, 'rgba(110,90,200,0)'); g.addColorStop(1, 'rgba(150,120,255,0.55)');
        ctx.fillStyle = g; ellipse(ctx, p.x, p.y, w * 0.95, hh * 0.56);
        ctx.fillStyle = '#ffffff';
        ellipse(ctx, p.x - w * 0.38, p.y - hh * 0.28, w * 0.32, w * 0.32);
        ellipse(ctx, p.x + w * 0.35, p.y + hh * 0.22, w * 0.15, w * 0.15);
      }
      return;
    }
    if (o.eyeShape === 'moon') {
      ctx.fillStyle = color;
      ellipse(ctx, p.x, p.y, w * 1.15, hh * 0.5);
      if (blink < 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ellipse(ctx, p.x - w * 0.42, p.y - hh * 0.2, w * 0.25, w * 0.2);
      }
      return;
    }
    // pill
    ctx.fillStyle = color;
    if (round) ellipse(ctx, p.x, p.y, w, hh / 2);
    else roundRect(ctx, p.x - w / 2, p.y - hh / 2, w, hh, Math.min(w, hh) / 2);
    if (blink < 0.5) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ellipse(ctx, p.x - w * 0.12, p.y - hh * 0.22, w * 0.16, w * 0.16);
    }
  }
  arcEye(p, w, h, color) {
    const { ctx } = this;
    ctx.strokeStyle = this.o.eyeShape === 'anime' ? '#1b1530' : color;
    ctx.lineWidth = w * 0.42;
    ctx.beginPath();
    ctx.arc(p.x, p.y + h * 0.12, w * 0.85, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }
  closedEye(p, w, color) {
    const { ctx } = this;
    ctx.strokeStyle = this.o.eyeShape === 'anime' ? '#1b1530' : color;
    ctx.lineWidth = w * 0.3;
    ctx.beginPath();
    ctx.arc(p.x, p.y - w * 0.3, w * 0.8, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }
  heart(x, y, s, color, t) {
    const { ctx } = this;
    const k = s * (1 + 0.08 * Math.sin(t * 8));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + k * 0.75);
    ctx.bezierCurveTo(x - k * 1.3, y - k * 0.1, x - k * 0.6, y - k * 1.0, x, y - k * 0.35);
    ctx.bezierCurveTo(x + k * 0.6, y - k * 1.0, x + k * 1.3, y - k * 0.1, x, y + k * 0.75);
    ctx.fill();
  }
  star(x, y, r, color, t) {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    const rot = t * 1.5;
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r : r * 0.45;
      const a = rot + (i / 10) * TAU - Math.PI / 2;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  spiral(x, y, r, color, t) {
    const { ctx } = this;
    ctx.strokeStyle = this.o.eyeShape === 'anime' ? '#1b1530' : color;
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    for (let a = 0; a < TAU * 2.2; a += 0.15) {
      const rr = (a / (TAU * 2.2)) * r;
      ctx.lineTo(x + Math.cos(a + t * 6) * rr, y + Math.sin(a + t * 6) * rr);
    }
    ctx.stroke();
  }

  drawMouth(x, y, W, H, color, t) {
    const { ctx, o } = this;
    const ex = this.expression;
    const dark = o.eyeShape === 'anime';
    const mc = dark ? '#3b2140' : color;
    ctx.strokeStyle = mc;
    ctx.fillStyle = mc;
    ctx.lineWidth = W * 0.016;
    if (o.style === 'screen') { ctx.shadowColor = color; ctx.shadowBlur = 14; }
    const w = W * 0.06;
    if (ex === 'listen' && !this.talking) {
      // little sound-wave bars
      for (let i = -2; i <= 2; i++) {
        const hgt = H * (0.03 + 0.05 * Math.abs(Math.sin(t * 7 + i * 1.3)));
        roundRect(ctx, x + i * W * 0.03 - W * 0.008, y - hgt / 2, W * 0.016, hgt, W * 0.008);
      }
      ctx.shadowBlur = 0;
      return;
    }
    if (this.talking || this.mouth > 0.04) {
      const open = Math.max(0.12, this.mouth);
      ctx.beginPath();
      ctx.ellipse(x, y, w * (0.9 + open * 0.3), H * 0.012 + open * H * 0.075, 0, 0, TAU);
      ctx.fill();
      if (dark && open > 0.3) {
        ctx.fillStyle = '#ff8fa3';
        ellipse(ctx, x, y + open * H * 0.03, w * 0.55, open * H * 0.03);
      }
      ctx.shadowBlur = 0;
      return;
    }
    ctx.beginPath();
    switch (ex) {
      case 'happy': case 'love': case 'star':
        ctx.moveTo(x - w * 1.1, y - H * 0.012);
        ctx.quadraticCurveTo(x, y + H * 0.11, x + w * 1.1, y - H * 0.012);
        ctx.closePath(); ctx.fill();
        if (dark) { ctx.fillStyle = '#ff8fa3'; ellipse(ctx, x, y + H * 0.04, w * 0.5, H * 0.018); }
        break;
      case 'surprised': case 'dizzy':
        ctx.ellipse(x, y + H * 0.01, w * 0.45, H * 0.045, 0, 0, TAU); ctx.stroke(); break;
      case 'sad':
        ctx.arc(x, y + H * 0.06, w * 0.9, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke(); break;
      case 'sleep':
        ctx.ellipse(x, y, w * 0.25, H * 0.02 * (1 + 0.4 * Math.sin(t * 2)), 0, 0, TAU); ctx.stroke(); break;
      case 'think': case 'focus':
        ctx.moveTo(x - w * 0.7, y); ctx.lineTo(x + w * 0.5, y - H * 0.012); ctx.stroke(); break;
      default:
        ctx.arc(x, y - H * 0.035, w * 0.9, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
}

// ---------- helpers ----------
function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
  ctx.fill();
}
function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}
function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color('#ffffff'), amt);
  return '#' + c.getHexString();
}
