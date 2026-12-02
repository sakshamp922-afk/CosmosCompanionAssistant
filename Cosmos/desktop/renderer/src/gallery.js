// Robot picker window (and snapshot renderer used to make preview images).
import { Stage } from './stage.js';
import { DESIGN_LIST } from './robots.js';

export function startGallery() {
const params = new URLSearchParams(location.search);
const snap = params.has('snap');
if (snap) document.body.classList.add('snap');

const stepTo = (stage, seconds) => {
  // advance the animation deterministically to a given time
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) stage.robot.update(dt);
};

if (snap) {
  // ?snap&design=pip&action=wave&expr=happy&t=1.2&w=520&h=650&yaw=0.3
  const W = +(params.get('w') || 520), H = +(params.get('h') || 650);
  const canvas = document.createElement('canvas');
  document.getElementById('cards').appendChild(canvas);
  const stage = new Stage(canvas, { width: W, height: H, design: params.get('design') || 'pip', preserve: true });
  const r = stage.robot;
  r.setAction(params.get('action') || 'idle', { style: params.get('style') || undefined });
  r.facing = +(params.get('yaw') || 0);
  if (params.get('look')) { const [lx, ly] = params.get('look').split(',').map(Number); r.look = { x: lx, y: ly }; }
  if (params.get('talk')) { r.talking = true; r.mouth = +params.get('talk'); }
  stepTo(stage, +(params.get('t') || 1));
  if (params.get('expr')) { r.setExpression(params.get('expr'), 10000); }
  r.blinkT = 99; r.blinkV = 0;
  stage.render(0.0001);
  document.body.dataset.ready = '1';
} else {
  const cards = document.getElementById('cards');
  const current = params.get('current') || 'pip';
  const shows = [['wave', 'happy'], ['dance', 'star'], ['walk', null], ['talk', null]];
  const stages = [];
  DESIGN_LIST.forEach((d, i) => {
    const card = document.createElement('div');
    card.className = 'card' + (d.key === current ? ' current' : '');
    card.style.setProperty('--accent', d.accent);
    const canvas = document.createElement('canvas');
    card.appendChild(canvas);
    const h = document.createElement('h2'); h.textContent = d.name; card.appendChild(h);
    const p = document.createElement('p'); p.textContent = d.tagline; card.appendChild(p);
    const b = document.createElement('button');
    b.textContent = d.key === current ? 'Current robot' : 'Choose ' + d.name;
    b.onclick = () => {
      if (window.cosmos && window.cosmos.chooseDesign) window.cosmos.chooseDesign(d.key);
      document.querySelectorAll('.card').forEach(c => c.classList.remove('current'));
      card.classList.add('current');
      document.querySelectorAll('.card button').forEach((btn, j) => { btn.textContent = j === i ? 'Current robot' : 'Choose ' + DESIGN_LIST[j].name; });
    };
    card.appendChild(b);
    cards.appendChild(card);
    const stage = new Stage(canvas, { width: 210, height: 262, design: d.key });
    stage.robot.facing = 0.25;
    stages.push({ stage, i, show: i });
    card.onmouseenter = () => { stage.robot.setAction('dance', { restart: true }); stage.robot.setExpression('star', 3000); };
    card.onmouseleave = () => { stage.robot.setAction('idle'); };
  });
  let last = performance.now(), cycle = 0;
  const rotate = () => {
    cycle++;
    stages.forEach(s => {
      const [act, ex] = shows[(s.i + cycle) % shows.length];
      s.stage.robot.setAction(act, { restart: true });
      s.stage.robot.talking = act === 'talk';
      if (ex) s.stage.robot.setExpression(ex, 3500);
    });
  };
  rotate();
  setInterval(rotate, 4000);
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    stages.forEach(s => {
      const r = s.stage.robot;
      if (r.talking) r.mouth = 0.3 + 0.4 * Math.abs(Math.sin(now / 90));
      s.stage.render(dt);
    });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
}
