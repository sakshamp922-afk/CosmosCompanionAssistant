// Four original procedural 3D robot designs sharing one animation rig.
// Every design is built from simple shapes so no model files are needed.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FaceScreen } from './face.js';

const TAU = Math.PI * 2;

export const DESIGN_LIST = [
  { key: 'pip', name: 'Pip', tagline: 'Classic cutie with a glowing screen face', accent: '#ff8a6b' },
  { key: 'rusty', name: 'Rusty', tagline: 'Retro tin robot with a CRT face and spring antenna', accent: '#2bb3b1' },
  { key: 'mochi', name: 'Mochi', tagline: 'Round kawaii bot with kitty ears and big shiny eyes', accent: '#ff7eb6' },
  { key: 'orbit', name: 'Orbit', tagline: 'Space explorer with a glass dome, jetpack and a planet ring', accent: '#f2b93b' },
];

// ---------------------------------------------------------------- materials
const plastic = (color, roughness = 0.32) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
const metal = (color, roughness = 0.28) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.75 });
const glow = (color, intensity = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });

// ---------------------------------------------------------------- geometry helpers
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}
const sphere = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = mesh(new THREE.SphereGeometry(r, 40, 28), mat, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
};
const capsule = (r, h, mat, x, y, z) => mesh(new THREE.CapsuleGeometry(r, h, 8, 20), mat, x, y, z);
const cyl = (rt, rb, h, mat, x, y, z) => mesh(new THREE.CylinderGeometry(rt, rb, h, 32), mat, x, y, z);
const rbox = (w, h, d, r, mat, x, y, z) => mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat, x, y, z);
const torus = (R, r, mat, x, y, z, arc = TAU) => mesh(new THREE.TorusGeometry(R, r, 16, 48, arc), mat, x, y, z);

// A sphere patch facing +z, used for face screens on round heads.
function facePatch(radius, width, height, centerTheta, mat) {
  const geo = new THREE.SphereGeometry(radius, 48, 32,
    Math.PI / 2 - width / 2, width, centerTheta - height / 2, height);
  const m = new THREE.Mesh(geo, mat);
  return m;
}

function heartGeo(size, depth) {
  const s = new THREE.Shape();
  s.moveTo(25, 25);
  s.bezierCurveTo(25, 25, 20, 0, 0, 0);
  s.bezierCurveTo(-30, 0, -30, 35, -30, 35);
  s.bezierCurveTo(-30, 55, -10, 77, 25, 95);
  s.bezierCurveTo(60, 77, 80, 55, 80, 35);
  s.bezierCurveTo(80, 35, 80, 0, 50, 0);
  s.bezierCurveTo(35, 0, 25, 25, 25, 25);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth * 100 / size, bevelEnabled: true, bevelSize: 4, bevelThickness: 4, bevelSegments: 3 });
  g.center();
  g.rotateZ(Math.PI);
  g.scale(size / 100, size / 100, size / 100);
  return g;
}
function starGeo(r, depth) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = (i / 10) * TAU + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.08, bevelThickness: r * 0.08, bevelSegments: 2 });
  g.center();
  return g;
}
class Helix extends THREE.Curve {
  constructor(r, h, turns) { super(); this.r = r; this.h = h; this.turns = turns; }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * TAU;
    const taper = 1 - t * 0.35;
    return target.set(Math.cos(a) * this.r * taper, t * this.h, Math.sin(a) * this.r * taper);
  }
}

// ---------------------------------------------------------------- shared rig
function makeRig(hipY) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = hipY;
  root.add(body);
  const torso = new THREE.Group();
  body.add(torso);
  const head = new THREE.Group();
  const armL = new THREE.Group(), armR = new THREE.Group();
  const legL = new THREE.Group(), legR = new THREE.Group();
  torso.add(head, armL, armR);
  body.add(legL, legR);
  return { root, body, torso, head, armL, armR, legL, legR, hipY, extras: {} };
}

// ================================================================ PIP
function buildPip() {
  const C = { cream: '#f6f1e7', coral: '#ff8a6b', mint: '#7ff5d9', dark: '#373c55' };
  const rig = makeRig(0.52);
  const cream = plastic(C.cream, 0.3), coral = plastic(C.coral, 0.35), dark = plastic(C.dark, 0.5);
  for (const [leg, side] of [[rig.legL, 1], [rig.legR, -1]]) {
    leg.position.set(side * 0.17, 0, 0);
    leg.add(capsule(0.085, 0.22, dark, 0, -0.2, 0));
    leg.add(sphere(0.15, coral, 0, -0.44, 0.04, 1, 0.55, 1.35));
  }
  rig.torso.add(sphere(0.36, cream, 0, 0.3, 0, 1, 1.05, 0.9));
  const belly = cyl(0.19, 0.19, 0.04, coral, 0, 0.27, 0.305);
  belly.rotation.x = Math.PI / 2;
  rig.torso.add(belly);
  const heartMat = glow(C.mint, 1.4);
  const heart = mesh(heartGeo(0.17, 0.03), heartMat, 0, 0.28, 0.335);
  rig.torso.add(heart);
  rig.torso.add(cyl(0.09, 0.1, 0.12, dark, 0, 0.66, 0));
  for (const [arm, side] of [[rig.armL, 1], [rig.armR, -1]]) {
    arm.position.set(side * 0.37, 0.5, 0);
    arm.add(sphere(0.09, coral, 0, 0, 0));
    arm.add(capsule(0.072, 0.22, coral, 0, -0.17, 0));
    arm.add(sphere(0.105, cream, 0, -0.37, 0));
  }
  rig.head.position.y = 0.68;
  const headMesh = sphere(0.6, cream, 0, 0.5, 0, 1.12, 0.92, 0.98);
  rig.head.add(headMesh);
  const face = new FaceScreen({ style: 'screen', eyeShape: 'pill', bg: '#0f1428', eye: '#5ff2cf', cheek: 'rgba(255,138,107,0.5)' });
  const faceMat = new THREE.MeshStandardMaterial({ map: face.texture, emissiveMap: face.texture, emissive: '#ffffff', emissiveIntensity: 1.0, roughness: 0.18, metalness: 0 });
  headMesh.add(facePatch(0.606, 1.85, 1.2, Math.PI / 2 + 0.06, coral));
  headMesh.add(facePatch(0.612, 1.68, 1.04, Math.PI / 2 + 0.06, faceMat));
  for (const side of [1, -1]) {
    const pod = cyl(0.15, 0.15, 0.12, coral, side * 0.68, 0.5, 0);
    pod.rotation.z = Math.PI / 2;
    rig.head.add(pod);
    const ring = cyl(0.085, 0.085, 0.02, glow(C.mint, 1.2), side * 0.745, 0.5, 0);
    ring.rotation.z = Math.PI / 2;
    rig.head.add(ring);
  }
  const antenna = new THREE.Group();
  antenna.position.y = 1.0;
  antenna.add(cyl(0.022, 0.026, 0.26, coral, 0, 0.13, 0));
  const tipMat = glow(C.mint, 2.0);
  antenna.add(sphere(0.075, tipMat, 0, 0.3, 0));
  rig.head.add(antenna);
  rig.face = face;
  rig.extras = { antenna, tipMat, heartMat };
  rig.animateExtras = (t, s) => {
    const pulse = s.action === 'listen' ? 2.2 + Math.sin(t * 12) * 1.2 : 1.6 + Math.sin(t * 2.5) * 0.5;
    tipMat.emissiveIntensity = pulse;
    heartMat.emissiveIntensity = 1.2 + Math.sin(t * (s.action === 'talk' ? 9 : 3)) * 0.4;
    antenna.rotation.z = s.wobble * 0.9;
    antenna.rotation.x = s.wobbleX * 0.6;
  };
  return rig;
}

// ================================================================ RUSTY
function buildRusty() {
  const C = { teal: '#2bb3b1', red: '#e8553f', cream: '#f2ead3', steel: '#c9d1d9', amber: '#ffc94a' };
  const rig = makeRig(0.5);
  const teal = metal(C.teal, 0.34), red = plastic(C.red, 0.35), cream = plastic(C.cream, 0.45), steel = metal(C.steel, 0.25);
  for (const [leg, side] of [[rig.legL, 1], [rig.legR, -1]]) {
    leg.position.set(side * 0.2, 0, 0);
    leg.add(cyl(0.075, 0.075, 0.36, steel, 0, -0.2, 0));
    for (let i = 0; i < 3; i++) {
      const r = torus(0.082, 0.016, steel, 0, -0.08 - i * 0.1, 0);
      r.rotation.x = Math.PI / 2;
      leg.add(r);
    }
    leg.add(rbox(0.26, 0.13, 0.36, 0.05, red, 0, -0.435, 0.05));
  }
  rig.torso.add(rbox(0.84, 0.66, 0.56, 0.08, teal, 0, 0.36, 0));
  rig.torso.add(rbox(0.86, 0.08, 0.58, 0.03, red, 0, 0.06, 0));
  rig.torso.add(rbox(0.52, 0.34, 0.04, 0.03, cream, 0, 0.4, 0.28));
  const needles = [];
  for (const x of [-0.12, 0.12]) {
    const dial = cyl(0.065, 0.065, 0.03, plastic('#2a2f3a', 0.5), x, 0.44, 0.305);
    dial.rotation.x = Math.PI / 2;
    rig.torso.add(dial);
    const needle = mesh(new THREE.BoxGeometry(0.012, 0.055, 0.01), red, x, 0.44, 0.325);
    needle.geometry.translate(0, 0.025, 0);
    rig.torso.add(needle);
    needles.push(needle);
  }
  const lights = ['#ff5a4f', '#ffd34f', '#5cf08a'].map((c, i) => {
    const m = glow(c, 1.4);
    rig.torso.add(sphere(0.028, m, -0.1 + i * 0.1, 0.31, 0.305));
    return m;
  });
  rig.torso.add(cyl(0.1, 0.1, 0.12, steel, 0, 0.74, 0));
  for (const [arm, side] of [[rig.armL, 1], [rig.armR, -1]]) {
    arm.position.set(side * 0.5, 0.56, 0);
    arm.add(sphere(0.1, red, 0, 0, 0));
    arm.add(cyl(0.06, 0.06, 0.3, steel, 0, -0.18, 0));
    for (let i = 0; i < 3; i++) {
      const r = torus(0.068, 0.014, steel, 0, -0.08 - i * 0.08, 0);
      r.rotation.x = Math.PI / 2;
      arm.add(r);
    }
    const claw = torus(0.08, 0.03, red, 0, -0.4, 0, TAU * 0.72);
    claw.rotation.set(0, Math.PI / 2, -0.69); // C-shape with the opening facing down
    arm.add(claw);
  }
  rig.head.position.y = 0.78;
  rig.head.add(rbox(0.94, 0.7, 0.68, 0.1, teal, 0, 0.36, 0));
  rig.head.add(rbox(0.76, 0.52, 0.05, 0.05, cream, 0, 0.36, 0.33));
  const face = new FaceScreen({ style: 'screen', eyeShape: 'pixel', bg: '#1c1a12', eye: C.amber, scanlines: true, cheek: null, eyeW: 0.12, eyeH: 0.36, spacing: 0.22 });
  const faceMat = new THREE.MeshStandardMaterial({ map: face.texture, emissiveMap: face.texture, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.15 });
  rig.head.add(mesh(new THREE.PlaneGeometry(0.66, 0.42), faceMat, 0, 0.36, 0.358));
  for (const side of [1, -1]) {
    const ear = cyl(0.1, 0.1, 0.12, red, side * 0.5, 0.36, 0);
    ear.rotation.z = Math.PI / 2;
    rig.head.add(ear);
    rig.head.add(sphere(0.045, steel, side * 0.575, 0.36, 0));
  }
  const antenna = new THREE.Group();
  antenna.position.y = 0.71;
  antenna.add(mesh(new THREE.TubeGeometry(new Helix(0.04, 0.24, 5), 90, 0.012, 6, false), steel));
  const tipMat = glow(C.red, 0.9);
  antenna.add(sphere(0.07, tipMat, 0, 0.3, 0));
  rig.head.add(antenna);
  rig.face = face;
  rig.animateExtras = (t, s) => {
    antenna.rotation.z = s.wobble * 2.2;
    antenna.rotation.x = s.wobbleX * 1.6;
    antenna.scale.y = 1 + s.springY * 0.6;
    needles[0].rotation.z = Math.sin(t * 1.3) * 1.2;
    needles[1].rotation.z = s.action === 'work' || s.action === 'think' ? t * 8 : Math.sin(t * 0.7 + 1) * 0.8;
    lights.forEach((m, i) => { m.emissiveIntensity = 0.4 + (Math.sin(t * 4 - i * 1.4) > 0.3 ? 1.6 : 0); });
    tipMat.emissiveIntensity = s.action === 'listen' ? 1.5 + Math.sin(t * 12) : 0.6;
  };
  return rig;
}

// ================================================================ MOCHI
function buildMochi() {
  const C = { white: '#fbf7fb', pink: '#ff8fc0', mint: '#8ef0d4', inner: '#ffc2dc' };
  const rig = makeRig(0.42);
  const white = plastic(C.white, 0.22), pink = plastic(C.pink, 0.3), inner = plastic(C.inner, 0.4);
  for (const [leg, side] of [[rig.legL, 1], [rig.legR, -1]]) {
    leg.position.set(side * 0.16, 0, 0);
    leg.add(capsule(0.1, 0.12, white, 0, -0.17, 0));
    leg.add(sphere(0.14, pink, 0, -0.34, 0.03, 1.05, 0.6, 1.25));
  }
  rig.torso.add(sphere(0.34, white, 0, 0.28, 0, 1, 0.95, 0.92));
  const heartMat = glow(C.pink, 1.2);
  rig.torso.add(mesh(heartGeo(0.15, 0.03), heartMat, 0, 0.27, 0.315));
  const scarf = torus(0.2, 0.06, plastic(C.mint, 0.5), 0, 0.57, 0);
  scarf.rotation.x = Math.PI / 2;
  rig.torso.add(scarf);
  for (const [arm, side] of [[rig.armL, 1], [rig.armR, -1]]) {
    arm.position.set(side * 0.32, 0.42, 0);
    arm.add(capsule(0.085, 0.14, white, 0, -0.12, 0));
    arm.add(sphere(0.1, pink, 0, -0.27, 0));
  }
  rig.head.position.y = 0.6;
  const headMesh = sphere(0.66, white, 0, 0.55, 0, 1.08, 0.94, 1.0);
  rig.head.add(headMesh);
  const face = new FaceScreen({ style: 'decal', eyeShape: 'anime', eye: '#1b1530', cheek: 'rgba(255,120,170,0.55)', eyeW: 0.1, eyeH: 0.36, spacing: 0.21, eyeY: 0.46, mouthY: 0.7 });
  const faceMat = new THREE.MeshStandardMaterial({ map: face.texture, transparent: true, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  headMesh.add(facePatch(0.664, 1.8, 1.15, Math.PI / 2 + 0.05, faceMat));
  for (const side of [1, -1]) {
    const disc = cyl(0.17, 0.17, 0.1, plastic(C.mint, 0.35), side * 0.7, 0.52, 0);
    disc.rotation.z = Math.PI / 2;
    rig.head.add(disc);
    const light = cyl(0.09, 0.09, 0.02, glow(C.pink, 1.3), side * 0.755, 0.52, 0);
    light.rotation.z = Math.PI / 2;
    rig.head.add(light);
  }
  const antenna = new THREE.Group();
  antenna.position.set(0, 1.15, 0);
  antenna.add(cyl(0.018, 0.022, 0.2, plastic(C.mint, 0.4), 0, 0.08, 0));
  const tipMat = glow(C.pink, 1.6);
  const tip = mesh(heartGeo(0.12, 0.04), tipMat, 0, 0.22, 0);
  antenna.add(tip);
  rig.head.add(antenna);
  const seam = torus(0.335, 0.012, plastic(C.mint, 0.4), 0, 0.28, 0);
  seam.rotation.x = Math.PI / 2;
  rig.torso.add(seam);
  const ears = [];
  for (const side of [1, -1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.42, 1.0, 0);
    ear.rotation.z = -side * 0.5;
    ear.add(mesh(new THREE.ConeGeometry(0.17, 0.28, 32), white, 0, 0.1, 0));
    ear.add(mesh(new THREE.ConeGeometry(0.1, 0.18, 32), inner, 0, 0.08, 0.06));
    rig.head.add(ear);
    ears.push([ear, side]);
  }
  rig.face = face;
  let twitch = 0, nextTwitch = 2;
  rig.animateExtras = (t, s, dt) => {
    heartMat.emissiveIntensity = 1.0 + Math.sin(t * (s.action === 'talk' ? 10 : 3)) * 0.4;
    tipMat.emissiveIntensity = s.action === 'listen' ? 2.2 + Math.sin(t * 12) : 1.4 + Math.sin(t * 2) * 0.3;
    antenna.rotation.z = s.wobble * 1.2;
    antenna.rotation.x = s.wobbleX * 0.8;
    tip.rotation.y = Math.sin(t * 1.5) * 0.5;
    nextTwitch -= dt;
    if (nextTwitch < 0) { twitch = 1; nextTwitch = 2 + Math.random() * 4; }
    twitch = Math.max(0, twitch - dt * 4);
    for (const [ear, side] of ears) {
      const perk = s.action === 'listen' ? 0.18 : 0;
      ear.rotation.z = -side * (0.5 - perk) + side * s.wobble * 0.6 - side * Math.sin(twitch * Math.PI) * 0.25 * (side > 0 ? 1 : 0);
      ear.rotation.x = s.wobbleX * 0.5;
    }
  };
  return rig;
}

// ================================================================ ORBIT
function buildOrbit() {
  const C = { navy: '#24326e', gold: '#f2b93b', white: '#f3f5fb', amber: '#ffcf6b', flame: '#ff8a2a' };
  const rig = makeRig(0.5);
  const navy = plastic(C.navy, 0.38), gold = metal(C.gold, 0.25), white = plastic(C.white, 0.3);
  for (const [leg, side] of [[rig.legL, 1], [rig.legR, -1]]) {
    leg.position.set(side * 0.17, 0, 0);
    leg.add(capsule(0.088, 0.2, navy, 0, -0.18, 0));
    const cuff = torus(0.095, 0.025, gold, 0, -0.31, 0);
    cuff.rotation.x = Math.PI / 2;
    leg.add(cuff);
    leg.add(rbox(0.24, 0.16, 0.32, 0.06, white, 0, -0.42, 0.04));
  }
  rig.torso.add(sphere(0.36, navy, 0, 0.3, 0, 1, 1.05, 0.9));
  const belt = torus(0.345, 0.03, gold, 0, 0.12, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.9, 1);
  rig.torso.add(belt);
  const starMat = glow(C.gold, 1.1);
  rig.torso.add(mesh(starGeo(0.1, 0.03), starMat, 0, 0.36, 0.325));
  // jetpack
  rig.torso.add(rbox(0.42, 0.4, 0.18, 0.06, white, 0, 0.36, -0.33));
  const flames = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const x of [-0.12, 0.12]) {
    rig.torso.add(cyl(0.06, 0.075, 0.14, gold, x, 0.12, -0.36));
    const f = mesh(new THREE.ConeGeometry(0.06, 0.3, 16), flameMat, x, -0.08, -0.36);
    f.rotation.x = Math.PI;
    f.geometry.translate(0, -0.15, 0);
    f.position.y = 0.05;
    rig.torso.add(f);
    flames.push(f);
  }
  const collar = torus(0.17, 0.045, gold, 0, 0.66, 0);
  collar.rotation.x = Math.PI / 2;
  rig.torso.add(collar);
  for (const [arm, side] of [[rig.armL, 1], [rig.armR, -1]]) {
    arm.position.set(side * 0.37, 0.48, 0);
    arm.add(sphere(0.085, navy, 0, 0, 0));
    arm.add(capsule(0.072, 0.2, navy, 0, -0.16, 0));
    const c = torus(0.078, 0.022, gold, 0, -0.28, 0);
    c.rotation.x = Math.PI / 2;
    arm.add(c);
    arm.add(sphere(0.105, white, 0, -0.37, 0));
  }
  rig.head.position.y = 0.68;
  const inner = sphere(0.48, navy, 0, 0.5, 0);
  rig.head.add(inner);
  const face = new FaceScreen({ style: 'screen', eyeShape: 'moon', bg: '#121a3d', eye: C.amber, cheek: 'rgba(255,170,90,0.35)', eyeW: 0.1, eyeH: 0.3, spacing: 0.22 });
  const faceMat = new THREE.MeshStandardMaterial({ map: face.texture, emissiveMap: face.texture, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.2 });
  inner.add(facePatch(0.486, 1.75, 1.15, Math.PI / 2 + 0.05, faceMat));
  const glass = new THREE.MeshPhysicalMaterial({ color: '#dff3ff', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, clearcoat: 1, clearcoatRoughness: 0.08, depthWrite: false, envMapIntensity: 0.9 });
  const dome = sphere(0.6, glass, 0, 0.52, 0);
  dome.renderOrder = 2;
  rig.head.add(dome);
  const rim = torus(0.44, 0.04, gold, 0, 0.12, 0);
  rim.rotation.x = Math.PI / 2;
  rig.head.add(rim);
  // planet ring with two little moons
  const tilt = new THREE.Group();
  tilt.position.y = 0.52;
  tilt.rotation.set(Math.PI / 2 + 0.38, 0.22, 0);
  const spin = new THREE.Group();
  tilt.add(spin);
  const ringMat = glow(C.gold, 0.8);
  spin.add(torus(0.86, 0.018, ringMat, 0, 0, 0));
  spin.add(sphere(0.055, glow('#7fe3ff', 1.6), 0.86, 0, 0));
  spin.add(sphere(0.045, glow('#ff8fc0', 1.6), -0.86, 0, 0));
  rig.head.add(tilt);
  rig.face = face;
  rig.animateExtras = (t, s) => {
    spin.rotation.z = t * (s.action === 'think' || s.action === 'work' ? 2.5 : 0.7);
    starMat.emissiveIntensity = 0.9 + Math.sin(t * 3) * 0.3;
    const thrust = s.action === 'run' || s.action === 'fall' || s.action === 'hop' || (s.action === 'dance' && s.danceStyle === 'spin') ? 1 : 0;
    s.flame += (thrust - s.flame) * 0.15;
    for (const f of flames) {
      const k = s.flame * (0.75 + Math.random() * 0.35);
      f.scale.set(0.8 + k * 0.4, Math.max(0.001, k), 0.8 + k * 0.4);
      f.visible = s.flame > 0.02;
    }
  };
  return rig;
}

const BUILDERS = { pip: buildPip, rusty: buildRusty, mochi: buildMochi, orbit: buildOrbit };

// ================================================================ Robot (animation)
const POSE_KEYS = ['bodyY', 'bodyRX', 'bodyRY', 'bodyRZ', 'headRX', 'headRY', 'headRZ',
  'armLX', 'armLZ', 'armRX', 'armRZ', 'legLX', 'legRX', 'legLZ', 'legRZ', 'sqY'];

const DANCES = ['bounce', 'sway', 'robot', 'kick', 'spin'];

export class Robot {
  constructor(designKey = 'pip') {
    this.key = BUILDERS[designKey] ? designKey : 'pip';
    this.rig = BUILDERS[this.key]();
    this.root = this.rig.root;
    this.face = this.rig.face;
    this.cur = {}; POSE_KEYS.forEach(k => { this.cur[k] = 0; });
    this.cur.sqY = 1;
    this.action = 'idle';
    this.actionT = 0;
    this.time = 0;
    this.phase = 0;
    this.facing = 0;      // target yaw
    this.yaw = 0;
    this.spinYaw = 0;
    this.look = { x: 0, y: 0 };
    this.mouth = 0;
    this.talking = false;
    this.velocity = { x: 0, y: 0 }; // screen px/s, used while dragged / falling
    this.walkSpeed = 1;
    this.baseExpression = 'normal';
    this.tempExpression = null;
    this.tempUntil = 0;
    this.blinkT = 2;
    this.blinkV = 0;
    this.danceStyle = 'bounce';
    this.extraState = { action: 'idle', wobble: 0, wobbleX: 0, springY: 0, flame: 0, danceStyle: 'bounce' };
    this.wob = { z: 0, vz: 0, x: 0, vx: 0, y: 0, vy: 0 };
    this.landT = 0;
    this.dizzy = false;
  }

  setAction(name, opts = {}) {
    if (name === this.action && !opts.restart) return;
    this.action = name;
    this.actionT = 0;
    if (name === 'dance') {
      this.danceStyle = opts.style || DANCES[Math.floor(Math.random() * DANCES.length)];
    }
    if (name === 'land') this.landT = 0;
    if (opts.speed) this.walkSpeed = opts.speed;
    const map = {
      idle: 'normal', walk: 'normal', run: 'happy', dance: 'star', wave: 'happy', sit: 'normal',
      sleep: 'sleep', listen: 'listen', think: 'think', talk: 'normal', work: 'focus', hop: 'happy',
      drag: 'surprised', fall: 'surprised', land: this.dizzy ? 'dizzy' : 'normal', celebrate: 'star',
    };
    this.baseExpression = map[name] || 'normal';
  }

  setExpression(name, ms = 2500) {
    this.tempExpression = name;
    this.tempUntil = this.time + ms / 1000;
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.actionT += dt;
    const t = this.time, at = this.actionT;
    const tg = {}; POSE_KEYS.forEach(k => { tg[k] = 0; });
    tg.sqY = 1;
    tg.armLZ = 0.12; tg.armRZ = 0.12;
    let k = 14; // smoothing stiffness
    let spinning = false;

    // idle breathing everywhere
    const breathe = Math.sin(t * 2.2) * 0.012;
    tg.bodyY = breathe;

    switch (this.action) {
      case 'idle': {
        tg.armLZ = 0.14 + Math.sin(t * 1.1) * 0.04;
        tg.armRZ = 0.14 + Math.sin(t * 1.1 + 1) * 0.04;
        tg.headRY = this.look.x * 0.55 + Math.sin(t * 0.37) * 0.12;
        tg.headRX = -this.look.y * 0.3;
        tg.headRZ = Math.sin(t * 0.5) * 0.05;
        break;
      }
      case 'walk': case 'run': {
        const run = this.action === 'run';
        const freq = (run ? 3.0 : 1.7) * this.walkSpeed;
        this.phase += dt * freq * TAU;
        const s = Math.sin(this.phase);
        const A = run ? 0.85 : 0.5;
        tg.legLX = A * s; tg.legRX = -A * s;
        tg.armLX = -A * 0.8 * s; tg.armRX = A * 0.8 * s;
        tg.armLZ = run ? 0.3 : 0.14; tg.armRZ = tg.armLZ;
        tg.bodyY = Math.abs(Math.cos(this.phase)) * (run ? 0.09 : 0.055) - 0.02;
        tg.bodyRZ = Math.sin(this.phase) * (run ? 0.04 : 0.07);
        tg.bodyRX = run ? 0.2 : 0.04;
        tg.headRZ = -Math.sin(this.phase) * 0.04;
        tg.headRX = run ? -0.12 : 0;
        tg.headRY = this.look.x * 0.25;
        k = 22;
        break;
      }
      case 'dance': {
        const b = t * 2 * TAU / 2; // 2 beats per second
        const st = this.danceStyle;
        if (st === 'bounce') {
          tg.bodyY = -Math.abs(Math.sin(b)) * 0.09;
          tg.armLZ = 1.2 + Math.sin(b) * 1.3; tg.armRZ = 1.2 - Math.sin(b) * 1.3;
          tg.headRZ = Math.sin(b) * 0.22; tg.bodyRZ = Math.sin(b) * 0.08;
          tg.legLX = Math.max(0, Math.sin(b)) * 0.3; tg.legRX = Math.max(0, -Math.sin(b)) * 0.3;
        } else if (st === 'sway') {
          tg.armLZ = 2.7 + Math.sin(b / 2) * 0.25; tg.armRZ = 2.7 - Math.sin(b / 2) * 0.25;
          tg.bodyRZ = Math.sin(b / 2) * 0.22; tg.headRZ = Math.sin(b / 2) * 0.25;
          tg.bodyY = -Math.abs(Math.sin(b)) * 0.04;
          tg.legLZ = Math.sin(b / 2) * 0.12; tg.legRZ = Math.sin(b / 2) * 0.12;
        } else if (st === 'robot') {
          const step = Math.floor(t * 4) % 8;
          const P = [
            [1.57, 0, 0, 0, 0.3, 0], [1.57, 1.57, 0, 0, -0.3, 0], [0, 1.57, 0.3, 0, 0, 0.2], [0, 0, 0, 1.4, 0, -0.2],
            [1.57, 0, 1.4, 0, 0.3, 0], [0, 1.57, 0, 1.4, -0.3, 0], [1.57, 1.57, 0, 0, 0, 0.25], [0, 0, 1.4, 1.4, 0, -0.25],
          ][step];
          tg.armLX = -P[0]; tg.armRX = -P[1]; tg.armLZ = 0.1 + P[2]; tg.armRZ = 0.1 + P[3];
          tg.headRY = P[4]; tg.headRZ = P[5]; tg.bodyY = step % 2 ? -0.04 : 0;
          k = 30;
        } else if (st === 'kick') {
          const s = Math.sin(b / 2);
          tg.legLX = Math.max(0, s) * 1.0; tg.legRX = Math.max(0, -s) * 1.0;
          tg.armLZ = 0.6; tg.armRZ = 0.6; tg.armLX = 0.4; tg.armRX = 0.4;
          tg.bodyY = Math.abs(s) * 0.05; tg.bodyRX = -0.08; tg.headRZ = s * 0.15;
        } else { // spin
          spinning = true;
          this.spinYaw += dt * 7;
          tg.armLZ = 1.45; tg.armRZ = 1.45;
          tg.bodyY = Math.abs(Math.sin(b)) * 0.08;
          tg.headRX = -0.15;
        }
        break;
      }
      case 'wave': {
        tg.armRZ = 2.55 + Math.sin(at * 11) * 0.35;
        tg.armRX = -0.2;
        tg.headRZ = 0.14; tg.headRY = this.look.x * 0.3;
        tg.bodyRZ = -0.04;
        break;
      }
      case 'hop': case 'celebrate': {
        const p = (at % 0.7) / 0.7;
        const h = this.action === 'celebrate' ? 0.35 : 0.28;
        tg.bodyY = p < 0.15 ? -0.08 : 4 * h * (p - 0.15) / 0.85 * (1 - (p - 0.15) / 0.85);
        tg.armLZ = 2.6; tg.armRZ = 2.6;
        tg.legLX = -0.2; tg.legRX = -0.2;
        tg.sqY = p < 0.15 ? 0.9 : 1.04;
        k = 26;
        break;
      }
      case 'sit': case 'sleep': {
        tg.bodyY = -this.rig.hipY * 0.62;
        tg.legLX = 1.45; tg.legRX = 1.45;
        tg.legLZ = 0.15; tg.legRZ = -0.15;
        tg.armLZ = 0.35; tg.armRZ = 0.35; tg.armLX = 0.5; tg.armRX = 0.5;
        if (this.action === 'sleep') {
          tg.headRX = 0.38 + Math.sin(t * 1.2) * 0.04; tg.headRZ = 0.2;
          tg.bodyRX = 0.08;
          tg.bodyY += Math.sin(t * 1.2) * 0.015;
        } else {
          tg.headRY = this.look.x * 0.5 + Math.sin(t * 0.6) * 0.15; tg.headRX = -this.look.y * 0.3;
          tg.legLX = 1.45 + Math.max(0, Math.sin(t * 3)) * 0.25; tg.legRX = 1.45 + Math.max(0, -Math.sin(t * 3)) * 0.25;
        }
        k = 8;
        break;
      }
      case 'listen': {
        tg.headRZ = 0.16 + Math.sin(t * 2) * 0.03;
        tg.armRZ = 2.15; tg.armRX = -0.55; // hand to ear
        tg.armLZ = 0.2;
        tg.bodyRZ = 0.03;
        break;
      }
      case 'think': {
        tg.headRZ = -0.2; tg.headRX = -0.16 + Math.sin(t * 1.5) * 0.03;
        tg.armLX = -1.75; tg.armLZ = 0.55; // hand to chin
        tg.armRZ = 0.25; tg.armRX = 0.3;
        tg.bodyRY = 0.08;
        break;
      }
      case 'talk': {
        tg.armRX = -0.35 - Math.sin(t * 3.1) * 0.25; tg.armRZ = 0.3 + Math.sin(t * 2.3) * 0.15;
        tg.armLX = -0.15 - Math.sin(t * 2.4 + 1) * 0.15; tg.armLZ = 0.22;
        tg.headRX = Math.sin(t * 4.2) * 0.05 * (0.4 + this.mouth); tg.headRZ = Math.sin(t * 1.3) * 0.06;
        tg.headRY = this.look.x * 0.25;
        break;
      }
      case 'work': {
        const tap = Math.sin(t * 22);
        tg.armLX = -1.15 + tap * 0.1; tg.armRX = -1.15 - tap * 0.1;
        tg.armLZ = 0.32; tg.armRZ = 0.32;
        tg.headRX = 0.22; tg.bodyRX = 0.06;
        tg.headRZ = Math.sin(t * 1.7) * 0.05;
        break;
      }
      case 'drag': {
        const vx = clamp(this.velocity.x / 1200, -1, 1);
        tg.legLX = -vx * 0.5 + Math.sin(t * 9) * 0.25; tg.legRX = -vx * 0.5 - Math.sin(t * 9) * 0.25;
        tg.legLZ = 0.15; tg.legRZ = -0.15;
        tg.armLZ = 1.9 + Math.sin(t * 10) * 0.4; tg.armRZ = 1.9 - Math.sin(t * 10) * 0.4;
        tg.bodyRZ = -vx * 0.4; tg.bodyY = 0.05;
        k = 12;
        break;
      }
      case 'fall': {
        tg.armLZ = 2.8 + Math.sin(t * 18) * 0.3; tg.armRZ = 2.8 - Math.sin(t * 18) * 0.3;
        tg.legLX = Math.sin(t * 16) * 0.6; tg.legRX = -Math.sin(t * 16) * 0.6;
        tg.headRX = -0.2;
        k = 18;
        break;
      }
      case 'land': {
        const p = Math.min(1, this.landT / 0.45);
        this.landT += dt;
        tg.sqY = 1 - 0.22 * Math.sin(p * Math.PI) * (1 - p * 0.5);
        tg.bodyY = -0.1 * Math.sin(p * Math.PI);
        tg.armLZ = 0.6 * (1 - p); tg.armRZ = 0.6 * (1 - p);
        k = 30;
        break;
      }
    }

    // smoothing
    const a = 1 - Math.exp(-dt * k);
    for (const key of POSE_KEYS) this.cur[key] += (tg[key] - this.cur[key]) * a;
    const c = this.cur, r = this.rig;

    // facing
    const ya = 1 - Math.exp(-dt * 6);
    this.yaw += (this.facing - this.yaw) * ya;
    if (!spinning) this.spinYaw *= Math.pow(0.02, dt); // ease out of spin
    this.root.rotation.y = this.yaw + (spinning ? this.spinYaw : this.spinYaw % TAU);

    r.body.position.y = r.hipY + c.bodyY;
    r.body.rotation.set(c.bodyRX, c.bodyRY, c.bodyRZ);
    r.head.rotation.set(c.headRX, c.headRY, c.headRZ);
    r.armL.rotation.set(-c.armLX, 0, c.armLZ);
    r.armR.rotation.set(-c.armRX, 0, -c.armRZ);
    r.legL.rotation.set(-c.legLX, 0, c.legLZ);
    r.legR.rotation.set(-c.legRX, 0, c.legRZ);
    const sq = c.sqY;
    this.root.scale.set(1 + (1 - sq) * 0.6, sq, 1 + (1 - sq) * 0.6);

    // antenna / ears wobble: spring driven by body motion
    const w = this.wob;
    const forceZ = -(c.bodyRZ + c.headRZ) * 30 - this.velocity.x * 0.004;
    const forceX = -(c.bodyRX + c.headRX) * 20;
    w.vz += (forceZ - w.z * 60) * dt; w.vz *= Math.pow(0.04, dt); w.z += w.vz * dt;
    w.vx += (forceX - w.x * 60) * dt; w.vx *= Math.pow(0.04, dt); w.x += w.vx * dt;
    const fy = (c.bodyY - (this._lastBodyY ?? c.bodyY)) / Math.max(dt, 1e-3);
    this._lastBodyY = c.bodyY;
    w.vy += (-fy * 2 - w.y * 120) * dt; w.vy *= Math.pow(0.05, dt); w.y += w.vy * dt;
    const es = this.extraState;
    es.action = this.action; es.danceStyle = this.danceStyle;
    es.wobble = clamp(w.z * 0.05, -0.6, 0.6); es.wobbleX = clamp(w.x * 0.05, -0.5, 0.5); es.springY = clamp(w.y * 0.02, -0.4, 0.4);
    r.animateExtras && r.animateExtras(t, es, dt);

    // face
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinkV = 1; this.blinkT = 2 + Math.random() * 3.5; }
    this.blinkV = Math.max(0, this.blinkV - dt * 7);
    const f = this.face;
    f.blink = Math.sin(Math.min(1, this.blinkV) * Math.PI);
    f.expression = (this.tempExpression && this.time < this.tempUntil) ? this.tempExpression : this.baseExpression;
    f.look.x = this.look.x; f.look.y = this.look.y;
    f.talking = this.talking;
    f.mouth = this.talking ? this.mouth : 0;
    f.draw(t);
  }

  dispose() {
    this.root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
