// Three.js stage: one small transparent canvas that holds one robot.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Robot } from './robots.js';

export class Stage {
  constructor(canvas, { width = 240, height = 300, design = 'pip', preserve = false, overlay = false } = {}) {
    this.canvas = canvas;
    // overlay mode: the canvas covers the whole window and is fully cleared every frame,
    // and the robot is drawn in a small viewport ("box") that moves around the screen.
    this.overlay = overlay;
    this.box = { x: 0, y: 0 };
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: preserve });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a93b8', 1.1));
    const key = new THREE.DirectionalLight('#fff4e8', 2.2);
    key.position.set(2.5, 4, 5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#9ec9ff', 1.6);
    rim.position.set(-3, 3, -4);
    this.scene.add(rim);

    this.camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 50);
    this.camera.position.set(0, 1.45, 7.4);
    this.camera.lookAt(0, 1.3, 0);

    // soft blob shadow
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const g = sc.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.38)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const st = new THREE.CanvasTexture(sc);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.003;
    this.scene.add(this.shadow);
    this.shadowFade = 1;

    this.setSize(width, height);
    this.setDesign(design);
  }

  setSize(width, height, dpr = Math.min(window.devicePixelRatio || 1, 2)) {
    this.width = width; this.height = height;
    if (this.overlay) {
      this.resizeOverlay();
    } else {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(width, height, false);
      this.canvas.style.width = width + 'px';
      this.canvas.style.height = height + 'px';
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  resizeOverlay(dpr = Math.min(window.devicePixelRatio || 1, 1.5)) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.canvas.style.width = window.innerWidth + 'px';
    this.canvas.style.height = window.innerHeight + 'px';
  }

  /** overlay mode: where the robot's box (top-left, CSS px) is on screen */
  setBox(x, y) { this.box.x = x; this.box.y = y; }

  setDesign(key) {
    if (this.robot) {
      this.scene.remove(this.robot.root);
      this.robot.dispose();
    }
    this.robot = new Robot(key);
    this.scene.add(this.robot.root);
    return this.robot;
  }

  /** Project a world point (robot space) to canvas pixel coords. */
  project(x, y, z = 0) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x + 1) / 2 * this.width, y: (1 - v.y) / 2 * this.height };
  }

  render(dt) {
    this.robot.update(dt);
    const lift = Math.max(0, this.robot.cur.bodyY);
    const s = (1 - Math.min(0.6, lift * 1.5)) * this.shadowFade;
    this.shadow.scale.set(s, s, s);
    this.shadow.material.opacity = s;
    if (this.overlay) {
      // full clear (no scissor) then draw the robot inside its box
      const H = window.innerHeight;
      this.renderer.setViewport(this.box.x, H - this.box.y - this.height, this.width, this.height);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
