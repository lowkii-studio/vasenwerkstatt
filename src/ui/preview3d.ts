// 3D-Vorschau (Plan 3.6): Three.js, Tonmaterial, Raumlicht, Schatten, Überhang farbig UND schraffiert.
// Domänenkoordinaten bleiben erhalten (z oben); Kamera mit up = z.
import {
  ACESFilmicToneMapping, AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Matrix4, Mesh as ThreeMesh,
  MeshStandardMaterial, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Zeichennetz } from './zeichennetz';

const AMBER = new Color('#d89a1f'), RED = new Color('#b3361c');
const STEP = Math.PI / 12; // Tastenschritt 15°
const START = new Vector3(1, -1.6, 0.9).normalize();

export interface Preview {
  /**
   * `color`: eine Farbe, oder bis zu vier = gleich hohe Bänder von unten nach oben. Dasselbe `netz` noch einmal = nur umfärben.
   * `verlauf`: Farben laufen nach dem Relief von Grund zu Spitzen. `grenzen`: Höhen (mm, aufsteigend), an denen die Bänder wechseln.
   */
  update(netz: Zeichennetz, label: string, color: string | string[], verlauf?: boolean, grenzen?: number[] | null): { flagged: boolean };
  rotate(dAzimuth: number, dPolar?: number): void;
  reset(): void;
  /** Gerade von vorn, in mm deckungsgleich mit der Zeichnung; `null` = freie Ansicht mit Kippen und Zoom. */
  front(frame: { cx: number; W: number; base: number; Ht: number } | null): void;
  /** Miniatur: Die Lampe füllt den Rahmen; die große Ansicht merkt sich ihre Lage. */
  mini(an: boolean): void;
  /** Lampe an: Licht aus dem Inneren auf Tisch und Wand (Näherung, etwa 3000 K). */
  light(on: boolean): void;
  /** Farbe des Lampenlichts (#rrggbb). */
  lichtfarbe(hex: string): void;
  /** Wie viel Licht durch die Wand kommt (0 bis 1); `klar` = man sieht hindurch. */
  wand(durchlass: number, klar: boolean): void;
  /** Teil unter dem Körper (Lampensockel), Oberkante der Auflage bei z = `hoehe` im eigenen Netz. */
  base(netz: { positions: Float64Array; indices: Uint32Array } | null, hoehe: number): void;
}

/** `lampe`: Es gibt einen Lichtschalter. */
export function createPreview(host: HTMLElement, lampe = false): Preview | null {
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // die Kamera ändert keinen Schatten: nur neu rechnen, wenn sich Form oder Licht ändern
  const schattenNeu = () => { renderer.shadowMap.needsUpdate = true; };
  const canvas = renderer.domElement;
  canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.className = 'view3d-canvas';
  canvas.setAttribute('aria-describedby', 'view3d-help');
  host.prepend(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const ambient = new AmbientLight('#fff4e0', 0.15); scene.add(ambient);
  const sun = new DirectionalLight('#fff1dc', 1.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);
  const ground = new ThreeMesh(new PlaneGeometry(1000, 1000), new ShadowMaterial({ opacity: 0.22, color: '#2a2420' }));
  ground.receiveShadow = true; ground.position.z = -0.01; scene.add(ground);

  // Lampenlicht: Strahler nach oben (mit Schatten) und ein schwaches Rundlicht für das, was durch den Schirm dringt.
  let farbe = '#ffb46b';
  const lamp = new PointLight(farbe, 0), glow = new PointLight(farbe, 0); // lamp: an der LED, wirft Schatten durch die Öffnungen
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.camera.far = 3000; lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.4;
  const surface = new MeshStandardMaterial({ color: '#8a7564', roughness: 0.9 });
  const table = new ThreeMesh(new PlaneGeometry(4000, 4000), surface), wall = new ThreeMesh(new PlaneGeometry(4000, 4000), surface);
  table.position.z = -0.02; table.receiveShadow = true; wall.receiveShadow = true; wall.rotation.x = Math.PI / 2; // nur von vorn sichtbar
  const lit = [lamp, glow];
  [...lit, table, wall].forEach((o) => { o.visible = false; }); scene.add(lamp, glow, table, wall);
  let an = false;

  // Farben rechnet die Grafikkarte: Umfärben braucht kein neues Netz, Bandgrenzen sind auf den Bildpunkt genau.
  const farbe4 = Array.from({ length: 4 }, () => new Color());
  const farbUniforms = { uF: { value: farbe4 }, uN: { value: 1 }, uG: { value: [1e6, 1e6, 1e6] }, uVerlauf: { value: false }, uLampe: { value: false }, uAmber: { value: AMBER }, uRot: { value: RED } };
  let altesNetz: Zeichennetz | null = null;
  const mat = new MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: 0, shadowSide: DoubleSide }); // beide Wandseiten werfen Schatten, sonst sickert Lampenlicht durch enge Falten
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, farbUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOver;\nattribute float aDurch;\nattribute float aRelief;\nvarying float vRelief;\nvarying float vOver;\nvarying float vDurch;\nvarying vec3 vPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOver = aOver; vDurch = aDurch; vRelief = aRelief; vPos = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uF[4];\nuniform int uN;\nuniform float uG[3];\nuniform bool uVerlauf;\nuniform bool uLampe;\nuniform vec3 uAmber;\nuniform vec3 uRot;\nvarying float vRelief;\nvarying float vOver;\nvarying float vDurch;\nvarying vec3 vPos;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vDurch;')
      // Fast seitlich gesehene Flächen sind schmaler als ein Bildpunkt: Lampenlicht würde dort als Pünktchenkette aufblitzen.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (uLampe) { float rand = smoothstep(0.0, 0.25, dot(normal, geometryViewDir)); reflectedLight.directDiffuse *= rand; reflectedLight.directSpecular *= rand; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 ton = uF[0];
if (vOver > 0.5) ton = vOver > 1.5 ? uRot : uAmber;
else if (uVerlauf) { float x = clamp(vRelief, 0.0, 1.0) * float(uN - 1); ton = mix(mix(mix(uF[0], uF[1], clamp(x, 0.0, 1.0)), uF[2], clamp(x - 1.0, 0.0, 1.0)), uF[3], clamp(x - 2.0, 0.0, 1.0)); }
else { if (vPos.z >= uG[0]) ton = uF[1]; if (vPos.z >= uG[1]) ton = uF[2]; if (vPos.z >= uG[2]) ton = uF[3]; }
diffuseColor.rgb *= ton;
if (vOver > 0.5) { float s = step(0.5, fract((vPos.z + vPos.x * 0.7 + vPos.y * 0.7) / 3.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.14, 0.13), s * 0.6); }`);
  };
  let obj: ThreeMesh | null = null;
  const stand = new ThreeMesh(new BufferGeometry(), new MeshStandardMaterial({ color: '#d9d2c5', roughness: 0.6, flatShading: true, shadowSide: DoubleSide })); // sonst leuchtet ein Lichtring unter dem dichten Sockel
  stand.castShadow = true; stand.receiveShadow = true; stand.visible = false; scene.add(stand);
  let standH = 0, glanz = 0.5;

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
  // Miniatur: Die Lampe füllt den Rahmen, egal wie nah die große Ansicht steht. Gemessen am Rotationskörper, damit sie beim Drehen nicht pumpt.
  let klein = false, umriss: [z: number, r: number][] = [];
  const RAND = 0.88, ecke = new Vector3();
  function einpassen(cam: PerspectiveCamera | OrthographicCamera): void {
    cam.updateMatrixWorld();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [z, r] of umriss) for (let i = 0; i < 24; i++) {
      ecke.set(r * Math.cos((Math.PI * i) / 12), r * Math.sin((Math.PI * i) / 12), z).project(cam);
      x0 = Math.min(x0, ecke.x); x1 = Math.max(x1, ecke.x); y0 = Math.min(y0, ecke.y); y1 = Math.max(y1, ecke.y);
    }
    const f = (2 * RAND) / Math.max(x1 - x0, y1 - y0);
    cam.projectionMatrix.premultiply(new Matrix4().set(f, 0, 0, (-f * (x0 + x1)) / 2, 0, f, 0, (-f * (y0 + y1)) / 2, 0, 0, 1, 0, 0, 0, 0, 1));
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  // Mehrere Änderungen in einem Bild ergeben ein Rendern.
  let geplant = 0;
  function render(): void { geplant ||= requestAnimationFrame(zeichnen); }
  function zeichnen(): void {
    cancelAnimationFrame(geplant); geplant = 0;
    sun.position.copy(controls.target).add(new Vector3(0.6, -0.5, 1.4).multiplyScalar(size));
    sun.target.position.copy(controls.target);
    const e = size * 0.9; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: size * 6 }); sun.shadow.camera.updateProjectionMatrix();
    stand.visible = standH > 0 && !flat; // von vorn zählt nur die Zeichnung
    const auflage = stand.visible ? -standH : 0;
    ground.position.z = auflage - 0.01; ground.visible = !an;
    table.visible = wall.visible = an;
    table.position.z = auflage - 0.02;
    lamp.position.set(0, 0, stand.visible ? 6 : H * 0.15); lamp.intensity = size * size * 3;
    glow.position.set(0, 0, H * 0.6); glow.intensity = size * size * 1.8 * glanz;
    const cam = flat ? ortho : camera;
    // Die Rückwand wandert mit der Kamera, sonst sieht man beim Drehen an der Bühne vorbei auf die Seite dahinter.
    const w = flat ? 0 : Math.atan2(camera.position.y, camera.position.x) - Math.atan2(START.y, START.x);
    wall.position.set(-Math.sin(w) * size * 1.2, Math.cos(w) * size * 1.2, 0); wall.rotation.set(Math.PI / 2, w, 0);
    if (klein && umriss.length) einpassen(cam);
    renderer.render(scene, cam);
    if (klein) cam.updateProjectionMatrix();
  }
  function licht(on: boolean): void {
    an = on; farbUniforms.uLampe.value = on; lit.forEach((o) => { o.visible = on; });
    sun.intensity = on ? 0.08 : 1.4; sun.castShadow = !on; // bei Licht an wirft nur die LED Schatten
    ambient.intensity = on ? 0.05 : 0.15; scene.environmentIntensity = on ? 0.08 : 0.6;
    mat.emissive.set(on ? farbe : '#000000'); mat.emissiveIntensity = 0.45 * glanz;
    schattenNeu(); render();
  }
  /** Licht an und aus braucht andere Grafikprogramme. Im Hintergrund vorbereiten, damit der Schalter sofort reagiert. */
  function vorwaermen(): void {
    const mit = (on: boolean, f: () => void) => { const war = an; licht(on); f(); licht(war); };
    let fertig: Promise<unknown> = Promise.resolve();
    mit(!an, () => { fertig = renderer.compileAsync(scene, camera); });
    void fertig.then(() => { mit(!an, zeichnen); zeichnen(); }); // Schatten einmal rechnen; im selben Zug zurück, also unsichtbar
  }
  const blickhoehe = () => (H - standH) / 2; // Mitte von Schirm plus Sockel: die Lampe steht mittig in der Vorschau
  function fit(): void {
    const d = size * (standH ? 4.6 : 2.9);
    controls.target.set(0, 0, blickhoehe());
    camera.position.copy(controls.target).addScaledVector(START, d);
    controls.minDistance = size * 1.2; controls.maxDistance = size * 8;
    controls.update(); render();
  }
  function resize(): void {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    // So scharf wie der Bildschirm (höchstens 3-fach), aber nie mehr als 2,5 Millionen Bildpunkte.
    renderer.setPixelRatio(Math.min(devicePixelRatio, 3, Math.max(1, Math.sqrt(2.5e6 / (w * h)))));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); zeichnen(); // sofort: setSize leert die Fläche
  }
  new ResizeObserver(resize).observe(host);

  function rotate(dA: number, dP = 0): void {
    if (flat) { if (obj) obj.rotation.z += dA; schattenNeu(); return render(); }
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
  const resetView = () => { if (obj) obj.rotation.z = 0; schattenNeu(); fit(); };
  canvas.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Tastenkürzel des Browsers (Zoom, Zurück)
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
    lichtfarbe(hex) {
      farbe = hex; lamp.color.set(hex); glow.color.set(hex);
      if (an) mat.emissive.set(hex);
      render();
    },
    wand(durchlass, klar) {
      glanz = durchlass;
      if (mat.transparent !== klar) { mat.transparent = klar; mat.opacity = klar ? 0.6 : 1; mat.needsUpdate = true; }
      mat.emissiveIntensity = 0.45 * glanz;
      render();
    },
    base(netz, hoehe) {
      standH = netz ? hoehe : 0;
      if (netz) {
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(Float32Array.from(netz.positions), 3));
        g.setIndex(new BufferAttribute(netz.indices, 1));
        g.computeVertexNormals(); // der Schatten braucht Richtungen, auch bei flacher Beleuchtung
        stand.geometry.dispose(); stand.geometry = g; stand.position.z = -hoehe;
      }
      schattenNeu();
      render();
    },
    light: licht,
    mini(on) { klein = on; render(); },
    front(f) {
      // Beim Ziehen ruft der Editor das bei jeder Bewegung auf: ohne Änderung nicht neu rendern.
      const key = JSON.stringify(f);
      if (key === lastFront) return;
      lastFront = key;
      flat = !!f; controls.enabled = !f; canvas.style.touchAction = f ? 'pan-y' : 'none';
      if (f) { Object.assign(ortho, { left: -f.cx, right: f.W - f.cx, top: f.base, bottom: f.base - f.Ht }); ortho.updateProjectionMatrix(); }
      schattenNeu(); render();
    },
    update(netz, label, color, verlauf = false, grenzen) {
      const bands = (Array.isArray(color) ? color : [color]).slice(0, 4), n = bands.length;
      bands.forEach((c, i) => farbe4[i]!.set(c));
      farbUniforms.uN.value = n; farbUniforms.uVerlauf.value = verlauf && !!netz.relief && n > 1;
      farbUniforms.uG.value = [1, 2, 3].map((i) => (i >= n ? 1e6 : grenzen?.length === n - 1 ? grenzen[i - 1]! : (netz.H * i) / n));
      canvas.setAttribute('aria-label', label);
      if (netz === altesNetz) { render(); return { flagged: netz.flagged }; } // nur neue Farben: das Netz bleibt auf der Grafikkarte
      altesNetz = netz;
      const g = new BufferGeometry(), punkte = netz.pos.length / 3;
      g.setAttribute('position', new BufferAttribute(netz.pos, 3));
      g.setAttribute('normal', new BufferAttribute(netz.normal, 3));
      g.setAttribute('aOver', new BufferAttribute(netz.over, 1));
      g.setAttribute('aDurch', new BufferAttribute(netz.durch ?? new Float32Array(punkte).fill(1), 1));
      g.setAttribute('aRelief', new BufferAttribute(netz.relief ?? new Float32Array(punkte), 1));
      g.setIndex(new BufferAttribute(netz.index, 1));
      if (obj) { obj.geometry.dispose(); obj.geometry = g; }
      else { obj = new ThreeMesh(g, mat); obj.castShadow = true; obj.receiveShadow = true; scene.add(obj); }
      schattenNeu();
      const newH = netz.H, newSize = netz.size;
      umriss = Array.from({ length: 13 }, (_, i) => [(netz.H * i) / 12, 0]);
      for (let v = 0; v < netz.pos.length; v += 3) { const u = umriss[Math.round((netz.pos[v + 2]! / netz.H) * 12)], r = Math.hypot(netz.pos[v]!, netz.pos[v + 1]!); if (u && r > u[1]) u[1] = r; }
      if (standH) umriss.push([-standH, umriss[0]![1]]);
      const resized = first || Math.abs(newSize - size) / size > 0.02 || Math.abs(newH - H) > 0.5;
      const scale = newSize / size; H = newH; size = newSize;
      if (first) { first = false; resize(); fit(); if (lampe) setTimeout(vorwaermen, 300); }
      else if (resized) {
        const off = camera.position.clone().sub(controls.target).multiplyScalar(scale);
        controls.target.set(0, 0, blickhoehe()); camera.position.copy(controls.target).add(off);
        controls.minDistance = size * 1.2; controls.maxDistance = size * 8; controls.update(); render();
      } else render();
      return { flagged: netz.flagged };
    },
  };
}
