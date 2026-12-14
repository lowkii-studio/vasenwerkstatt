// Profil-Editor an der Silhouette (Plan 3.9): Freihand zeichnen (Maus, Stift, Finger), Punkte ziehen,
// auf die Linie drücken = Punkt einfügen, Pfeiltasten, Entf. Alle Wege arbeiten auf derselben Punktliste.
import iconHand from '@phosphor-icons/core/assets/light/hand-pointing-light.svg?raw';
import iconTwist from '@phosphor-icons/core/assets/light/arrows-left-right-light.svg?raw';
import iconPen from '@phosphor-icons/core/assets/light/pencil-simple-light.svg?raw';
import iconX from '@phosphor-icons/core/assets/light/x-light.svg?raw';
import iconCube from '@phosphor-icons/core/assets/light/cube-light.svg?raw';
import iconSplit from '@phosphor-icons/core/assets/light/square-split-horizontal-light.svg?raw';
import iconCurve from '@phosphor-icons/core/assets/light/bezier-curve-light.svg?raw';
import { OVERHANG_SUPPORT_DEG, POT_BOTTOM_RATIO, PROFILE_DT_MIN, PROFILE_POINTS_MAX, R_MAX, R_MIN } from '../domain/constants';
import { twistAt } from '../domain/contour';
import { evalPattern } from '../domain/pattern';
import { freeZone } from '../domain/overhang-zone';
import { floorThickness, patternCount, wallThickness, type VaseParams } from '../domain/params';
import { insertPointOnCurve, makeProfile, type ProfilePoint } from '../domain/profile';
import { potSpec } from '../domain/purposes';
import { strokeToProfile, type StrokeSample } from '../domain/sketch';

export interface EditorApi {
  params(): VaseParams;
  /** Aktiver Innentopf (falls Zweck „Pflanze im Topf“ oder „Orchidee im Topf“), sonst null. */
  pot?(): { potMm: number; purposeId: string } | null;
  /** Neues Profil übernehmen. `drag`: Zwischenschritt beim Ziehen (kein eigener Undo-Schritt, Prüfungen verzögert). */
  set(profile: ProfilePoint[], o: { record: boolean; structural: boolean; drag?: boolean }): boolean;
  setTwist(deg: number, o: { record: boolean; drag?: boolean }): boolean;
  mark(): void;
  say(msg: string): void;
  /** Zeichenmodus beendet (Übernehmen oder anderes Werkzeug): jetzt darf automatisch korrigiert werden. */
  drawEnd(): void;
  /** Maße der Zeichenfläche in mm und gewählte Ansicht, damit die 3D-Hälfte deckungsgleich liegt. */
  view(frame: Frame, view: View): void;
}

const icon = (s: string) => `<span class="icon" aria-hidden="true">${s}</span>`;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const OVERHANG_SLOPE = 1; // tan 45°

export type View = '3d' | 'split' | 'draw';
const VIEWS: { id: View; name: string; svg: string }[] = [
  { id: 'draw', name: 'Nur Zeichnung', svg: iconCurve }, { id: 'split', name: 'Geteilt: links 3D, rechts Zeichnung', svg: iconSplit }, { id: '3d', name: 'Nur 3D-Modell', svg: iconCube },
];

export interface Frame { W: number; Ht: number; cx: number; base: number; H: number }

/** `aspect` = Breite/Höhe des Fensters: der Rahmen in mm wird passend aufgefüllt, das Fenster bleibt immer gleich groß. */
function frameOf(p: VaseParams, aspect: number, half = false): Frame {
  const maxR = makeProfile(p.profile).maxR;
  const Rv = Math.max(maxR * 1.5, p.H * 0.5, 50);
  const left = 34, padTop = 14, bottom = 28;
  let W = left + (half ? 1 : 2) * Rv + 14, Ht = padTop + p.H + bottom, cx = left + (half ? 0 : Rv), base = padTop + p.H;
  if (aspect > W / Ht) { const add = Ht * aspect - W; W += add; cx += add / 2; }
  else if (aspect > 0) { const add = W / aspect - Ht; Ht += add; base += add / 2; }
  return { W, Ht, cx, base, H: p.H };
}

export function createEditor(host: HTMLElement, api: EditorApi, toolbar: HTMLElement) {
  toolbar.innerHTML = `
    <button type="button" class="seg-btn tool" data-tool="grab" aria-pressed="true" aria-describedby="help-grab">${icon(iconHand)}Anfassen</button>
    <button type="button" class="seg-btn tool" data-tool="twist" aria-pressed="false" aria-describedby="help-twist">${icon(iconTwist)}Drehen</button>
    <button type="button" class="seg-btn tool" data-tool="draw" aria-pressed="false" aria-describedby="help-draw">${icon(iconPen)}Zeichnen</button>
    <span id="help-grab" hidden>Punkte der Profillinie ziehen oder mit den Pfeiltasten verschieben. Die Punkte folgen von oben nach unten.</span>
    <span id="help-twist" hidden>Auf der Vase nach links oder rechts ziehen, um das Muster zu drehen. Ohne Ziehen: Regler Drehung in Schritt 4.</span>
    <span id="help-draw" hidden>Die Form frei zeichnen, mit Maus, Stift oder Finger. Ohne Zeichnen: Vorlage wählen oder Punkte verschieben.</span>
  `;
  host.innerHTML = `
<div class="guide" tabindex="0" role="group" aria-labelledby="guide-text"><p id="guide-text"></p></div>
<label class="smooth" hidden>Glättung <span class="smooth-ends"><span>genau</span><input type="range" min="0.5" max="4" step="0.5" value="2"><span>ruhig</span></span></label>
<figure class="stage-fig editor-fig" data-mode="grab" data-view="split" role="group" aria-label="Profil der Vase" aria-describedby="live editor-hint">
  <svg class="drawing" aria-hidden="true" focusable="false">
    <clipPath id="half-clip"><rect class="half-rect"/></clipPath>
    <line class="axis"/><line class="base-line"/>
    <g class="shape"><path class="vase-fill"/><g class="hatch"></g><path class="meridian"/><path class="vase-line"/></g>
    <path class="over-line"/>
    <path class="guide-zone"/>
    <path class="pot-sketch"/>
    <g class="hover-caliper" hidden><line class="cal-line"/><line class="cal-l"/><line class="cal-r"/></g>
    <path class="hit-line hit-r"/><path class="hit-line hit-l"/>
    <g class="dim"><line class="dim-v"/><line class="dim-vt"/><line class="dim-vb"/><line class="dim-h2"/><line class="dim-hl"/><line class="dim-hr"/></g>
    <path class="ink"/>
  </svg>
  <span class="dim-label dim-h"></span><span class="dim-label dim-w"></span><span class="dim-label twist-label"></span><span class="dim-label guide-label" hidden>ohne Stützen</span><span class="dim-label support-label" hidden></span><span class="dim-label pot-label" hidden></span><span class="dim-label hover-dim" hidden></span>
  <div class="handles"></div>
  <div class="draw-prompt" aria-hidden="true"><strong>Hier zeichnen</strong><span>Beginne unten am Boden und ziehe die Linie nach oben bis zum Rand. Eine Seite genügt, sie wird um die Mittelachse gedreht.</span></div>
  <span class="ghost" aria-hidden="true" hidden><span class="plus">+</span></span>
  <button type="button" class="chip-del" hidden>${icon(iconX)}</button>
</figure>
<div class="loupe" aria-hidden="true" hidden><span class="loupe-text"></span><div class="loupe-glass"></div></div>
<div class="stage-bar">
  <div class="seg-group views" role="group" aria-label="Ansicht">${VIEWS.map((v) => `<button type="button" class="seg-btn" data-view="${v.id}" aria-pressed="${v.id === 'split'}" aria-label="${v.name}" title="${v.name}">${icon(v.svg)}</button>`).join('')}</div>
</div>
<div class="draw-actions" hidden><button type="button" class="btn btn-primary" data-draw="done">Übernehmen</button><button type="button" class="btn" data-draw="again">Neu zeichnen</button></div>
<p class="editor-hint" id="editor-hint"></p>
<p class="sr-only point-live" aria-live="polite"></p>
<p class="sr-only" id="handle-help">Pfeil hoch und runter ändert die Höhe, Pfeil links und rechts die Breite. Mit Umschalt in größeren Schritten. Entf entfernt den Punkt, Plus fügt darüber einen neuen Punkt ein.</p>`;

  const svg = host.querySelector<SVGSVGElement>('svg.drawing')!;
  const fig = host.querySelector<HTMLElement>('.editor-fig')!;
  const handlesEl = host.querySelector<HTMLElement>('.handles')!;
  const q = <T extends Element>(s: string) => host.querySelector<T>(s)!;
  const smooth = q<HTMLInputElement>('.smooth input');
  const ghost = q<HTMLElement>('.ghost');
  const chip = q<HTMLButtonElement>('.chip-del');
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let hoverIdx = -1, ghostT: number | null = null, hideTimer: ReturnType<typeof setTimeout> | undefined;
  let mode: 'grab' | 'draw' | 'twist' = 'grab';
  let selected = -1;
  // Sehr schmal (200 % Zoom am Handy): beim Zeichnen nur die rechte Hälfte, sonst wird die Fläche winzig.
  const half = () => mode === 'draw' && fig.clientWidth < 260;
  let drawWidth = 0;
  // Unten bleibt ein Streifen für Knöpfe und Legende frei, damit sie keine Ziehpunkte verdecken.
  const frame = (p: VaseParams): Frame => {
    const w = fig.clientWidth, h = fig.clientHeight;
    const STRIP = w < 420 ? 115 : 60; // schmal: Legende steht über den Knöpfen
    if (h <= STRIP || mode === 'draw') return frameOf(p, w / h, half()); // beim Zeichnen sind die Knöpfe ausgeblendet
    const f = frameOf(p, w / (h - STRIP));
    return { ...f, Ht: (f.Ht * h) / (h - STRIP) };
  };
  let view: View = 'split', viewBeforeDraw: View = 'split';
  let locked: Frame | null = null;
  let drag: { i: number } | null = null;
  let stroke: StrokeSample[] | null = null;
  // Zeichenmodus: leere Fläche; der Strich wird live geglättet, bis man „Übernehmen“ wählt.
  let blank = false, drawFrame: Frame | null = null, lastSamples: StrokeSample[] | null = null, drawMarked = false;
  let keyBurst: ReturnType<typeof setTimeout> | undefined;

  const world = (e: { clientX: number; clientY: number }) => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM()!.inverse());
  };
  const set = (el: Element, a: Record<string, string | number>) => { for (const k in a) el.setAttribute(k, String(a[k])); };
  const pct = (v: number, tot: number) => `${((v / tot) * 100).toFixed(2)}%`;

  // ---------- Darstellung (ändert vorhandene Elemente, damit Ziehen und Fokus nicht abreißen) ----------
  function render(): void {
    const p = api.params();
    const f = locked ?? frame(p);
    const prof = makeProfile(p.profile);
    const maxR = prof.maxR;
    fig.style.setProperty('--ar', `${f.W.toFixed(2)} / ${f.Ht.toFixed(2)}`);
    fig.style.setProperty('--w-mm', f.W.toFixed(2)); fig.style.setProperty('--h-mm', f.Ht.toFixed(2));
    fig.style.setProperty('--ar-num', (f.W / f.Ht).toFixed(4));
    set(svg, { viewBox: `0 0 ${f.W.toFixed(2)} ${f.Ht.toFixed(2)}` });
    set(q('.axis'), { x1: f.cx, y1: f.base + 6, x2: f.cx, y2: f.base - f.H - 10 });
    set(q('.half-rect'), { x: f.cx, y: 0, width: f.W - f.cx, height: f.Ht });
    fig.style.setProperty('--cx', pct(f.cx, f.W));
    api.view(f, view);
    const Rv = Math.max(maxR * 1.5, f.H * 0.5, 50);
    set(q('.base-line'), { x1: f.cx - Rv, y1: f.base, x2: f.cx + Rv, y2: f.base });
    const n = 80, right: string[] = [], lft: string[] = [], over: string[] = [];
    let run = false, steepAt: { r: number; y: number; deg: number } | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, { r, dr } = prof.eval(t), y = f.base - t * f.H;
      right.push(`${(f.cx + r).toFixed(2)},${y.toFixed(2)}`); lft.push(`${(f.cx - r).toFixed(2)},${y.toFixed(2)}`);
      const steep = Math.abs(dr / f.H) > OVERHANG_SLOPE && t * f.H > p.chamfer;
      if (steep) { const deg = (Math.atan(Math.abs(dr / f.H)) * 180) / Math.PI; if (!steepAt || deg > steepAt.deg) steepAt = { r, y, deg }; }
      if (steep) { over.push(`${run ? 'L' : 'M'}${(f.cx + r).toFixed(2)},${y.toFixed(2)}`); run = true; } else run = false;
    }
    const outline = `M${right.join(' L')} L${[...lft].reverse().join(' L')} Z`;
    q('.vase-fill').setAttribute('d', outline); q('.vase-line').setAttribute('d', outline);
    q('.over-line').setAttribute('d', over.join(' '));
    q('.hit-r').setAttribute('d', `M${right.join(' L')}`); q('.hit-l').setAttribute('d', `M${lft.join(' L')}`);
    const wall = Math.max(p.walls * 0.42, 2);
    q('.hatch').innerHTML = right.filter((_, i) => i % 4 === 0 && i > 0 && i < n).map((s) => {
      const [x, y] = s.split(',').map(Number) as [number, number];
      return `<line x1="${x}" y1="${y}" x2="${(x - wall - 1.5).toFixed(2)}" y2="${(y + 2.5).toFixed(2)}"/>`;
    }).join('');
    const dimX = f.cx - Rv - 12, dimY = f.base + 12;
    set(q('.dim-v'), { x1: dimX, y1: f.base, x2: dimX, y2: f.base - f.H });
    set(q('.dim-vt'), { x1: dimX - 3, y1: f.base - f.H, x2: dimX + 3, y2: f.base - f.H });
    set(q('.dim-vb'), { x1: dimX - 3, y1: f.base, x2: dimX + 3, y2: f.base });
    set(q('.dim-h2'), { x1: f.cx - maxR, y1: dimY, x2: f.cx + maxR, y2: dimY });
    set(q('.dim-hl'), { x1: f.cx - maxR, y1: dimY - 3, x2: f.cx - maxR, y2: dimY + 3 });
    set(q('.dim-hr'), { x1: f.cx + maxR, y1: dimY - 3, x2: f.cx + maxR, y2: dimY + 3 });
    const lh = q<HTMLElement>('.dim-h'), lw = q<HTMLElement>('.dim-w');
    lh.textContent = `${Math.round(p.H)} mm`; lh.style.left = pct(dimX, f.W); lh.style.top = pct(f.base - f.H / 2, f.Ht);
    lw.textContent = `${Math.round(2 * maxR)} mm`; lw.style.left = pct(f.cx, f.W); lw.style.top = pct(dimY + 3, f.Ht);

    // Tuschelinien der Wand: zeigen Muster und Drehung (Blick von vorn, nur die sichtbare Hälfte)
    const cnt = patternCount(p.pattern), lines = cnt === 1 ? 12 : Math.min(cnt, 16), segs: string[] = [];
    for (let j = 0; j < lines; j++) {
      const psi = (2 * Math.PI * j) / lines, rho = evalPattern(p.pattern, psi).rho;
      let on = false;
      for (let i = 0; i <= 60; i++) {
        const t = i / 60, th = psi + twistAt(p, t), vis = Math.sin(th) < 0;
        if (!vis) { on = false; continue; }
        const x = f.cx + prof.eval(t).r * rho * Math.cos(th), y = f.base - t * f.H;
        segs.push(`${on ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`); on = true;
      }
    }
    q('.meridian').setAttribute('d', segs.join(' '));
    // Hilfsbereich beim Ziehen: grün = ohne Stützen. Gestrichelt begrenzt durch 45° zu den Nachbarpunkten.
    const gi = drag ? drag.i : keyBurst !== undefined ? selected : -1, zone = q<SVGPathElement>('.guide-zone'), gl = q<HTMLElement>('.guide-label');
    if (gi > 0 && gi < p.profile.length && mode === 'grab') {
      const a = p.profile[gi - 1]!, nx = p.profile[gi + 1];
      const poly = freeZone([a.r, a.t * f.H], nx ? [nx.r, nx.t * f.H] : null, f.H, R_MIN, R_MAX);
      if (poly.length >= 3) {
        zone.setAttribute('d', `M${poly.map(([r, z]) => `${(f.cx + r).toFixed(2)},${(f.base - z).toFixed(2)}`).join(' L')} Z`); zone.style.display = 'block';
        const cr = poly.reduce((u, [r]) => u + r, 0) / poly.length, cz = poly.reduce((u, [, z]) => u + z, 0) / poly.length;
        gl.hidden = false; gl.style.left = pct(f.cx + cr, f.W); gl.style.top = pct(f.base - cz, f.Ht);
      } else { zone.style.display = 'none'; gl.hidden = true; }
    } else { zone.style.display = 'none'; gl.hidden = true; }
    // Hinweis an der steilen Stelle: Grenzbereich (45–55°) oder Stützen nötig (über 55°)
    const sl = q<HTMLElement>('.support-label');
    if (steepAt) {
      const deg = Math.round(steepAt.deg), need = steepAt.deg > OVERHANG_SUPPORT_DEG;
      sl.hidden = false; sl.dataset.level = need ? 'bad' : 'warn';
      sl.textContent = need ? `${deg}°: Stützen nötig` : `${deg}°: Grenzbereich, volle Kühlung`;
      // Nie über den rechten Rand hinaus (Festbreitenschrift: ch passt genau).
      sl.style.left = `min(${pct(f.cx + steepAt.r + 4, f.W)}, calc(100% - ${sl.textContent.length + 2}ch))`; sl.style.top = pct(steepAt.y, f.Ht);
    } else sl.hidden = true;
    const tl = q<HTMLElement>('.twist-label');
    tl.textContent = `Drehung ${Math.round(p.twistDeg)}°`; tl.style.left = pct(f.cx, f.W); tl.style.top = '3%';
    tl.hidden = p.twistDeg === 0 && mode !== 'twist';

    // Innentopf-Skizze (bei „Pflanze im Topf“ oder „Orchidee im Topf“)
    const potInfo = api.pot?.() ?? null;
    const potEl = q<SVGPathElement>('.pot-sketch'), potLab = q<HTMLElement>('.pot-label');
    if (potInfo && mode !== 'draw') {
      const { bottomGapMm, potH } = potSpec(potInfo.purposeId, potInfo.potMm);
      const zBot = floorThickness(p) + bottomGapMm, zTop = zBot + potH;
      const rBot = (potInfo.potMm * POT_BOTTOM_RATIO) / 2, rTop = potInfo.potMm / 2;
      const yBot = f.base - zBot, yTop = f.base - zTop;
      potEl.setAttribute('d', `M${(f.cx - rTop).toFixed(2)},${yTop.toFixed(2)} L${(f.cx + rTop).toFixed(2)},${yTop.toFixed(2)} L${(f.cx + rBot).toFixed(2)},${yBot.toFixed(2)} L${(f.cx - rBot).toFixed(2)},${yBot.toFixed(2)} Z`);
      potEl.style.display = 'block';
      potLab.hidden = false;
      potLab.textContent = `Topf ${r1(potInfo.potMm / 10)} cm`;
      potLab.style.left = pct(view === 'split' ? f.cx + rTop * 0.55 : f.cx, f.W);
      potLab.style.top = pct(yTop, f.Ht);
    } else {
      potEl.setAttribute('d', '');
      potEl.style.display = 'none';
      potLab.hidden = true;
    }

    // Griffpunkte als echte Schaltflächen (Tastatur, Screenreader, ≥ 48 px Trefferfläche)
    const pts = p.profile;
    while (handlesEl.children.length < pts.length) addHandle(handlesEl.children.length);
    while (handlesEl.children.length > pts.length) handlesEl.firstElementChild!.remove();
    if (selected >= pts.length) selected = pts.length - 1;
    pts.forEach((pt, i) => {
      const h = handle(i)!;
      h.style.left = pct(f.cx + pt.r, f.W); h.style.top = pct(f.base - pt.t * f.H, f.Ht);
      const where = i === 0 ? ', Boden' : i === pts.length - 1 ? ', Rand' : '';
      h.setAttribute('aria-label', `Punkt ${i + 1} von ${pts.length}${where}: Höhe ${r1(pt.t * p.H)} mm, Breite ${r1(pt.r * 2)} mm.${verdict(p, prof, i)}`);
      h.tabIndex = mode === 'grab' ? 0 : -1;
      h.classList.toggle('selected', i === selected);
      h.setAttribute('aria-pressed', String(i === selected));
    });
    updateChip();
    queueLoupe();
  }

  // Lupe wie bei der Textauswahl am Handy: Der Finger verdeckt den Punkt und die Zonen, also zeigt sie beides darüber.
  const loupe = q<HTMLElement>('.loupe');
  let finger: { x: number; y: number } | null = null;
  const track = (e: PointerEvent) => { finger = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null; };
  // Höchstens einmal je Bild zeichnen, auch wenn mehrere Fingerbewegungen eintreffen.
  let loupeFrame = 0, beside: boolean | null = null;
  const queueLoupe = () => { loupeFrame ||= requestAnimationFrame(() => { loupeFrame = 0; drawLoupe(); }); };
  function drawLoupe(): void {
    loupe.hidden = !(finger && drag);
    if (!finger || !drag) return;
    const f = locked!, pt = api.params().profile[drag.i]!, glass = q<HTMLElement>('.loupe-glass');
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute('class', 'loupe-svg');
    const span = glass.clientWidth / ((svg.getBoundingClientRect().width / f.W) * 1.3);
    copy.setAttribute('viewBox', `${f.cx + pt.r - span / 2} ${f.base - pt.t * f.H - span / 2} ${span} ${span}`);
    glass.replaceChildren(copy);
    const sl = q<HTMLElement>('.support-label');
    const text = q<HTMLElement>('.loupe-text');
    text.textContent = sl.hidden ? 'ohne Stützen' : sl.textContent;
    text.dataset.level = sl.hidden ? 'ok' : sl.dataset.level!;
    const w = loupe.offsetWidth, h = loupe.offsetHeight, gap = 48, room = 48; // h = nur das Glas, room = Platz für den Text darüber
    let x = finger.x - w / 2, y = finger.y - h - gap;
    beside ??= y < room; // einmal je Zug entscheiden, sonst springt sie an der Grenze hin und her
    if (beside) { y = finger.y - h / 2; x = finger.x > innerWidth / 2 ? finger.x - w - gap : finger.x + gap; } // oben kein Platz: daneben
    loupe.style.left = `${clamp(x, 4, innerWidth - w - 4)}px`; loupe.style.top = `${Math.max(room, y)}px`;
  }

  /** Steilheit neben einem Punkt als Satz, für alle, die Farbe und Schraffur nicht sehen. */
  function verdict(p: VaseParams, prof: ReturnType<typeof makeProfile>, i: number): string {
    const from = p.profile[Math.max(0, i - 1)]!.t, to = p.profile[Math.min(p.profile.length - 1, i + 1)]!.t;
    let slope = 0;
    for (let k = 0; k <= 20; k++) { const t = from + ((to - from) * k) / 20; if (t * p.H > p.chamfer) slope = Math.max(slope, Math.abs(prof.eval(t).dr / p.H)); }
    const deg = Math.round((Math.atan(slope) * 180) / Math.PI);
    if (deg > OVERHANG_SUPPORT_DEG) return ` Hier zu steil, ${deg} Grad: Stützen nötig. Mit den Pfeiltasten änderbar.`;
    return slope > OVERHANG_SLOPE ? ` Hier steil, ${deg} Grad: mit voller Kühlung druckbar.` : '';
  }

  function applyView(v: View): void {
    view = v; fig.dataset.view = v;
    host.querySelectorAll<HTMLElement>('button[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  }
  /** Zeichnen braucht die ganze Zeichnung: wer dabei eine andere Ansicht wählt, beendet den Zeichenmodus. */
  function setView(v: View): void {
    if (mode === 'draw' && v !== 'draw') { viewBeforeDraw = v; setMode('grab'); }
    applyView(v); render();
  }

  function setMode(m: 'grab' | 'draw' | 'twist'): void {
    const was = mode;
    mode = m; fig.dataset.mode = m; hideGhost(); hoverIdx = -1;
    // Hochformat: Die Fläche auf Zeichnung und Maß darunter kürzen, sonst bleibt unten ein toter Bereich.
    fig.style.height = fig.style.aspectRatio = '';
    const flat = frameOf(api.params(), 0, half());
    fig.classList.toggle('half', half());
    drawWidth = fig.clientWidth;
    if (m === 'draw' && (half() || fig.clientWidth / fig.clientHeight < flat.W / flat.Ht)) { fig.style.height = 'auto'; fig.style.aspectRatio = `${flat.W} / ${flat.Ht}`; }
    if (m === 'draw' && was !== 'draw') { blank = true; drawFrame = frame(api.params()); locked = drawFrame; lastSamples = null; drawMarked = false; ink.setAttribute('d', ''); viewBeforeDraw = view; applyView('draw'); }
    if (m !== 'draw' && was === 'draw') { blank = false; locked = null; drawFrame = null; lastSamples = null; ink.setAttribute('d', ''); applyView(viewBeforeDraw); queueMicrotask(() => api.drawEnd()); }
    fig.dataset.blank = String(m === 'draw' && blank);
    q<HTMLElement>('.draw-actions').hidden = !(m === 'draw' && !blank);
    toolbar.querySelectorAll<HTMLElement>('.tool').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === m)));
    q<HTMLElement>('.smooth').hidden = m !== 'draw';
    const add = canHover ? 'Fahre über die Linie, um einen Punkt zu setzen.' : 'Tippe auf die Linie, um einen Punkt zu setzen.';
    const del = canHover ? 'Über einem Punkt erscheint ×.' : 'Tippe einen Punkt an, dann erscheint ×.';
    q('#editor-hint').textContent = m === 'twist'
      ? 'Ziehe auf der Vase nach links oder rechts, um das Muster zu drehen. Die feinen Linien zeigen, wie sich die Wand verdrillt. In 5°-Schritten, mit Umschalt in 1°-Schritten.'
      : m === 'draw'
        ? 'Zeichne auf der freien Fläche die Form der Vase von unten nach oben, mit Maus, Stift oder Finger. Die Linie wird geglättet (Regler) und um die Mittelachse gedreht. Fertig? Dann „Übernehmen“.'
        : `Ziehe die Punkte. ${add} ${del} Gestrichelt: steiler als 45°.`;
    // Dieselben Texte als ein Block, den die Tab-Taste erreicht: vor den Punkten, sichtbar nur bei Fokus.
    q('#guide-text').textContent = ['Anleitung.', q('#editor-hint').textContent, ...(m === 'grab' ? [q('#handle-help').textContent] : []), 'Ziehen auf der 3D-Seite dreht die Vase. Kippen und Zoomen geht in der Ansicht „Nur 3D-Modell“.'].join(' ');
  }

  // ---------- Punkte ----------
  function addHandle(i: number): void {
    const h = document.createElement('button');
    h.type = 'button'; h.className = 'handle'; h.id = `ph-${i}`; h.setAttribute('aria-describedby', 'handle-help');
    h.innerHTML = '<span class="dot"></span>';
    h.addEventListener('pointerdown', (e) => {
      if (mode !== 'grab' || e.button > 0) return;
      e.preventDefault(); select(i); h.focus();
      beginDrag(i, h, e.pointerId);
      track(e); queueLoupe();
    });
    h.addEventListener('pointermove', (e) => { if (drag?.i === i) { track(e); moveTo(i, world(e)); queueLoupe(); } });
    const end = () => { if (drag?.i === i) endDrag(); };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    h.addEventListener('focus', () => { if (selected !== i) { selected = i; render(); } });
    h.addEventListener('keydown', (e) => keyMove(i, e));
    h.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { hoverIdx = i; hideGhost(); updateChip(); } });
    h.addEventListener('pointerleave', () => scheduleChipHide());
    h.addEventListener('dblclick', () => removeAt(i));
    handlesEl.prepend(h); // Seitenaufbau von oben nach unten: so lesen Screenreader und Tab-Taste
  }
  const handle = (i: number) => handlesEl.children[handlesEl.children.length - 1 - i] as HTMLElement | undefined;
  function select(i: number): void { selected = i; render(); }
  function beginDrag(i: number, el: HTMLElement, pointerId: number): void {
    api.mark(); locked = frame(api.params()); drag = { i };
    try { el.setPointerCapture(pointerId); } catch { /* Zeiger schon weg */ }
  }
  function endDrag(): void { beside = null; finger = null; drag = null; locked = null; api.set(api.params().profile, { record: false, structural: false }); render(); }

  function moveTo(i: number, w: { x: number; y: number }): void {
    const p = api.params(), f = locked ?? frame(p), pts = p.profile.map((x) => ({ ...x }));
    const pt = pts[i]!;
    pt.r = r1(clamp(Math.abs(w.x - f.cx), R_MIN, R_MAX));
    if (i > 0 && i < pts.length - 1) {
      const z = clamp(f.base - w.y, 0, f.H);
      pt.t = clamp(r1(z) / f.H, pts[i - 1]!.t + PROFILE_DT_MIN, pts[i + 1]!.t - PROFILE_DT_MIN);
    }
    delete pt.m; // Ziehen löscht die eingefrorene Tangente dieses Punkts
    api.set(pts, { record: false, structural: false, drag: true });
  }

  function keyMove(i: number, e: KeyboardEvent): void {
    const p = api.params(), step = e.shiftKey ? 10 : 1, pts = p.profile.map((x) => ({ ...x })), pt = pts[i]!;
    const interior = i > 0 && i < pts.length - 1;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return removeAt(i); }
    if (e.key === '+' || e.key === 'Insert') { e.preventDefault(); return insertAfter(i); }
    if (e.key === 'ArrowLeft') pt.r = clamp(pt.r - step / 2, R_MIN, R_MAX);
    else if (e.key === 'ArrowRight') pt.r = clamp(pt.r + step / 2, R_MIN, R_MAX);
    else if (interior && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const dz = (e.key === 'ArrowUp' ? step : -step) / p.H;
      pt.t = clamp(pt.t + dz, pts[i - 1]!.t + PROFILE_DT_MIN, pts[i + 1]!.t - PROFILE_DT_MIN);
    } else return;
    e.preventDefault();
    delete pt.m;
    if (!keyBurst) api.mark();
    clearTimeout(keyBurst); keyBurst = setTimeout(() => { keyBurst = undefined; render(); }, 700);
    api.set(pts, { record: false, structural: false });
    render();
    q('.point-live').textContent = handle(i)?.getAttribute('aria-label') ?? '';
  }

  function insertAfter(i: number): void {
    const p = api.params();
    if (i >= p.profile.length - 1) { api.say('Über dem Rand lässt sich kein Punkt einfügen.'); return; }
    if (p.profile.length >= PROFILE_POINTS_MAX) { api.say('Es sind höchstens 12 Punkte möglich.'); return; }
    const mid = (p.profile[i]!.t + p.profile[i + 1]!.t) / 2;
    if (!api.set(insertPointOnCurve(p.profile, mid), { record: true, structural: true })) return;
    selected = i + 1; render(); handle(selected)?.focus();
  }

  /** × am Punkt: bei Hover (Maus, Stift) oder Auswahl (Antippen, Tastatur); nie bei Boden und Rand. */
  function updateChip(): void {
    const pts = api.params().profile, i = hoverIdx >= 0 ? hoverIdx : selected;
    const ok = !drag && !stroke && i > 0 && i < pts.length - 1 && pts.length > 2 && mode === 'grab';
    chip.hidden = !ok;
    if (!ok) return;
    const h = handle(i);
    if (!h) { chip.hidden = true; return; }
    chip.style.left = h.style.left; chip.style.top = h.style.top;
    chip.setAttribute('aria-label', `Punkt ${i + 1} entfernen`);
    chip.dataset.i = String(i);
  }
  function scheduleChipHide(): void {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { hoverIdx = -1; updateChip(); }, 350);
  }
  chip.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  chip.addEventListener('pointerleave', scheduleChipHide);
  chip.addEventListener('click', () => { const i = Number(chip.dataset.i); hoverIdx = -1; removeAt(i); });

  function hideGhost(): void { ghost.hidden = true; ghostT = null; }
  function hideHoverDim(): void { q<SVGGElement>('.hover-caliper').setAttribute('hidden', ''); q<HTMLElement>('.hover-dim').hidden = true; }
  /** Vorschau „+“ auf der Linie und waagerechter Durchmesser unter dem Mauszeiger (nur Maus und Stift mit Hover). */
  figHover();
  function figHover(): void {
    fig.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || mode === 'draw' || view === '3d' || drag || stroke) { hideGhost(); return hideHoverDim(); }
      const p = api.params(), f = frame(p), w = world(e), prof = makeProfile(p.profile);
      const z = f.base - w.y;
      const cal = q<SVGGElement>('.hover-caliper'), hdim = q<HTMLElement>('.hover-dim');
      if (z >= 0 && z <= f.H) {
        const rOut = prof.eval(z / f.H).r;
        const rIn = Math.max(0, rOut - wallThickness(p));
        const x1 = view === 'split' ? f.cx : f.cx - rOut, x2 = f.cx + rOut, y = w.y;
        set(q('.cal-line'), { x1, y1: y, x2, y2: y });
        set(q('.cal-l'), { x1, y1: y - 2.5, x2: x1, y2: y + 2.5 });
        set(q('.cal-r'), { x1: x2, y1: y - 2.5, x2, y2: y + 2.5 });
        cal.removeAttribute('hidden');
        hdim.hidden = false;
        hdim.textContent = `Ø ${Math.round(2 * rOut)} mm (innen ${Math.round(2 * rIn)})`;
        hdim.style.left = pct(view === 'split' ? f.cx + rOut * 0.5 : f.cx, f.W);
        hdim.style.top = pct(y, f.Ht);
      } else hideHoverDim();

      if (mode !== 'grab' || (e.target as HTMLElement).closest('.handle, .chip-del') || p.profile.length >= PROFILE_POINTS_MAX) return hideGhost();
      const scale = svg.getBoundingClientRect().width / f.W, reach = 18 / scale;
      const rr = Math.abs(w.x - f.cx), side = w.x >= f.cx ? 1 : -1;
      let best = Infinity, bt = 0;
      for (let i = 0; i <= 200; i++) { const t = i / 200, d = Math.hypot(rr - prof.eval(t).r, w.y - (f.base - t * f.H)); if (d < best) { best = d; bt = t; } }
      const near = p.profile.some((x) => Math.abs(x.t - bt) < 0.04);
      if (best > reach || near) return hideGhost();
      ghostT = bt; ghost.hidden = false;
      ghost.style.left = pct(f.cx + side * prof.eval(bt).r, f.W); ghost.style.top = pct(f.base - bt * f.H, f.Ht);
    });
    fig.addEventListener('pointerleave', () => { hideGhost(); hideHoverDim(); });
  }

  function removeAt(i: number): void {
    const p = api.params();
    if (!(i > 0 && i < p.profile.length - 1 && p.profile.length > 2)) { api.say('Boden und Rand sind feste Punkte und lassen sich nicht entfernen.'); return; }
    api.set(p.profile.filter((_, j) => j !== i).map((x): ProfilePoint => ({ t: x.t, r: x.r })), { record: true, structural: true });
    selected = Math.max(0, i - 1); render();
    handle(selected)?.focus();
  }

  // ---------- Linie anfassen (Punkt einfügen) ----------
  function onLineDown(e: PointerEvent): void {
    if (mode !== 'grab' || e.button > 0) return;
    e.preventDefault();
    const p = api.params(), f = frame(p), w = world(e);
    const t = ghostT ?? clamp((f.base - w.y) / f.H, 0, 1);
    hideGhost();
    const pts = p.profile;
    let idx = pts.findIndex((x) => Math.abs(x.t - t) < PROFILE_DT_MIN);
    if (idx < 0) {
      if (pts.length >= PROFILE_POINTS_MAX) { api.say('Es sind höchstens 12 Punkte möglich.'); return; }
      api.mark();
      const ok = api.set(insertPointOnCurve(pts, t), { record: false, structural: true });
      if (!ok) return;
      idx = api.params().profile.findIndex((x) => Math.abs(x.t - t) < 1e-9);
      render();
    } else api.mark();
    selected = idx; render();
    const h = handle(idx)!;
    h.focus(); locked = f; drag = { i: idx };
    try { h.setPointerCapture(e.pointerId); } catch { /* ignorieren */ }
    track(e); queueLoupe();
  }
  q('.hit-r').addEventListener('pointerdown', onLineDown as EventListener);
  q('.hit-l').addEventListener('pointerdown', onLineDown as EventListener);

  // ---------- Freihand ----------
  const ink = q('.ink');
  let inkPts: string[] = [];
  svg.addEventListener('pointerdown', (e) => {
    if (mode !== 'draw' || e.button > 0) return;
    e.preventDefault();
    locked = drawFrame ?? frame(api.params());
    stroke = []; inkPts = [];
    ink.setAttribute('d', '');
    svg.setPointerCapture(e.pointerId);
    addSample(e);
  });
  function addSample(e: PointerEvent): void {
    const f = locked!, evs = e.getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e]) {
      const w = world(ev);
      stroke!.push({ z: f.base - w.y, r: Math.abs(w.x - f.cx) });
      inkPts.push(`${w.x.toFixed(2)},${w.y.toFixed(2)}`);
    }
    ink.setAttribute('d', `M${inkPts.join(' L')}`);
  }
  svg.addEventListener('pointermove', (e) => { if (stroke) addSample(e); });
  /** Strich (neu oder mit anderer Glättung) in die Form übernehmen; bleibt im Zeichenmodus, bis „Übernehmen“. */
  function applyStroke(samples: StrokeSample[]): boolean {
    const p = api.params();
    const result = strokeToProfile(samples, p.H, [], Number(smooth.value), true);
    if (!result) { api.say('Der Strich war zu kurz. Zeichne die Linie über mindestens 5 % der Höhe.'); return false; }
    if (!drawMarked) { api.mark(); drawMarked = true; }
    return api.set(result, { record: false, structural: true });
  }
  const finish = (cancel: boolean) => {
    const s = stroke;
    stroke = null;
    if (cancel || !s) { ink.setAttribute('d', ''); return render(); }
    if (applyStroke(s)) {
      lastSamples = s; blank = false; selected = -1;
      fig.dataset.blank = 'false'; q<HTMLElement>('.draw-actions').hidden = false;
      api.say('Die Linie wurde geglättet. Mit dem Regler Glättung änderst du das, mit „Übernehmen“ stellst du die Punkte ein.');
    } else ink.setAttribute('d', '');
    render();
  };
  smooth.addEventListener('input', () => { if (lastSamples && mode === 'draw') applyStroke(lastSamples); });
  svg.addEventListener('pointerup', () => { if (stroke) finish(false); });
  svg.addEventListener('pointercancel', () => { if (stroke) finish(true); });

  // ---------- Drehen: auf der Vase waagerecht ziehen ----------
  let tw: { x0: number; phi0: number; scale: number } | null = null;
  svg.addEventListener('pointerdown', (e) => {
    if (mode !== 'twist' || e.button > 0) return;
    e.preventDefault();
    const p = api.params(), f = frame(p), w = world(e);
    const t0 = clamp((f.base - w.y) / f.H, 0.1, 1);
    const R = Math.max(makeProfile(p.profile).eval(t0).r, 10);
    const ease = p.twistEase === 'smooth' ? t0 * t0 * (3 - 2 * t0) : t0;
    // Ein Punkt in Höhe t0 wandert um dx; dazu gehört dx/R Bogenmaß an dieser Stelle, hochgerechnet auf die Drehung am Rand.
    tw = { x0: w.x, phi0: p.twistDeg, scale: (180 / Math.PI) / (R * Math.max(ease, 0.3)) };
    api.mark(); locked = f; svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!tw) return;
    const raw = tw.phi0 + (world(e).x - tw.x0) * tw.scale, snap = e.shiftKey ? 1 : 5;
    api.setTwist(clamp(Math.round(raw / snap) * snap, -360, 360), { record: false, drag: true });
  });
  const endTwist = () => { if (!tw) return; tw = null; locked = null; api.setTwist(api.params().twistDeg, { record: false }); render(); };
  svg.addEventListener('pointerup', endTwist); svg.addEventListener('pointercancel', endTwist);

  // ---------- Werkzeuge ----------
  function pick(m: 'grab' | 'draw' | 'twist'): void { setMode(m); if (m !== 'draw' && view === '3d') applyView('split'); render(); }
  toolbar.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
    if (t) pick(t.dataset.tool as 'grab' | 'draw' | 'twist');
  });
  host.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest<HTMLElement>('button[data-view]');
    if (v) return setView(v.dataset.view as View);
    const d = (e.target as HTMLElement).closest<HTMLElement>('[data-draw]');
    if (d?.dataset.draw === 'done') { setMode('grab'); render(); api.say('Ziehe die Punkte, um die Form anzupassen.'); }
    if (d?.dataset.draw === 'again') { blank = true; lastSamples = null; ink.setAttribute('d', ''); fig.dataset.blank = 'true'; q<HTMLElement>('.draw-actions').hidden = true; render(); }
  });

  new ResizeObserver(() => {
    // Breite ändert sich beim Zeichnen (Zoom, Drehen des Geräts): Fläche neu aufbauen.
    if (mode === 'draw' && !stroke && fig.clientWidth !== drawWidth) { setMode('draw'); ink.setAttribute('d', ''); drawFrame = locked = frame(api.params()); render(); }
    else if (!locked) render();
  }).observe(fig);
  setMode('grab');
  render();
  return { sync: render, setMode: pick, focusTop: () => { pick('grab'); handle(api.params().profile.length - 1)?.focus(); },
    /** 3D-Ansicht in die Zeichenfläche legen (unter die Griffpunkte). Ohne WebGL bleibt nur die Zeichnung. */
    mount: (el: HTMLElement | null, controls?: HTMLElement) => { if (el) { fig.insertBefore(el, q('.dim-h')); if (controls) fig.append(controls); } else { host.querySelector<HTMLElement>('.views')!.hidden = true; setView('draw'); } }, removeSelected: () => removeAt(selected), get drawing() { return mode === 'draw'; }, get holding() { return !!(drag || stroke || tw); }, get selected() { return selected; } };
}
