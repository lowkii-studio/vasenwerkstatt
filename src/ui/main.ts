import '../styles/fonts.css';
import '../styles/tokens.css';
import '../styles/app.css';
import iconUndo from '@phosphor-icons/core/assets/light/arrow-counter-clockwise-light.svg?raw';
import iconRedo from '@phosphor-icons/core/assets/light/arrow-clockwise-light.svg?raw';
import iconDownload from '@phosphor-icons/core/assets/light/download-simple-light.svg?raw';
import iconTrash from '@phosphor-icons/core/assets/light/trash-light.svg?raw';
import iconOk from '@phosphor-icons/core/assets/light/check-circle-light.svg?raw';
import iconWarn from '@phosphor-icons/core/assets/light/warning-light.svg?raw';
import iconInfo from '@phosphor-icons/core/assets/light/info-light.svg?raw';
import { ALPHA_MIN_DEG, POT_MM_MAX, POT_MM_MIN, SURFACE_DENSITY_MAX, SURFACE_DENSITY_MIN, SURFACE_DEPTH_MAX, SURFACE_DEPTH_MIN } from '../domain/constants';
import { buildFilamentProfile, buildProcessProfile, type ProcessVariant } from '../domain/bambu-profile';
import { baseArea } from '../domain/measure';
import type { VaseParams } from '../domain/params';
import { fitPattern, relaxPattern, widenNeck } from '../domain/pattern-fit';
import { parseParams } from '../domain/params';
import { insertPointOnCurve, makeProfile, scaleBoth, scaleWidth, type ProfilePoint } from '../domain/profile';
import { widenFootToTarget } from '../domain/stability';
import { makeSupportFree, stretchHeight } from '../domain/support-assist';
import { SURFACE_DEFAULTS, type SurfaceKind } from '../domain/surface';
import { exportThreeMF, slug } from '../domain/threemf';
import { TEMPLATES } from '../domain/templates';
import { analyze, type Analysis } from './analysis';
import { COLORS, filamentMeters, MATERIALS } from './materials';
import { evalPattern } from '../domain/pattern';
import { PATTERNS } from './pattern-config';
import { SURFACE_CATEGORIES, SURFACE_OPTIONS, SURFACE_SMOOTH, surfaceName, surfaceThumb } from './surface-config';
import { createEditor } from './profile-editor';
import { createPreview, type Preview } from './preview3d';
import { zeichennetz } from './zeichennetz';
import iconReset from '@phosphor-icons/core/assets/light/crosshair-light.svg?raw';
import { fitToPurpose, potDefault, purposeIssues, purposeOf, PURPOSES, type PurposeIssue } from '../domain/purposes';
import { cleanName, decodeFile, decodeHash, encodeFile, encodeHash } from './share';
import { defaultSnapshot, Store } from './state';

// Kreisbahn um die senkrechte Achse, große Pfeilspitze vorn; links ist das Spiegelbild von rechts.
const orbit = (mirror: string) => `<svg viewBox="0 0 256 256" style="fill:none" stroke="currentColor" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" width="1em" height="1em"><g${mirror}><path d="M128 24v68"/><path d="M80 94c-34 8-56 23-56 42 0 26 46 46 108 48"/><path d="M104 148l36 36-36 36"/><path d="M180 176c32-9 52-23 52-40 0-19-22-34-56-42"/></g></svg>`;
const iconOrbitL = orbit(' transform="translate(256 0) scale(-1 1)"'), iconOrbitR = orbit('');
const icon = (svg: string) => `<span class="icon" aria-hidden="true">${svg}</span>`;
const de = (n: number, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

const fromHash = decodeHash(location.hash);
const store = new Store(fromHash ? { params: fromHash.params, templateId: fromHash.templateId } : defaultSnapshot());
const root = document.getElementById('app')!;
let analysis: Analysis = analyze(store.cur.params);
let notice = '';
let profStatus = '';
let busy = false;
let dragging = false;
let lastLive = '';
let preciseOpen = false;
let nextDelay = 0;
let lastDrag = 0;
let materialId = fromHash?.material ?? 'pla';
let tipsOpen = false;
let purposeId = fromHash?.purpose ?? 'unbekannt';
let potMm = fromHash?.potMm ?? potDefault(purposeId);
let colorId = fromHash?.color ?? 'ton';
let draftName = fromHash?.name ?? '';
let pIssues: PurposeIssue[] = [];
/** Vorschläge, wenn der Fuß allein nicht reicht: Knöpfe „Breite auf X“ / „Höhe auf Y“. */
let footHint: { widthMm?: number; heightMm?: number } | null = null;
let fixTried: unknown = null;
/** „Proportional“: Höhe und Breite ändern sich gemeinsam (nur für diese Sitzung). */
let keepRatio = false;
let fixTimer: ReturnType<typeof setTimeout> | undefined;
let editor: ReturnType<typeof createEditor>;

// ---------- Feldzugriff ----------
const width = (p: VaseParams) => 2 * makeProfile(p.profile).maxR;
function getField(p: VaseParams, k: string): number | string {
  if (k === 'potMm') return potMm;
  if (k === 'width') return Math.round(width(p) * 10) / 10;
  if (k === 'surf.depth') return p.surface && p.surface.kind !== 'glatt' ? p.surface.depth : 0.8;
  if (k === 'surf.density') return p.surface && p.surface.kind !== 'glatt' ? p.surface.density : 12;
  if (k.startsWith('pat.')) return (p.pattern as unknown as Record<string, number>)[k.slice(4)]!;
  if (k.startsWith('pt.')) {
    const [, i, what] = k.split('.');
    const pt = p.profile[Number(i)]!;
    return what === 'h' ? Math.round(pt.t * p.H * 10) / 10 : Math.round(pt.r * 20) / 10;
  }
  return (p as unknown as Record<string, number>)[k]!;
}
function setField(p: VaseParams, k: string, v: number | string): VaseParams {
  if (k === 'width') return { ...p, profile: scaleWidth(p.profile, Number(v) / width(p)) };
  if (k.startsWith('surf.') && p.surface && p.surface.kind !== 'glatt') {
    return { ...p, surface: { ...p.surface, [k.slice(5)]: Number(v) } };
  }
  if (k.startsWith('pat.')) return { ...p, pattern: { ...p.pattern, [k.slice(4)]: Number(v) } as VaseParams['pattern'] };
  if (k.startsWith('pt.')) {
    const [, i, what] = k.split('.');
    const profile = p.profile.map((q) => ({ t: q.t, r: q.r })); // Eingabe löscht eingefrorene Tangenten
    const pt = profile[Number(i)]!;
    if (what === 'h') pt.t = Number(v) / p.H; else pt.r = Number(v) / 2;
    return { ...p, profile };
  }
  const next = { ...p, [k]: Number(v) } as VaseParams;
  if (k === 'bottomLayers') next.chamfer = Math.min(next.chamfer, Math.round((next.bottomLayers - 1) * 0.2 * 10) / 10);
  return next;
}

/** Eingabe aus Regler oder Zahlenfeld. Automatische Vorschläge nutzen setField und ändern immer nur ein Maß. */
function userField(p: VaseParams, k: string, v: number | string): { params: VaseParams; note: string } {
  if (!keepRatio || (k !== 'H' && k !== 'width')) return { params: setField(p, k, v), note: '' };
  const { limited, ...size } = scaleBoth(p.H, p.profile, Number(v) / (k === 'H' ? p.H : width(p)));
  return { params: { ...p, ...size }, note: limited ? 'Weiter geht es im selben Verhältnis nicht: Höhe 20 bis 250 mm, Breite 10 bis 250 mm.' : '' };
}

/** Anzeigename: eigener Name (nur bei eigener Form), sonst Vorlagenname. */
const designName = () => (store.cur.templateId === null && draftName.trim() ? draftName.trim() : TEMPLATES.find((t) => t.id === store.cur.templateId)?.name ?? 'eigene Form');

// ---------- HTML-Bausteine ----------
const fmtVal = (v: number, step: number, unit: string) => `${de(v, step < 1 ? (step < 0.1 ? 2 : 1) : 0)}${unit ? ' ' + unit : ''}`;
/** Schieberegler mit sichtbarem Wert (keine Eingabefelder im Alltag). */
const surfValText = (k: string, v: number) => (k === 'surf.depth' ? `${de(v, 1)} Millimeter` : k === 'surf.density' ? `${Math.round(v)} Wiederholungen` : '');
function numField(k: string, label: string, v: number, min: number, max: number, step: number, unit = '', valueText = ''): string {
  return `<div class="field"><label for="f-${k}">${label} <output data-out="${k}" data-step="${step}" data-unit="${unit}" for="f-${k}">${fmtVal(v, step, unit)}</output></label>
<input type="range" id="f-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}"${valueText ? ` aria-valuetext="${esc(valueText)}"` : ''} class="slider"></div>`;
}
/** Zahlenfeld nur im Bereich „Genau einstellen“. */
function preciseField(k: string, label: string, v: number, min: number, max: number, step: number, unit = ''): string {
  return `<div class="field"><label for="p-${k}">${label}</label><div class="pair"><input type="number" id="p-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}" inputmode="decimal"><span class="unit">${unit}</span></div></div>`;
}
function radio(name: string, items: { v: string; label: string; note?: string }[], cur: string, cls = ''): string {
  return items.map((it) => `<label class="choice ${cls}"><input type="radio" name="${name}" value="${esc(it.v)}"${it.v === cur ? ' checked' : ''}><span class="choice-body"><span class="choice-title">${esc(it.label)}</span>${it.note ? `<span class="choice-note">${esc(it.note)}</span>` : ''}</span></label>`).join('');
}


/** Kleine Tuschezeichnung des Musters von oben (Querschnitt der Wand). Die gewählte Karte zeigt die aktuellen Werte, die anderen ihre Startwerte. */
function patternThumb(spec: VaseParams['pattern']): string {
  const N = 120, pts: [number, number][] = [];
  let m = 0;
  for (let i = 0; i < N; i++) { const th = (2 * Math.PI * i) / N, r = evalPattern(spec, th).rho; m = Math.max(m, r); pts.push([r * Math.cos(th), r * Math.sin(th)]); }
  const k = 27 / m;
  return `<svg class="pat-thumb" viewBox="-30 -30 60 60" aria-hidden="true" focusable="false"><path d="M${pts.map(([x, y]) => `${(x * k).toFixed(1)},${(y * k).toFixed(1)}`).join(' L')} Z"/></svg>`;
}
function patternPicker(cur: VaseParams['pattern']): string {
  return PATTERNS.map((x) => `<label class="choice seg pat"><input type="radio" name="pattern" value="${x.kind}"${x.kind === cur.kind ? ' checked' : ''}><span class="choice-body">${patternThumb(x.kind === cur.kind ? cur : x.start)}<span class="choice-title">${esc(x.name)}</span></span></label>`).join('');
}

function surfacePicker(cur: VaseParams['surface']): string {
  const curKind = cur?.kind ?? 'glatt';
  const card = (kind: SurfaceKind, name: string, note: string) =>
    `<label class="choice surf"><input type="radio" name="surface" value="${kind}"${kind === curKind ? ' checked' : ''} aria-describedby="surf-desc-${kind}"><span class="choice-body surf-card">${surfaceThumb(kind)}<span class="surf-text"><span class="choice-title">${esc(name)}</span><span class="choice-note" id="surf-desc-${kind}">${esc(note)}</span></span></span></label>`;
  const cats = SURFACE_CATEGORIES.map((cat) => {
    const items = SURFACE_OPTIONS.filter((o) => o.category === cat.id);
    return `<div class="surf-cat"><h3 class="surf-cat-title">${esc(cat.title)}</h3><div class="surf-grid">${items.map((o) => card(o.kind, o.name, o.note)).join('')}</div></div>`;
  }).join('');
  return `<fieldset class="surfaces"><legend>Oberflächenstruktur der Außenwand</legend>${card(SURFACE_SMOOTH.kind, SURFACE_SMOOTH.name, SURFACE_SMOOTH.note)}${cats}</fieldset>`;
}

function sheetHtml(): string {
  const { params: p, templateId } = store.cur;
  const pat = PATTERNS.find((x) => x.kind === p.pattern.kind)!;
  const rows = p.profile.map((_, i) => {
    const edge = i === 0 || i === p.profile.length - 1;
    return `<tr><th scope="row">Punkt ${i + 1}${i === 0 ? ' (Boden)' : i === p.profile.length - 1 ? ' (Rand)' : ''}</th>
<td>${edge ? `<span class="fixed">${i === 0 ? '0' : de(p.H, 0)} mm</span>` : `<input type="number" aria-label="Punkt ${i + 1}: Höhe in Millimetern" data-k="pt.${i}.h" min="0" max="${p.H}" step="0.5" value="${getField(p, `pt.${i}.h`)}">`}</td>
<td><input type="number" aria-label="Punkt ${i + 1}: Breite in Millimetern" data-k="pt.${i}.w" min="10" max="250" step="0.5" value="${getField(p, `pt.${i}.w`)}"></td>
<td>${edge || p.profile.length <= 2 ? '' : `<button type="button" class="btn btn-quiet" data-act="del-pt" data-i="${i}">${icon(iconTrash)}<span class="sr-only">Punkt ${i + 1} entfernen</span></button>`}</td></tr>`;
  }).join('');
  const isSmooth = !p.surface || p.surface.kind === 'glatt';
  const surfDepth = getField(p, 'surf.depth') as number;
  const surfDensity = getField(p, 'surf.density') as number;
  return `
<nav class="steps" aria-label="Schritte"><ol>${['Zweck', 'Form', 'Profil', 'Muster', 'Oberfläche', 'Maße'].map((label, i) => `<li><a href="#h-${i}" data-act="goto" data-v="h-${i}"><span class="num" aria-hidden="true">${i + 1}</span>${label}</a></li>`).join('')}<li><a href="#h-6" data-act="goto" data-v="h-6">Download</a></li></ol></nav>
<section class="step" aria-labelledby="h-0"><h2 id="h-0"><span class="num">1</span>Wofür?</h2>
  <fieldset class="templates"><legend>Was soll die Vase können?</legend>${radio('purpose', PURPOSES.map((x) => ({ v: x.id, label: x.name, note: x.note })), purposeId, 'card')}</fieldset>
  ${purposeOf(purposeId).pot ? `<fieldset class="segs"><legend>Welchen Innentopf nutzt du? (Randdurchmesser)</legend>${radio('pot', purposeOf(purposeId).pot!.sizesMm.map((m) => ({ v: String(m), label: `${de(m / 10, m % 10 ? 1 : 0)} cm` })), String(potMm), 'seg')}</fieldset>
  ${numField('potMm', 'Anderes Maß', potMm, POT_MM_MIN, POT_MM_MAX, 5, 'mm')}
  <p class="hint">Gängige Topfgrößen im Handel. Gerechnet wird mit einem Kegeltopf (Boden 70 % des Randes, Höhe ${purposeId === 'orchidee' ? '100 % des Randdurchmessers plus 2 cm Luft darunter' : '80 % des Randdurchmessers'}) und 2 mm Luft zur Wand. Miss deinen Topf am oberen Rand nach.</p>` : ''}
</section>
<section class="step" aria-labelledby="h-1"><h2 id="h-1"><span class="num">2</span>Grundform</h2>
  <fieldset class="templates"><legend>Vorlage zum Starten</legend>${radio('tpl', [...TEMPLATES.map((t) => ({ v: t.id, label: t.name, note: (purposeOf(purposeId).templates.includes(t.id) ? 'Passt zu deinem Zweck. ' : '') + t.note })), { v: 'own', label: templateId === null && draftName.trim() ? draftName.trim() : 'Eigene Form', note: templateId === null ? 'Dein Entwurf: Du hast eine Vorlage verändert oder selbst gezeichnet.' : 'Selbst zeichnen: Linie von unten nach oben ziehen, mit Maus, Stift oder Finger.' }], templateId ?? 'own', 'card')}</fieldset>
  ${templateId === null ? `<div class="field"><label for="draft-name">Name deines Entwurfs (freiwillig)</label><input type="text" id="draft-name" maxlength="40" value="${esc(draftName)}" placeholder="z. B. Orchideen-Vase" autocomplete="off"></div>` : ''}
</section>
<section class="step" aria-labelledby="h-2"><h2 id="h-2"><span class="num">3</span>Profil</h2>
  <p class="lead">Links in der Vorschau formst du die Vase: Wähle <strong>Zeichnen</strong> und ziehe die Linie von unten nach oben, mit Maus, Stift oder Finger. Danach <strong>Anfassen</strong>: Punkte ziehen, auf die Linie drücken für einen neuen Punkt. Die Linie wird einmal um die Mittelachse gedreht.</p>
  <button type="button" class="btn" data-act="to-editor">Punkte in der Vorschau bearbeiten</button>
</section>
<section class="step" aria-labelledby="h-3"><h2 id="h-3"><span class="num">4</span>Muster &amp; Drehung</h2>
  <fieldset class="segs pats"><legend>Muster der Wand (Blick von oben)</legend>${patternPicker(p.pattern)}</fieldset>
  ${pat.controls.map((c) => numField(`pat.${c.key}`, c.label, getField(p, `pat.${c.key}`) as number, c.min, c.max, c.step)).join('')}
  ${numField('twistDeg', 'Drehung über die Höhe', p.twistDeg, -360, 360, 5, '°')}
</section>
<section class="step" aria-labelledby="h-4"><h2 id="h-4"><span class="num">5</span>Oberfläche</h2>
  <p class="lead">Verfeinere die Außenseite mit einer Struktur. Die Innenwand bleibt glatt und trägt alle Wandbahnen; jedes Muster druckt ohne Stützen.</p>
  ${surfacePicker(p.surface)}
  <div class="surf-controls"${isSmooth ? ' hidden' : ''}>
    ${numField('surf.depth', 'Tiefe', surfDepth, SURFACE_DEPTH_MIN, SURFACE_DEPTH_MAX, 0.1, 'mm', surfValText('surf.depth', surfDepth))}
    ${numField('surf.density', 'Dichte (Wiederholungen)', surfDensity, SURFACE_DENSITY_MIN, SURFACE_DENSITY_MAX, 1, '', surfValText('surf.density', surfDensity))}
  </div>
</section>
<section class="step" aria-labelledby="h-5"><h2 id="h-5"><span class="num">6</span>Maße</h2>
  <p class="lead">Wände und Boden stellt die Werkstatt selbst ein: ${p.walls} Bahnen (${de(p.walls * 0.42, 2)} mm) und ${p.bottomLayers} Bodenschichten, so ist die Vase für Wasser ausgelegt.</p>
  <label class="check"><input type="checkbox" name="ratio"${keepRatio ? ' checked' : ''}> Proportional: Höhe und Breite zusammen ändern</label>
  ${numField('H', 'Höhe', p.H, 20, 250, 1, 'mm')}
  ${numField('width', 'Breite an der weitesten Stelle', getField(p, 'width') as number, 20, 250, 1, 'mm')}
</section>
<details class="precise"${preciseOpen ? ' open' : ''}><summary>Genau einstellen (Zahlen eingeben)</summary>
  <p class="hint">Für Feinarbeit. Alles hier wirkt wie die Regler und die Zeichnung.</p>
  ${preciseField('H', 'Höhe (mm)', p.H, 20, 250, 1, 'mm')}
  ${preciseField('width', 'Breite (mm)', getField(p, 'width') as number, 20, 250, 1, 'mm')}
  ${preciseField('twistDeg', 'Drehung (°)', p.twistDeg, -360, 360, 5, '°')}
  <h3>Wände und Boden</h3>
  <p class="hint">Die Voreinstellung ist für Wasser ausgelegt. Weniger als 3 Bahnen oder 5 Bodenschichten sind nicht möglich.</p>
  <fieldset class="segs"><legend>Wände</legend>${radio('walls', [3, 4, 5, 6].map((n) => ({ v: String(n), label: `${n} Bahnen · ${de(n * 0.42, 2)} mm` })), String(p.walls), 'seg')}</fieldset>
  <fieldset class="segs"><legend>Boden</legend>${radio('bottomLayers', [5, 6, 7, 8].map((n) => ({ v: String(n), label: `${n} Schichten · ${de(n * 0.2, 1)} mm` })), String(p.bottomLayers), 'seg')}</fieldset>
  ${numField('chamfer', 'Fase am Boden', p.chamfer, 0, Math.round((p.bottomLayers - 1) * 0.2 * 10) / 10, 0.1, 'mm')}
  <table class="points"><caption class="sr-only">Punkte der Profillinie</caption><thead><tr><th scope="col">Punkt</th><th scope="col">Höhe (mm)</th><th scope="col">Breite (mm)</th><th scope="col"><span class="sr-only">Aktion</span></th></tr></thead><tbody>${rows}</tbody></table>
  <button type="button" class="btn" data-act="add-pt"${p.profile.length >= 12 ? ' aria-disabled="true"' : ''}>Punkt hinzufügen</button>
</details>
<p class="hint foot">Wandstärke ${de(p.walls * 0.42, 2)} mm, Boden ${de(p.bottomLayers * 0.2, 1)} mm.</p>
<div class="output">
<section class="step" aria-labelledby="h-6"><h2 id="h-6"><span class="num">7</span>Drucken &amp; Herunterladen</h2>
  <div id="export-panel"></div>
</section>
<section class="step" aria-labelledby="h-7"><h2 id="h-7">Entwurf sichern &amp; teilen</h2>
  <p class="lead">Dein Entwurf liegt nur in diesem Link und in Dateien, die du selbst speicherst. Nichts bleibt im Browser, nichts wird verschickt.</p>
  <div class="links"><button type="button" class="btn btn-link" data-act="copy-link">Link kopieren</button><button type="button" class="btn btn-link" data-act="save-draft">Als Datei sichern</button><button type="button" class="btn btn-link" data-act="load-draft">Datei laden</button><input type="file" id="draft-file" hidden accept=".json,application/json"></div>
</section>
</div>`;
}

function statusHtml(a: Analysis, p: VaseParams): string {
  const stand = a.stab.alpha >= ALPHA_MIN_DEG;
  const sup = a.support;
  const supText = sup === 'ohne-stuetzen' ? 'Ohne Stützen druckbar' : sup === 'grenzbereich' ? 'Ohne Stützen druckbar, volle Kühlung' : `Mit Baumstützen drucken (${de(a.maxBeta, 0)}°)`;
  const chip = (ok: boolean | 'warn', text: string, detail = '') => `<li class="chip ${ok === true ? 'ok' : ok === 'warn' ? 'warn' : 'bad'}">${icon(ok === true ? iconOk : iconWarn)}<span><strong>${text}<span class="sr-only">.</span></strong> ${detail ? `<small>${detail}</small>` : ''}</span></li>`;
  const items = [
    chip(stand, `${stand ? 'Steht sicher' : 'Kippt zu leicht'} · ${de(a.stab.alpha, 0)}°`,
      `Laut Berechnung, kritisch ist der ${a.stab.critical === 'gefüllt' ? 'gefüllte' : 'leere'} Zustand. Angenommen: Das Wasser bleibt beim Kippen waagerecht.`),
    chip(sup === 'ohne-stuetzen' ? true : sup === 'grenzbereich' ? 'warn' : false, supText),
    ...a.walls.map((w) => chip(false, w.message)),
    ...pIssues.map((i) => chip(false, i.message)),
    ...(a.fitsBed ? [] : [chip(false, `Die Vase passt nicht auf das Druckbett (höchstens 250 mm)${p.surface && p.surface.kind !== 'glatt' ? ' – Breite, Höhe oder Mustertiefe verringern' : ''}.`)]),
  ];
  const fixes: string[] = [];
  if (!stand) {
    fixes.push(`<button type="button" class="btn" data-act="fix-foot">Fuß verbreitern</button>`);
    if (footHint?.widthMm) fixes.push(`<button type="button" class="btn" data-act="set-width" data-v="${footHint.widthMm}">Breite auf ${footHint.widthMm} mm</button>`);
    if (footHint?.heightMm) fixes.push(`<button type="button" class="btn" data-act="set-height" data-v="${footHint.heightMm}">Höhe auf ${footHint.heightMm} mm</button>`);
  }
  if (sup !== 'ohne-stuetzen') fixes.push(`<button type="button" class="btn" data-act="fix-support">Für Druck ohne Stützen anpassen</button>`, `<button type="button" class="btn" data-act="fix-stretch">Höhe strecken</button>`);
  void p;
  return `<ul class="chips" id="chips">${items.join('')}</ul>${fixes.length ? `<div class="fixes">${fixes.join('')}</div>` : ''}`;
}

function exportHtml(a: Analysis, p: VaseParams): string {
  const problems = a.walls.length > 0 || !a.fitsBed || a.stab.alpha < ALPHA_MIN_DEG;
  const mat = MATERIALS.find((m) => m.id === materialId)!;
  const grams = a.volumeCm3 * mat.density, meters = filamentMeters(grams, mat.density);
  const stuetzen = a.support === 'mit-stuetzen' ? 'Baumstützen (Tree) aktivieren' : 'aus';
  const hasSurf = !!p.surface && p.surface.kind !== 'glatt';
  const filamentBtn = materialId === 'abs' || materialId === 'asa'
    ? `<p class="warn-note">${icon(iconWarn)}<span><strong>Kein Profil für den offenen Bambu Lab A1:</strong> ${esc(mat.name)} verzieht sich ohne geschlossenes Gehäuse und dünstet aus. Empfohlene Alternative: PETG.</span></p>`
    : `<button type="button" class="btn" data-act="dl-filament"${problems ? ' aria-disabled="true" aria-describedby="export-why"' : ''}>${icon(iconDownload)}Filament-Einstellung für ${buildFilamentProfile(materialId)?.label ?? ''}</button>`;
  return `<div class="read"><dl class="summary">
<div><dt>Außenmaße</dt><dd>${de(a.size[0], 0)} × ${de(a.size[1], 0)} × ${de(a.size[2], 0)} mm</dd></div>
<div><dt>Fassungsvermögen</dt><dd>ca. ${de(a.capacityMl, 0)} ml (laut Berechnung)</dd></div>
<div><dt>Filament</dt><dd>ca. ${de(grams, 0)} g, etwa ${de(meters, 1)} m (${mat.name}, 1,75 mm)</dd></div>
</dl></div>
<fieldset class="segs"><legend>Material</legend>${radio('material', MATERIALS.map((m) => ({ v: m.id, label: m.name })), materialId, 'seg')}</fieldset>
<p class="warn-note">${icon(iconInfo)}<span>${purposeOf(purposeId).water === 'nein' ? `<strong>Dein Zweck braucht kein Wasser in der Vase:</strong> Setze die Pflanze im Einsatztopf hinein, dann ist keine Behandlung nötig. Soll doch Wasser hinein: ${esc(mat.short)}` : `<strong>${purposeOf(purposeId).water === 'ja' ? 'Dein Zweck braucht Wasser in der Vase' : 'Wasser'}:</strong> ${esc(mat.short)}`}</span></p>
<details class="precise tips"${tipsOpen ? ' open' : ''}><summary>Was bei ${esc(mat.name)} zu tun ist</summary><ul class="settings">${mat.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>
${a.support === 'mit-stuetzen' ? `<p class="hint">Die Filamentmenge enthält keine Stützen. Wie viel Stützmaterial dazukommt, zeigt der Slicer nach dem Berechnen. Es hängt von der Art der Stützen ab (Baumstützen brauchen meist weniger als normale).</p>` : `<p class="hint">Ohne Stützen. Die Menge ist ohne Rand (Brim) und Reinigungsabfall gerechnet; der Slicer zeigt den genauen Wert.</p>`}
<div class="read"><h3>Einstellungen in Bambu Studio</h3>
<ul class="settings"><li>Wandlinien: ${p.walls}</li><li>Bodenschichten: ${p.bottomLayers} bei 0,20 mm Schichthöhe, ${Math.ceil((p.bottomLayers * 0.2) / 0.16 - 1e-9)} bei 0,16 mm</li><li>Deckschichten: 4</li><li>Füllung: Standard lassen</li><li>Stützen: ${stuetzen}</li></ul></div>
<p class="warn-note">${icon(iconInfo)}<span>Gedruckte Gefäße sind nicht für Getränke oder Lebensmittel geeignet. Vor dem ersten Befüllen mit Blumenwasser auf Dichtheit testen.</span></p>
<button type="button" class="btn btn-primary" data-act="export"${problems ? ' aria-disabled="true" aria-describedby="export-why"' : ''}>${icon(iconDownload)}3MF herunterladen</button>
${problems ? `<p id="export-why" class="hint">Der Export ist gesperrt, solange oben ein Problem steht.</p>` : ''}
<div class="profile-downloads" role="group" aria-labelledby="prof-dl-title" aria-describedby="prof-dl-hint">
  <h3 id="prof-dl-title">Passende Druckprofile für Bambu Studio (A1)</h3>
  <div class="prof-btns">
    <button type="button" class="btn" data-act="dl-proc-020"${problems ? ' aria-disabled="true" aria-describedby="export-why"' : ''}>${icon(iconDownload)}Druckprofil 0,20 mm (effizient, für Vasen)${!hasSurf ? ' · Empfohlen' : ''}</button>
    <button type="button" class="btn" data-act="dl-proc-016"${problems ? ' aria-disabled="true" aria-describedby="export-why"' : ''}>${icon(iconDownload)}Druckprofil 0,16 mm (feine Muster)${hasSurf ? ' · Empfohlen' : ''}</button>
    ${filamentBtn}
  </div>
  <p id="prof-dl-hint" class="hint">In Bambu Studio über <em>Datei → Importieren → Konfigurationen</em> laden. Für Wasser ausgelegt – vor dem ersten Befüllen trotzdem 24 Stunden testen.</p>
  <p id="prof-dl-status" class="hint prof-status" role="status" aria-live="polite">${esc(profStatus)}</p>
</div>`;
}

/** Farbknopf an der Vorschau auf die gewählte Farbe stellen. */
function showColor(): void {
  const c = COLORS.find((x) => x.id === colorId)!, pick = root.querySelector<HTMLElement>('.colorpick')!;
  pick.querySelector<HTMLElement>('summary')!.setAttribute('aria-label', `Farbe der Vorschau: ${c.name}`);
  pick.querySelector<HTMLElement>('summary .swatch-dot')!.style.setProperty('--c', c.hex);
  pick.querySelector('#color-name')!.textContent = c.name;
  pick.querySelector<HTMLInputElement>(`input[value="${c.id}"]`)!.checked = true;
}
/** Aufklappfelder an der Vorschau (Farbe, Legende) schließen: Klick daneben, Farbwahl mit Zeiger oder Escape. */
function closePopups(e: Event): void {
  const t = e.target as HTMLElement;
  for (const d of root.querySelectorAll<HTMLDetailsElement>('.colorpick[open], .legend[open]')) {
    if (e.type === 'keydown') { if ((e as KeyboardEvent).key === 'Escape') { d.open = false; d.querySelector('summary')!.focus(); } }
    else if (!d.contains(t)) d.open = false;
    // Erst beim Klick schließen: Am iPhone kommt er nach dem Anheben des Fingers. detail 0 = Tastatur, dann bleibt es offen.
    else if (e.type === 'click' && (e as MouseEvent).detail > 0 && t.closest('.swatch-choice')) setTimeout(() => { d.open = false; }, 0);
  }
}

let preview: Preview | null = null;
let mini = false;
function draw(): void {
  const { params: p } = store.cur;
  const tName = designName();
  const surfTxt = p.surface && p.surface.kind !== 'glatt' ? `, Oberfläche ${surfaceName(p.surface.kind)}` : '';
  root.querySelector('#stage-label')!.textContent = `Vase ${tName}: ${de(p.H)} mm hoch, ${de(width(p))} mm breit, Muster ${PATTERNS.find((x) => x.kind === p.pattern.kind)!.name}${surfTxt}, Drehung ${p.twistDeg}°. Fasst ca. ${de(analysis.capacityMl, 0)} ml.`;
  root.querySelector('#stage-facts')!.innerHTML = `<li>${de(p.H)} mm hoch</li><li>${de(width(p))} mm breit</li><li>ca. ${de(analysis.capacityMl, 0)} ml</li>`;
  showColor();
  if (preview) { const r = preview.update(zeichennetz(analysis.mesh, p.chamfer), root.querySelector('#stage-label')!.textContent!, COLORS.find((c) => c.id === colorId)!.hex); root.querySelector<HTMLElement>('#view3d-legend')!.hidden = !(r.flagged && analysis.support === 'mit-stuetzen'); }
  const keepFocus = focusSelector(document.activeElement);
  root.querySelector('#status')!.innerHTML = statusHtml(analysis, p);
  const ex = root.querySelector('#export-panel');
  if (ex) { ex.innerHTML = exportHtml(analysis, p); }
  root.querySelector('#notice')!.innerHTML = notice ? `<p>${esc(notice)}</p>` : '';
  // aria-disabled statt disabled: bleibt per Tab erreichbar und wird als „abgeblendet“ angesagt.
  root.querySelector('[data-act="undo"]')!.setAttribute('aria-disabled', String(!store.canUndo));
  root.querySelector('[data-act="redo"]')!.setAttribute('aria-disabled', String(!store.canRedo));
  labelGroups();
  if (keepFocus) root.querySelector<HTMLElement>(keepFocus)?.focus();
  const live = `${analysis.stab.alpha >= ALPHA_MIN_DEG ? 'Steht sicher' : 'Kippt zu leicht'}. ${analysis.support === 'mit-stuetzen' ? 'Mit Stützen drucken' : 'Ohne Stützen druckbar'}. ${analysis.walls.length ? analysis.walls.map((w) => w.message).join(' ') : ''}`;
  if (live !== lastLive) { lastLive = live; root.querySelector('#live')!.textContent = live; }
}

/** Werte aller Felder aus dem Zustand übernehmen (außer dem Feld, in dem gerade getippt wird). */
function syncInputs(): void {
  const { params: p } = store.cur;
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => {
    if (el === document.activeElement && el instanceof HTMLInputElement && el.type === 'number') return;
    const v = getField(p, el.dataset.k!);
    if (String(el.value) !== String(v)) el.value = String(v);
    const vt = surfValText(el.dataset.k!, Number(v));
    if (vt) el.setAttribute('aria-valuetext', vt);
  });
  root.querySelectorAll<HTMLElement>('[data-out]').forEach((o) => { o.textContent = fmtVal(Number(getField(p, o.dataset.out!)), Number(o.dataset.step), o.dataset.unit ?? ''); });
  const foot = root.querySelector<HTMLElement>('.foot');
  if (foot) foot.textContent = `Wandstärke ${de(p.walls * 0.42, 2)} mm, Boden ${de(p.bottomLayers * 0.2, 1)} mm.`;
}

let timer: ReturnType<typeof setTimeout> | undefined;
function refresh(structural = false): void {
  if (structural) renderSheet();
  else syncInputs();
  editor?.sync();
  clearTimeout(timer);
  const delay = nextDelay; nextDelay = 0;
  timer = setTimeout(() => { analysis = analyze(store.cur.params); pIssues = purposeIssues(purposeId, store.cur.params, potMm); if (analysis.stab.alpha >= ALPHA_MIN_DEG) footHint = null; draw(); syncHash(); scheduleFix(); }, delay);
}



// ---------- Speichern und Teilen ----------
const draft = () => ({ params: store.cur.params, templateId: store.cur.templateId, material: materialId, purpose: purposeId, potMm, color: colorId, name: draftName });
/** Der Link in der Adresszeile ist immer der aktuelle Entwurf (ohne neuen Verlaufseintrag). */
function syncHash(): void { history.replaceState(null, '', encodeHash(draft())); }
function download(bytes: BlobPart, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function loadDraft(d: ReturnType<typeof decodeFile>): void {
  materialId = d.material; purposeId = d.purpose; potMm = d.potMm; colorId = d.color; draftName = d.name; fixTried = null;
  tryStore(d.params, d.templateId, true, true);
}

// ---------- Automatische Korrektur ----------
const problems = (a: Analysis) => pIssues.length > 0 || a.walls.length > 0 || a.stab.alpha < ALPHA_MIN_DEG || a.support === 'mit-stuetzen';
/** Nach einer Änderung (nicht mitten im Ziehen) behebt die Werkstatt Probleme selbst und sagt, was sie getan hat. Ein Rückgängig-Schritt macht beides rückgängig. */
function scheduleFix(): void {
  clearTimeout(fixTimer);
  if (!problems(analysis) || fixTried === store.cur || editor?.drawing) return; // beim Zeichnen nicht eingreifen
  fixTimer = setTimeout(() => (Date.now() - lastDrag < 350 || dragging || editor?.holding ? scheduleFix() : autoFix()), 400);
}
function autoFix(): void {
  const origin = store.cur;
  let p = origin.params, a = analysis;
  const msgs: string[] = [];
  const take = (next: VaseParams | undefined, note: string) => { if (!next) return false; p = next; msgs.push(note); a = analyze(p); return true; };
  if (pIssues.length) { const f = fitToPurpose(purposeId, p, potMm); if (f) take(f.params, f.note); }
  for (let pass = 0; pass < 3 && problems(a); pass++) {
    let progressed = false;
    if (a.walls.length) {
      const n = widenNeck(p); if (n) progressed = take(n.params, n.note) || progressed;
      if (analyze(p).walls.length) { const r = relaxPattern(p); if (r) progressed = take(r.params, r.note) || progressed; }
    }
    if (a.support === 'mit-stuetzen' && !a.walls.length) {
      const r = makeSupportFree(p) ?? stretchHeight(p);
      if (r) progressed = take(r.params, r.messages.join(' ')) || progressed;
    }
    if (a.stab.alpha < ALPHA_MIN_DEG) {
      const r = widenFootToTarget(p);
      if (r.reachable) progressed = take(r.params, `Der Fuß wurde von ${de(r.r0Old * 2, 0)} auf ${de(r.r0New * 2, 0)} mm Breite verbreitert, damit die Vase sicher steht.`) || progressed;
      else { footHint = { widthMm: r.widthMm, heightMm: r.heightMm }; if (pass === 0) msgs.push(`Der Fuß allein reicht nicht, damit die Vase sicher steht. ${r.widthMm || r.heightMm ? 'Wähle unten einen Vorschlag.' : 'Die Form müsste deutlich anders werden.'}`); }
    }
    if (!progressed) break;
  }
  if (p !== origin.params) {
    try { store.set(p, null, false); } catch { return; }
    fixTried = store.cur;
    notice = `${msgs.join(' ')} Rückgängig mit der Schaltfläche oben.`.trim();
    refresh(true);
  } else if (msgs.length) { fixTried = store.cur; notice = msgs.join(' '); draw(); }
  else fixTried = store.cur;
  pIssues = purposeIssues(purposeId, store.cur.params, potMm);
}

function focusSelector(a: Element | null): string | null {
  if (!a || a === document.body) return null;
  if (a instanceof HTMLInputElement && a.type === 'radio') return `input[name="${a.name}"][value="${a.value}"]`;
  if (a instanceof HTMLElement && /^(read|lead)-/.test(a.id)) return `#${a.id}`;
  if (a instanceof HTMLElement && a.dataset.k) return `${a.tagName.toLowerCase()}[data-k="${a.dataset.k}"]${a instanceof HTMLInputElement ? `[type="${a.type}"]` : ''}`;
  if (a.id) return `#${a.id}`;
  if (a instanceof HTMLElement && a.dataset.act) return `[data-act="${a.dataset.act}"]${a.dataset.i ? `[data-i="${a.dataset.i}"]` : ''}`;
  return null;
}

/** Markiert in der Schritteleiste den Abschnitt, der gerade oben steht (ganz unten: Download). */
function spy(): void {
  const sheet = root.querySelector<HTMLElement>('#sheet')!;
  const line = sheet.getBoundingClientRect().top + sheet.clientHeight / 3;
  const end = sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 4;
  let cur = 0;
  for (let i = 0; i <= 6; i++) if (end ? i === 6 : (sheet.querySelector(`#h-${i}`)?.getBoundingClientRect().top ?? Infinity) <= line) cur = i;
  sheet.querySelectorAll('.steps a').forEach((a, i) => { if (i === cur) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
}

/** Auswahlgruppen tragen Überschrift und Frage, Überschriften den Erklärtext: so liest der Screenreader beides vor. */
function labelGroups(): void {
  root.querySelectorAll<HTMLElement>('#sheet fieldset').forEach((f, n) => {
    const legend = f.querySelector('legend')!, h = f.closest('section')?.querySelector('h2');
    legend.id = `leg-${n}`; f.setAttribute('role', 'radiogroup'); f.setAttribute('aria-labelledby', h ? `${h.id} ${legend.id}` : legend.id);
  });
  root.querySelectorAll('#sheet section.step').forEach((s) => {
    const h = s.querySelector('h2')!, lead = s.querySelector(':scope > .lead');
    if (lead) { lead.id = `lead-${h.id}`; h.setAttribute('aria-describedby', lead.id); }
  });
  spellOut(root.querySelector('#sheet')!);
  // Reine Texte per Tab erreichbar machen: VoiceOver-Nutzung mit der Tab-Taste überspringt sie sonst.
  root.querySelectorAll<HTMLElement>('#sheet :is(.lead, .hint, .warn-note, .read)').forEach((el, n) => {
    el.id ||= `read-${n}`; el.tabIndex = 0; el.setAttribute('role', 'group');
    const h = el.querySelector('.summary') ? 'h-6 ' : '';
    el.setAttribute('aria-labelledby', h + el.id);
  });
}

/** Materialkürzel buchstabieren: „PLA“ liest VoiceOver sonst als Wort. */
function spellOut(el: Element): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), found: Text[] = [];
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) if (/\b(PLA|PETG|ABS|ASA)\b/.test(n.data) && !n.parentElement!.closest('.spell')) found.push(n);
  for (const node of found) {
    node.replaceWith(...node.data.split(/\b(PLA|PETG|ABS|ASA)\b/).map((part, i) => {
      if (i % 2 === 0) return part;
      const s = document.createElement('span'); s.className = 'spell';
      s.innerHTML = `<span aria-hidden="true">${part}</span><span class="sr-only">${part.split('').join(' ')}</span>`;
      return s;
    }));
  }
}

function renderSheet(): void {
  const sel = focusSelector(document.activeElement);
  root.querySelector('#sheet')!.innerHTML = sheetHtml();
  labelGroups();
  if (sel) root.querySelector<HTMLElement>(sel)?.focus();
  spy();
}

function tryStore(params: unknown, templateId: string | null, record: boolean, structural: boolean): boolean {
  try { store.set(params, templateId, record); notice = ''; refresh(structural); return true; }
  catch (e) { notice = (e as Error).message; refresh(true); return false; }
}

function downloadProcess(variant: ProcessVariant): void {
  const { params: p } = store.cur;
  const smallBase = Math.sqrt((4 * baseArea(analysis.mesh)) / Math.PI) < 25;
  const res = buildProcessProfile(p, { variant, support: analysis.support, smallBase });
  download(res.json + '\n', 'application/json', res.filename);
  profStatus = `Druckprofil ${variant === '020' ? '0,20' : '0,16'} mm für Bambu Studio heruntergeladen.`;
  const s = root.querySelector('#prof-dl-status'); if (s) s.textContent = profStatus;
}

// ---------- Aktionen ----------
const ACTIONS: Record<string, (t: HTMLElement) => void | Promise<void>> = {
  goto: (t) => { // Link ohne Adressänderung: im Hash steckt der Entwurf
    const h = root.querySelector<HTMLElement>(`#${t.dataset.v}`)!; h.tabIndex = -1; h.scrollIntoView();
    setTimeout(() => h.focus({ preventScroll: true }), 100); }, // erst nach der Link-Aktivierung, sonst behält VoiceOver den Link
  'to-editor': () => editor.focusTop(),
  'load-draft': () => root.querySelector<HTMLInputElement>('#draft-file')!.click(),
  'copy-link': async () => {
    syncHash();
    try { await navigator.clipboard.writeText(location.href); notice = 'Der Link zu deinem Entwurf ist kopiert. Wer ihn öffnet, sieht genau diese Vase.'; }
    catch { notice = 'Kopieren hat nicht geklappt. Den Link findest du in der Adresszeile des Browsers.'; }
    draw();
  },
  'save-draft': () => {
    const name = designName();
    const file = `vase-${slug(name)}.vase.json`;
    download(encodeFile(draft()), 'application/json', file);
    notice = `Gespeichert: ${file}`; draw();
  },
  'rot-l': () => preview?.rotate(-Math.PI / 12),
  'rot-r': () => preview?.rotate(Math.PI / 12),
  'view-reset': () => preview?.reset(),
  undo: () => { store.undo(); fixTried = store.cur; notice = ''; refresh(true); },
  redo: () => { store.redo(); fixTried = store.cur; notice = ''; refresh(true); },
  'add-pt': () => {
    const p = store.cur.params;
    if (p.profile.length >= 12) { notice = 'Es sind höchstens 12 Punkte möglich.'; return refresh(); }
    let k = 0, gap = 0;
    p.profile.forEach((q, i) => { if (i < p.profile.length - 1) { const g = p.profile[i + 1]!.t - q.t; if (g > gap) { gap = g; k = i; } } });
    tryStore({ ...p, profile: insertPointOnCurve(p.profile, p.profile[k]!.t + gap / 2) }, null, true, true);
  },
  'del-pt': (t) => {
    const p = store.cur.params, i = Number(t.dataset.i);
    tryStore({ ...p, profile: p.profile.filter((_, j) => j !== i).map((q): ProfilePoint => ({ t: q.t, r: q.r })) }, null, true, true);
  },
  'fix-foot': () => work('Rechne den Fuß aus …', () => {
    const p = store.cur.params, r = widenFootToTarget(p);
    if (r.reachable) { tryStore(r.params, null, true, true); notice = `Der Fuß wurde von ${de(r.r0Old * 2, 0)} auf ${de(r.r0New * 2, 0)} mm Breite verbreitert. Rückgängig mit der Schaltfläche oben.`; }
    else { footHint = { widthMm: r.widthMm, heightMm: r.heightMm }; notice = `So steht die Vase nicht sicher. ${r.widthMm || r.heightMm ? 'Wähle einen Vorschlag.' : 'Die Form müsste deutlich anders werden.'}`; }
  }),
  'set-width': (t) => {
    const p = store.cur.params, mm = Number(t.dataset.v);
    if (tryStore({ ...p, profile: scaleWidth(p.profile, mm / width(p)) }, null, true, true)) notice = `Die Vase ist jetzt ${mm} mm breit. Rückgängig mit der Schaltfläche oben.`;
  },
  'set-height': (t) => {
    const mm = Number(t.dataset.v);
    if (tryStore({ ...store.cur.params, H: mm }, null, true, true)) notice = `Die Vase ist jetzt ${mm} mm hoch. Rückgängig mit der Schaltfläche oben.`;
  },
  'fix-support': () => work('Rechne die Form aus …', () => {
    const r = makeSupportFree(store.cur.params);
    if (r) { tryStore(r.params, null, true, true); notice = `${r.messages.join(' ')} Rückgängig mit der Schaltfläche oben.`.trim(); }
    else notice = 'Das lässt sich nicht von selbst lösen. Die Schulter flacher zeichnen oder die Höhe strecken.';
  }),
  'fix-stretch': () => work('Rechne die Höhe aus …', () => {
    const r = stretchHeight(store.cur.params);
    if (r) { tryStore(r.params, null, true, true); notice = `${r.messages.join(' ')} Rückgängig mit der Schaltfläche oben.`; }
    else notice = 'Strecken reicht nicht: Die Vase würde höher als 250 mm. Die Schulter flacher zeichnen.';
  }),
  'dl-proc-020': () => downloadProcess('020'),
  'dl-proc-016': () => downloadProcess('016'),
  'dl-filament': () => {
    const res = buildFilamentProfile(materialId);
    if (!res) return;
    download(res.json + '\n', 'application/json', res.filename);
    profStatus = `Filament-Einstellung (${res.label}) für Bambu Studio heruntergeladen.`;
    const s = root.querySelector('#prof-dl-status'); if (s) s.textContent = profStatus;
  },
  export: () => work('Bereite die Datei vor …', () => {
    if (analysis.walls.length || !analysis.fitsBed || analysis.stab.alpha < ALPHA_MIN_DEG) { notice = 'Der Export ist gesperrt, solange oben ein Problem steht.'; return; }
    try {
      const name = designName();
      const r = exportThreeMF(store.cur.params, name);
      const url = URL.createObjectURL(new Blob([r.bytes as BlobPart], { type: 'model/3mf' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: r.filename });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      notice = `Gespeichert: ${r.filename}`;
    } catch (e) { notice = (e as Error).message; }
  }),
};

function work(msg: string, fn: () => void): void {
  if (busy) return;
  busy = true; notice = msg; root.setAttribute('aria-busy', 'true'); draw();
  setTimeout(() => { try { fn(); } finally { busy = false; root.removeAttribute('aria-busy'); refresh(false); draw(); } }, 30);
}

// ---------- Ereignisse ----------
function build(): void {
  const mod = isMac ? 'Meta' : 'Control';
  root.innerHTML = `
<a class="skip" href="#sheet">Zum Werkstattblatt springen</a>
<header class="top"><div><h1>Vasen<wbr>werkstatt</h1><p class="tag">Zeichne deine Vase, drucke sie.</p></div>
<div class="undo"><button type="button" class="btn btn-quiet" data-act="undo" title="${isMac ? 'Cmd' : 'Strg'}+Z" aria-keyshortcuts="${mod}+Z">${icon(iconUndo)}Rückgängig</button><button type="button" class="btn btn-quiet" data-act="redo" title="${isMac ? 'Cmd' : 'Strg'}+Umschalt+Z" aria-keyshortcuts="${mod}+Shift+Z">${icon(iconRedo)}Wiederholen</button></div></header>
<main class="layout">
 <section class="stage" aria-label="Vorschau">
  <div class="seg-group tools" role="group" aria-label="Werkzeug"></div>
  <div id="stage-draw"></div>
  <div id="view3d-host" class="view3d-host"></div>
  <div class="view3d">
    <div class="view3d-bar"><button type="button" class="btn" data-act="rot-l" aria-label="Vase nach links rotieren" title="Nach links rotieren">${icon(iconOrbitL)}</button><button type="button" class="btn" data-act="rot-r" aria-label="Vase nach rechts rotieren" title="Nach rechts rotieren">${icon(iconOrbitR)}</button><button type="button" class="btn" data-act="view-reset" aria-label="Ansicht zurücksetzen" title="Ansicht zurücksetzen">${icon(iconReset)}</button><details class="colorpick"><summary class="btn" title="Farbe der Vorschau"><span class="swatch-dot"></span></summary><fieldset><legend>Farbe der Vorschau: <span id="color-name"></span></legend><div class="swatches">${COLORS.map((c) => `<label class="swatch-choice" title="${c.name}"><input type="radio" name="color" value="${c.id}"><span class="swatch-dot" style="--c:${c.hex}"></span><span class="sr-only">${c.name}</span></label>`).join('')}</div><p class="hint">Nur zur Ansicht. Gedruckt wird in der Farbe deines Filaments.</p></fieldset></details></div>
    <p id="view3d-help" class="hint">Ziehen auf der 3D-Seite dreht die Vase. Kippen und Zoomen geht in der Ansicht „Nur 3D-Modell“. Tasten: Pfeile drehen, + und − zoomen.</p>
    <details id="view3d-legend" class="legend" hidden><summary><span class="swatch-pair" aria-hidden="true"><span class="swatch swatch-amber"></span><span class="swatch swatch-red"></span></span>Stützen nötig${icon(iconInfo)}<span class="sr-only">: mehr erfahren</span></summary><p>Schraffierte Stellen hängen stark über. <strong>Gelb:</strong> steiler als 45°, mit voller Kühlung meist druckbar. <strong>Rot:</strong> steiler als 55°, hier im Slicer Baumstützen einschalten oder die Form anpassen.</p></details>
  </div>
  <p id="stage-label" class="sr-only"></p>
  <div class="result" tabindex="0" role="group" aria-labelledby="stage-label chips"><ul id="stage-facts" class="facts"></ul></div>
  <div id="status"></div>
  <div id="notice" class="notice" role="status"></div>
 </section>
 <div id="sheet" class="sheet" tabindex="-1">${sheetHtml()}</div>
</main>
<div id="live" class="sr-only" aria-live="polite"></div>
<footer class="foot-bar">Ein Werkzeug von lowkii studio · <a href="impressum.html" target="_blank">Impressum</a> · <a href="datenschutz.html" target="_blank">Datenschutz</a> · <a href="impressum.html#lizenzen" target="_blank">Lizenzen</a> · <a href="https://github.com/lowkii-studio/vasenwerkstatt" target="_blank">Quellcode</a></footer>`;
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (t?.tagName === 'A') e.preventDefault();
    if (!t || (t as HTMLButtonElement).disabled || t.getAttribute('aria-disabled') === 'true') return;
    void ACTIONS[t.dataset.act!]?.(t);
  });
  root.querySelector('#sheet')!.addEventListener('scroll', spy, { passive: true });
  spy();
  for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, closePopups);
  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'draft-name') { draftName = cleanName(el.value); const t = root.querySelector('input[name="tpl"][value="own"]')?.closest('label')?.querySelector('.choice-title'); if (t) t.textContent = draftName.trim() || 'Eigene Form'; syncHash(); return; }
    if (el.type !== 'range') return;
    lastDrag = Date.now();
    if (!dragging) { store.mark(); dragging = true; }
    const k = el.dataset.k!;
    const vt = surfValText(k, Number(el.value));
    if (vt) el.setAttribute('aria-valuetext', vt);
    if (k === 'potMm') { potMm = Number(el.value); fixTried = null; syncHash(); refresh(false); return; }
    let { params: next, note } = userField(store.cur.params, k, el.value);
    if (k.startsWith('pat.')) {
      try { const fit = fitPattern(store.cur.params, parseParams(next), k.slice(4), Number(el.step)); if (fit) { next = fit.params; note = fit.note; } } catch { /* ungültig: tryStore meldet */ }
    }
    if (tryStore(next, null, false, false) && note) { notice = note; draw(); }
  });
  root.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (el instanceof HTMLInputElement && el.type === 'file') {
      const f = el.files?.[0]; el.value = '';
      if (f) void f.text().then((t) => { try { loadDraft(decodeFile(t)); notice = `Geladen: ${f.name}`; } catch (err) { notice = (err as Error).message; } draw(); });
      return;
    }
    if (el.name === 'ratio') { keepRatio = (el as HTMLInputElement).checked; return; }
    if (el instanceof HTMLInputElement && el.type === 'range') { dragging = false; if (el.dataset.k === 'potMm') refresh(true); return; }
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (el.name === 'tpl') {
        if (el.value === 'own') { if (store.cur.templateId !== null) tryStore(store.cur.params, null, true, true); editor.setMode('draw'); return; }
        const t = TEMPLATES.find((x) => x.id === el.value)!; editor.setMode('grab'); return void tryStore(t.params, t.id, true, true);
      }
      if (el.name === 'pot') { potMm = Number(el.value); store.mark(); fixTried = null; syncHash(); return refresh(true); }
      if (el.name === 'purpose') { purposeId = el.value; potMm = potDefault(el.value); store.mark(); fixTried = null; syncHash(); return refresh(true); }
      if (el.name === 'color') { colorId = el.value; syncHash(); return draw(); }
      if (el.name === 'material') { materialId = el.value; syncHash(); return draw(); }
      if (el.name === 'pattern') return void tryStore({ ...store.cur.params, pattern: PATTERNS.find((x) => x.kind === el.value)!.start }, null, true, true);
      if (el.name === 'surface') {
        const kind = el.value as SurfaceKind;
        const surface = kind === 'glatt' ? { kind: 'glatt' as const } : { kind, ...SURFACE_DEFAULTS[kind] };
        return void tryStore({ ...store.cur.params, surface }, null, true, true);
      }
      return void tryStore(setField(store.cur.params, el.name, el.value), null, true, true); // walls, bottomLayers
    }
    const k = el.dataset.k;
    if (k && el.value !== '') { const u = userField(store.cur.params, k, el.value); if (tryStore(u.params, null, true, false) && u.note) { notice = u.note; draw(); } }
  });
  document.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(el instanceof HTMLInputElement && el.type === 'number')) {
      e.preventDefault(); (e.shiftKey ? ACTIONS.redo : ACTIONS.undo)!(el);
    }
  });
  window.addEventListener('hashchange', () => { const d = decodeHash(location.hash); if (d && encodeHash(d) !== encodeHash(draft())) { loadDraft(d); notice = 'Der Entwurf aus dem Link wurde geladen.'; draw(); } });
  root.addEventListener('toggle', (e) => { { const d = e.target as HTMLDetailsElement; if (d.classList.contains('tips')) tipsOpen = d.open; else if (d.classList.contains('precise')) preciseOpen = d.open; } }, true);
  editor = createEditor(root.querySelector('#stage-draw')!, {
    params: () => store.cur.params,
    pot: () => (purposeOf(purposeId).pot ? { potMm, purposeId } : null),
    set: (profile, o) => { if (o.drag) lastDrag = Date.now(); nextDelay = o.drag ? 300 : 0; return tryStore({ ...store.cur.params, profile }, null, o.record, o.structural); },
    setTwist: (deg, o) => { if (o.drag) lastDrag = Date.now(); nextDelay = o.drag ? 300 : 0; return tryStore({ ...store.cur.params, twistDeg: deg }, null, o.record, false); },
    mark: () => store.mark(),
    say: (m) => { notice = m; draw(); },
    drawEnd: () => { fixTried = null; scheduleFix(); },
    view: (f, v) => {
      preview?.front(v === 'split' && !mini ? f : null);
      const bar = root.querySelector<HTMLElement>('.view3d');
      if (bar && preview) bar.hidden = v === 'draw';
    },
  }, root.querySelector<HTMLElement>('.tools')!);
  const top = root.querySelector<HTMLElement>('.top')!;
  new ResizeObserver(() => root.style.setProperty('--top-h', `${top.offsetHeight}px`)).observe(top);
  const host3d = root.querySelector<HTMLElement>('#view3d-host')!;
  preview = createPreview(host3d);
  if (preview) { editor.mount(host3d, root.querySelector<HTMLElement>('.view3d-bar')!); root.querySelector('.editor-fig .view3d-bar')!.before(root.querySelector('#view3d-legend')!); } // Lesereihenfolge wie am Bildschirm
  else { host3d.remove(); editor.mount(null); root.querySelector('.view3d')!.innerHTML = '<p class="hint">Die 3D-Ansicht braucht WebGL und ist in diesem Browser nicht verfügbar. Zeichnung, Prüfungen und Export funktionieren trotzdem.</p>'; }
  // Schmale Bildschirme: scrollt die Zeichenfläche aus dem Bild, bleibt die 3D-Ansicht als Miniatur oben rechts sichtbar.
  const fig = root.querySelector<HTMLElement>('.editor-fig')!;
  const narrow = matchMedia('(min-width: 20.01rem) and (max-width: 61.99rem)'); // unter 20rem (200 % Zoom am Handy) verdeckt sie Text
  let figVisible = true;
  const applyMini = () => { mini = narrow.matches && !figVisible; host3d.classList.toggle('mini', mini); if (mini) host3d.setAttribute('aria-hidden', 'true'); else host3d.removeAttribute('aria-hidden'); editor.sync(); };
  new IntersectionObserver((e) => { figVisible = e[e.length - 1]!.isIntersecting; applyMini(); }).observe(fig);
  narrow.addEventListener('change', applyMini);
  host3d.addEventListener('click', () => { if (mini) fig.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); });
  refresh();
}

build();
