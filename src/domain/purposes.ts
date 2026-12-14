// Zweck-Abfrage (Plan 3.10): Mindestmaße und Wasserhinweis je Verwendung. Zahlen sind Tuningknöpfe, bitte hier anpassen.
import {
  R_MAX, H_MAX, POT_BOTTOM_RATIO, POT_HEIGHT_RATIO, POT_CLEARANCE_MM, POT_MM_MIN, POT_MM_MAX,
  ORCHID_BOTTOM_GAP_MM, ORCHID_HEIGHT_RATIO,
} from './constants';
import { innerPoints, makeCtx, outerRing } from './contour';
import { thetaCount, zLevels } from './mesh';
import { floorThickness, parseParams, wallThickness, type VaseParams } from './params';

export interface Purpose {
  id: string; name: string; note: string;
  water: 'ja' | 'nein' | 'egal';
  minOpeningMm: number; // Innendurchmesser an der engsten Stelle oberhalb des Bodens
  minHeightMm: number;
  templates: string[];  // Vorlagen, die dazu passen
  pot?: { sizesMm: number[]; defaultMm: number }; // Innentopf wird abgefragt
}

export const PURPOSES: Purpose[] = [
  { id: 'unbekannt', name: 'Weiß ich noch nicht', note: 'Du formst frei, die Werkstatt stellt nichts ein.', water: 'egal', minOpeningMm: 0, minHeightMm: 0, templates: [] },
  { id: 'schnittblumen', name: 'Schnittblumen mit Wasser', note: 'Wasser in der Vase. Öffnung mind. 50 mm, Höhe mind. 120 mm.', water: 'ja', minOpeningMm: 50, minHeightMm: 120, templates: ['bauchig', 'tulpe', 'zylinder'] },
  { id: 'topf', name: 'Pflanze im Topf (Übertopf)', note: 'Der Topf steht in der Vase, kein Wasser darin. Du wählst die Topfgröße.', water: 'nein', minOpeningMm: 0, minHeightMm: 0, templates: ['zylinder', 'bauchig'], pot: { sizesMm: [80, 105, 120, 130, 140, 150, 170, 190, 210, 230], defaultMm: 120 } },
  { id: 'orchidee', name: 'Orchidee im Topf', note: 'Gängige Orchideentöpfe: 9, 12 oder 14 cm. Unten verjüngt mit 2 cm Luft für Wurzeln und Abtropfwasser.', water: 'nein', minOpeningMm: 0, minHeightMm: 0, templates: ['bauchig', 'zylinder'], pot: { sizesMm: [90, 120, 140], defaultMm: 120 } },
  { id: 'trocken', name: 'Trockenblumen', note: 'Kein Wasser. Schmale Öffnung ab 40 mm, Höhe mind. 150 mm.', water: 'nein', minOpeningMm: 40, minHeightMm: 150, templates: ['flasche-schlanker-hals', 'schulterform'] },
  { id: 'stifte', name: 'Stifte und Kleinkram', note: 'Kein Wasser. Öffnung mind. 60 mm, Höhe mind. 90 mm.', water: 'nein', minOpeningMm: 60, minHeightMm: 90, templates: ['zylinder'] },
  { id: 'deko', name: 'Nur Deko', note: 'Keine Mindestmaße.', water: 'egal', minOpeningMm: 0, minHeightMm: 0, templates: [] },
];
export const purposeOf = (id: string) => PURPOSES.find((p) => p.id === id) ?? PURPOSES[0]!;

/** Engster Innendurchmesser (mm) oberhalb des Innenbodens, in Vorschau-Auflösung. */
export function innerOpeningMm(p: VaseParams): number {
  const ctx = makeCtx(p), N = thetaCount(p, 'preview'), w = wallThickness(p);
  const { z, jb } = zLevels(p, 'preview');
  let rmin = Infinity;
  for (let j = jb; j < z.length; j++) {
    const { qx, qy } = innerPoints(outerRing(ctx, z[j]!, N), w);
    for (let i = 0; i < N; i++) rmin = Math.min(rmin, Math.hypot(qx[i]!, qy[i]!));
  }
  return 2 * rmin;
}

export const potDefault = (id: string) => purposeOf(id).pot?.defaultMm ?? 120;
export const potRange = [POT_MM_MIN, POT_MM_MAX] as const;

export function potSpec(purposeId: string, potMm: number) {
  const isOrchid = purposeId === 'orchidee';
  return {
    bottomGapMm: isOrchid ? ORCHID_BOTTOM_GAP_MM : 0,
    potH: potMm * (isOrchid ? ORCHID_HEIGHT_RATIO : POT_HEIGHT_RATIO),
  };
}

/** Kegeltopf (Randdurchmesser `potMm`): kleinster Abstand zur Innenwand in mm (negativ = passt nicht), und nötige Höhe. Bei Orchidee mit 20 mm Luft darunter. */
export function potFit(p: VaseParams, potMm: number, purposeId = 'topf'): { clearance: number; neededH: number } {
  const ctx = makeCtx(p), N = thetaCount(p, 'preview'), w = wallThickness(p);
  const { z, jb } = zLevels(p, 'preview');
  const { bottomGapMm, potH } = potSpec(purposeId, potMm);
  const base = z[jb]! + bottomGapMm;
  let clearance = Infinity;
  for (let j = jb; j < z.length; j++) {
    if (z[j]! < base - 1e-6) continue;
    const s = Math.min(1, (z[j]! - base) / potH);
    const rPot = (potMm / 2) * (POT_BOTTOM_RATIO + (1 - POT_BOTTOM_RATIO) * s);
    const { qx, qy } = innerPoints(outerRing(ctx, z[j]!, N), w);
    let rmin = Infinity;
    for (let i = 0; i < N; i++) rmin = Math.min(rmin, Math.hypot(qx[i]!, qy[i]!));
    clearance = Math.min(clearance, rmin - rPot);
  }
  return { clearance, neededH: base + potH };
}

export interface PurposeIssue { code: 'oeffnung' | 'hoehe' | 'topf'; message: string }
export function purposeIssues(purposeId: string, p: VaseParams, potMm = potDefault(purposeId)): PurposeIssue[] {
  const pu = purposeOf(purposeId), out: PurposeIssue[] = [];
  if (pu.pot) {
    const f = potFit(p, potMm, purposeId);
    if (f.neededH > p.H + 0.5) out.push({ code: 'hoehe', message: `Für einen Topf mit ${Math.round(potMm / 10)} cm${purposeId === 'orchidee' ? ' (inkl. 2 cm Luft darunter)' : ''} sollte die Vase mindestens ${Math.ceil(f.neededH)} mm hoch sein.` });
    if (f.clearance < POT_CLEARANCE_MM - 0.5) out.push({ code: 'topf', message: `Ein Topf mit ${Math.round(potMm / 10)} cm passt nicht hinein. Innen fehlen ${(POT_CLEARANCE_MM - f.clearance).toFixed(0)} mm Luft.` });
    return out;
  }
  if (pu.minHeightMm > p.H + 1e-6) out.push({ code: 'hoehe', message: `Für ${pu.name} sollte die Vase mindestens ${pu.minHeightMm} mm hoch sein.` });
  if (pu.minOpeningMm > 0 && innerOpeningMm(p) < pu.minOpeningMm - 0.5) out.push({ code: 'oeffnung', message: `Für ${pu.name} muss die Öffnung innen mindestens ${pu.minOpeningMm} mm weit sein.` });
  return out;
}

export interface PurposeFix { params: VaseParams; note: string }
/** Höhe anheben; Profil weiten (Topf: ganze Kontur nach außen, Orchidee: unten verjüngt für 20 mm Luft; sonst nur enge Punkte). Null, wenn nichts zu tun ist oder es nicht geht. */
export function fitToPurpose(purposeId: string, p: VaseParams, potMm = potDefault(purposeId)): PurposeFix | null {
  const pu = purposeOf(purposeId);
  let q = p; const notes: string[] = [];
  const done = () => (notes.length ? { params: q, note: notes.join(' ') } : null);
  const needH = pu.pot ? Math.ceil(potFit(q, potMm, purposeId).neededH) : pu.minHeightMm;
  if (needH > q.H && needH <= H_MAX) { q = parseParams({ ...q, H: needH }); notes.push(`Die Vase wurde auf ${needH} mm Höhe gestreckt (${pu.pot ? `Topf ${Math.round(potMm / 10)} cm` : pu.name}).`); }
  const enough = (x: VaseParams) => (pu.pot ? potFit(x, potMm, purposeId).clearance >= POT_CLEARANCE_MM : innerOpeningMm(x) >= pu.minOpeningMm);
  if ((pu.pot || pu.minOpeningMm > 0) && !enough(q)) {
    if (purposeId === 'orchidee') {
      const w = wallThickness(q);
      const { bottomGapMm, potH } = potSpec(purposeId, potMm);
      const potBase = floorThickness(q) + bottomGapMm;
      const rPotAtZ = (z: number) => {
        const s = Math.min(1, Math.max(0, (z - potBase) / potH));
        return (potMm / 2) * (POT_BOTTOM_RATIO + (1 - POT_BOTTOM_RATIO) * s);
      };
      const rFootMax = Math.max(20, (potMm * POT_BOTTOM_RATIO) / 2 + w - 3);
      const buildOrchid = (extra: number) => {
        const pts = q.profile.map((pt) => ({ t: pt.t, r: pt.r }));
        if (pts[0]!.r > rFootMax) pts[0]!.r = Math.round(rFootMax * 10) / 10;
        const seatT = Math.min(0.25, Math.max(0.12, potBase / q.H));
        if (!pts.some((pt) => pt.t > 0.05 && pt.t < 0.35) && pts.length < 12) {
          pts.splice(1, 0, { t: Math.round(seatT * 1000) / 1000, r: pts[0]!.r });
        }
        for (let i = 1; i < pts.length; i++) {
          const z = pts[i]!.t * q.H;
          if (z >= potBase - 2) {
            const need = Math.min(R_MAX, Math.ceil((rPotAtZ(z) + w + POT_CLEARANCE_MM + extra) * 10) / 10);
            pts[i]!.r = Math.max(pts[i]!.r, need);
          }
        }
        return parseParams({ ...q, profile: pts });
      };
      for (const extra of [0.5, 1.5, 3, 5]) {
        try {
          const cand = buildOrchid(extra);
          if (enough(cand)) {
            q = cand;
            notes.push(`Die Vase wurde für den ${Math.round(potMm / 10)}-cm-Orchideentopf angepasst (unten verjüngt mit 2 cm Luft).`);
            return done();
          }
        } catch { /* nächsten Aufschlag probieren */ }
      }
      return done();
    }

    // Topf: alle Radien um dasselbe Maß vergrößern, sonst würde aus jeder Form ein Zylinder.
    // Öffnung: nur die zu engen Punkte anheben.
    const rs = q.profile.map((pt) => pt.r);
    const widen = (v: number) => parseParams({ ...q, profile: q.profile.map((pt) => ({ t: pt.t, r: pu.pot ? Math.min(R_MAX, pt.r + v) : Math.max(pt.r, v) })) });
    let bad = pu.pot ? 0 : Math.min(...rs), good = pu.pot ? R_MAX - Math.min(...rs) : R_MAX;
    try {
      if (!enough(widen(good))) return done();
      for (let i = 0; i < 12 && good - bad > 0.1; i++) {
        const m = (good + bad) / 2;
        let okm = false; try { okm = enough(widen(m)); } catch { /* zu eng */ }
        if (okm) good = m; else bad = m;
      }
      q = widen(Math.ceil(good * 10) / 10);
      notes.push(pu.pot ? `Die Vase wurde insgesamt breiter gemacht, damit der ${Math.round(potMm / 10)}-cm-Topf mit ${POT_CLEARANCE_MM} mm Luft hineinpasst.` : `Die Öffnung wurde auf mindestens ${pu.minOpeningMm} mm innen geweitet (Zweck: ${pu.name}).`);
    } catch { return done(); }
  }
  return done();
}
