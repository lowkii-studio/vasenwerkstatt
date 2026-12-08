// 3D-Vorschau (Plan 3.6): Three.js, Tonmaterial, Raumlicht, Schatten, Überhang farbig UND schraffiert.
// Domänenkoordinaten bleiben erhalten (z oben); Kamera mit up = z.
import {
  ACESFilmicToneMapping, AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, Mesh as ThreeMesh,
  MeshStandardMaterial, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OVERHANG_HINT_DEG, OVERHANG_SUPPORT_DEG } from '../domain/constants';
import type { Mesh } from '../domain/mesh';

const AMBER = new Color('#d89a1f'), RED = new Color('#b3361c');
const STEP = Math.PI / 12; // Tastenschritt 15°
const START = new Vector3(1, -1.6, 0.9).normalize();

/** Überhangstufe je Dreieck: 0 ok, 1 Grenzbereich (>45°), 2 Stützen (>55°). Fase und Boden zählen nicht (wie maxOverhangDeg). */
function levels(m: Mesh, chamfer: number): Uint8Array {
  const { positions: P, indices: T, ranges } = m;
  const out = new Uint8Array(T.length / 3);
  const scan = (from: number, to: number, skipFase: boolean) => {
    for (let t = from; t < to; t++) {
      const a = T[3 * t]! * 3, b = T[3 * t + 1]! * 3, c = T[3 * t + 2]! * 3;
      if (skipFase && Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) <= chamfer + 1e-4) continue;
      const e1x = P[b]! - P[a]!, e1y = P[b + 1]! - P[a + 1]!, e1z = P[b + 2]! - P[a + 2]!;
      const e2x = P[c]! - P[a]!, e2y = P[c + 1]! - P[a + 1]!, e2z = P[c + 2]! - P[a + 2]!;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-12) continue;
      const beta = Math.asin(Math.min(1, Math.max(0, -nz / len))) * (180 / Math.PI);
      out[t] = beta > OVERHANG_SUPPORT_DEG ? 2 : beta > OVERHANG_HINT_DEG ? 1 : 0;
    }
  };
  scan(ranges.outer[0], ranges.outer[1], true);
  scan(ranges.inner[0], ranges.inner[1], false);
  return out;
}

export interface Preview {
  update(mesh: Mesh, chamfer: number, label: string, color: string): { flagged: boolean };
  rotate(dAzimuth: number, dPolar?: number): void;
  reset(): void;
  /** Gerade von vorn, in mm deckungsgleich mit der Zeichnung; `null` = freie Ansicht mit Kippen und Zoom. */
  front(frame: { cx: number; W: number; base: number; Ht: number } | null): void;
}

export function createPreview(host: HTMLElement): Preview | null {
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.className = 'view3d-canvas';
  canvas.setAttribute('aria-describedby', 'view3d-help');
  host.prepend(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new AmbientLight('#fff4e0', 0.15));
  const sun = new DirectionalLight('#fff1dc', 1.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);
  const ground = new ThreeMesh(new PlaneGeometry(1000, 1000), new ShadowMaterial({ opacity: 0.22, color: '#2a2420' }));
  ground.receiveShadow = true; ground.position.z = -0.01; scene.add(ground);

  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, side: 0 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOver;\nvarying float vOver;\nvarying vec3 vPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOver = aOver; vPos = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vOver;\nvarying vec3 vPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vOver > 0.5) { float s = step(0.5, fract((vPos.z + vPos.x * 0.7 + vPos.y * 0.7) / 3.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.14, 0.13), s * 0.6); }`);
  };
  let obj: ThreeMesh | null = null;

  const camera = new PerspectiveCamera(30, 1, 1, 5000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false; controls.enableDamping = false; // kein Nachlaufen: ruhig und sofort
  controls.minPolarAngle = 0.05; controls.maxPolarAngle = Math.PI / 2 - 0.02; // nie unter den Boden
  controls.addEventListener('change', render);

  const ortho = new OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  ortho.up.set(0, 0, 1); ortho.position.set(0, -2000, 0); ortho.lookAt(0, 0, 0);
  let flat = false, lastFront = '';

  let H = 0, size = 100, first = true;
  function render(): void {
    sun.position.copy(controls.target).add(new Vector3(0.6, -0.5, 1.4).multiplyScalar(size));
    sun.target.position.copy(controls.target);
    const e = size * 0.9; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: size * 6 }); sun.shadow.camera.updateProjectionMatrix();
    renderer.render(scene, flat ? ortho : camera);
  }
  function fit(): void {
    const d = size * 2.9;
    controls.target.set(0, 0, H / 2);
    camera.position.copy(controls.target).addScaledVector(START, d);
    controls.minDistance = size * 1.2; controls.maxDistance = size * 8;
    controls.update(); render();
  }
  function resize(): void {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  new ResizeObserver(resize).observe(host);

  function rotate(dA: number, dP = 0): void {
    if (flat) { if (obj) obj.rotation.z += dA; return render(); }
    const off = camera.position.clone().sub(controls.target);
    // dA > 0 heißt in beiden Ansichten: die Vorderseite läuft nach rechts (die Kamera kreist dafür andersherum).
    const r = off.length(), az = Math.atan2(off.y, off.x) - dA;
    const pol = Math.min(controls.maxPolarAngle, Math.max(controls.minPolarAngle, Math.acos(off.z / r) + dP));
    camera.position.set(controls.target.x + r * Math.sin(pol) * Math.cos(az), controls.target.y + r * Math.sin(pol) * Math.sin(az), controls.target.z + r * Math.cos(pol));
    controls.update(); render();
  }
  // Von vorn: waagerecht ziehen dreht die Vase um ihre Achse (die Silhouette bleibt deckungsgleich).
  let dragX: number | null = null;
  canvas.addEventListener('pointerdown', (e) => { if (!flat) return; dragX = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (dragX === null) return; rotate((e.clientX - dragX) * 0.01); dragX = e.clientX; });
  const stop = () => { dragX = null; };
  canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop);
  const resetView = () => { if (obj) obj.rotation.z = 0; fit(); };
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    const m: Record<string, () => void> = {
      ArrowLeft: () => rotate(-STEP), ArrowRight: () => rotate(STEP), ArrowUp: () => rotate(0, -STEP), ArrowDown: () => rotate(0, STEP),
      '+': () => zoom(0.85), '=': () => zoom(0.85), '-': () => zoom(1.18), Home: () => resetView(),
    };
    if (m[k]) { e.preventDefault(); m[k]!(); }
  });
  function zoom(f: number): void {
    if (flat) return;
    const off = camera.position.clone().sub(controls.target).multiplyScalar(f);
    const d = Math.min(controls.maxDistance, Math.max(controls.minDistance, off.length()));
    camera.position.copy(controls.target).add(off.setLength(d)); controls.update(); render();
  }

  return {
    rotate, reset: resetView,
    front(f) {
      // Beim Ziehen ruft der Editor das bei jeder Bewegung auf: ohne Änderung nicht neu rendern.
      const key = JSON.stringify(f);
      if (key === lastFront) return;
      lastFront = key;
      flat = !!f; controls.enabled = !f; canvas.style.touchAction = f ? 'pan-y' : 'none';
      if (f) { Object.assign(ortho, { left: -f.cx, right: f.W - f.cx, top: f.base, bottom: f.base - f.Ht }); ortho.updateProjectionMatrix(); }
      render();
    },
    update(m, chamfer, label, color) {
      const CLAY = new Color(color);
      const lv = levels(m, chamfer);
      const n = lv.length, pos = new Float32Array(n * 9), col = new Float32Array(n * 9), over = new Float32Array(n * 3);
      let flagged = false;
      for (let t = 0; t < n; t++) {
        const c = lv[t] === 2 ? RED : lv[t] === 1 ? AMBER : CLAY;
        if (lv[t]) flagged = true;
        for (let v = 0; v < 3; v++) {
          const src = m.indices[3 * t + v]! * 3, o = t * 9 + v * 3;
          pos[o] = m.positions[src]!; pos[o + 1] = m.positions[src + 1]!; pos[o + 2] = m.positions[src + 2]!;
          col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b; over[t * 3 + v] = lv[t] ? 1 : 0;
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('color', new BufferAttribute(col, 3));
      g.setAttribute('aOver', new BufferAttribute(over, 1));
      g.computeVertexNormals(); // flach je Dreieck; bei 128 × ~100 Ringen glatt genug, Kanten stören nicht
      if (obj) { obj.geometry.dispose(); obj.geometry = g; }
      else { obj = new ThreeMesh(g, mat); obj.castShadow = true; obj.receiveShadow = true; scene.add(obj); }
      g.computeBoundingBox();
      const bb = g.boundingBox!, newH = bb.max.z, newSize = Math.max(newH, bb.max.x - bb.min.x, bb.max.y - bb.min.y);
      const resized = first || Math.abs(newSize - size) / size > 0.02 || Math.abs(newH - H) > 0.5;
      const scale = newSize / size; H = newH; size = newSize;
      if (first) { first = false; resize(); fit(); }
      else if (resized) {
        const off = camera.position.clone().sub(controls.target).multiplyScalar(scale);
        controls.target.set(0, 0, H / 2); camera.position.copy(controls.target).add(off);
        controls.minDistance = size * 1.2; controls.maxDistance = size * 8; controls.update(); render();
      } else render();
      canvas.setAttribute('aria-label', label);
      return { flagged };
    },
  };
}
