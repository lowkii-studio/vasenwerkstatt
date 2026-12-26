// VaseParams + zod-Schema: Vertrauensgrenze für URL-Hash und Datei (Plan 4).
import { z } from 'zod';
import {
  BOTTOM_LAYERS_MAX, BOTTOM_LAYERS_MIN, H_MAX, H_MIN, LAYER_MM, NOZZLE_LINE_MM, PROFILE_DT_MIN,
  PROFILE_POINTS_MAX, PROFILE_POINTS_MIN, R_MAX, R_MIN, SURFACE_DENSITY_MAX, SURFACE_DENSITY_MIN,
  SURFACE_DEPTH_MAX, SURFACE_DEPTH_MIN, WALLS_MAX, WALLS_MIN,
} from './constants';
import type { BodySpec } from './body';
import type { PatternSpec } from './pattern';
import { ACTIVE_SURFACE_KINDS, type SurfaceSpec } from './surface';

const int = (a: number, b: number) => z.number().int().min(a).max(b);
const num = (a: number, b: number) => z.number().min(a).max(b);

const patternSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('kreis') }),
  z.object({ kind: z.literal('polygon'), n: int(3, 12), lambda: num(0.05, 1) }),
  z.object({ kind: z.literal('welle'), k: int(6, 64), a: num(0, 0.65) }),
  z.object({ kind: z.literal('stern'), k: int(3, 16), a: num(0, 0.65), mu: num(0.85, 0.98) }),
  z.object({ kind: z.literal('bluete'), k: int(3, 16), a: num(0, 0.65), delta: num(0.05, 0.25) }),
  z.object({ kind: z.literal('zahnrad'), z: int(6, 48), a: num(0, 0.55), gamma: num(2, 8) }),
]);

const profileSchema = z
  .array(z.object({ t: num(0, 1), r: num(R_MIN, R_MAX), m: z.number().finite().optional() }))
  .min(PROFILE_POINTS_MIN).max(PROFILE_POINTS_MAX)
  .superRefine((pts, ctx) => {
    if (pts[0]?.t !== 0 || pts[pts.length - 1]?.t !== 1) ctx.addIssue({ code: 'custom', message: 'Das Profil muss bei t = 0 beginnen und bei t = 1 enden.' });
    for (let i = 1; i < pts.length; i++) {
      if (pts[i]!.t - pts[i - 1]!.t < PROFILE_DT_MIN - 1e-12) ctx.addIssue({ code: 'custom', message: 'Profilpunkte liegen zu dicht beieinander.' });
    }
  });

const surfaceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('glatt') }),
  ...ACTIVE_SURFACE_KINDS.map((kind) =>
    z.object({
      kind: z.literal(kind),
      depth: num(SURFACE_DEPTH_MIN, SURFACE_DEPTH_MAX),
      density: int(SURFACE_DENSITY_MIN, SURFACE_DENSITY_MAX),
    }),
  ),
]).default({ kind: 'glatt' });

export const vaseParamsSchema = z
  .object({
    H: num(H_MIN, H_MAX),
    profile: profileSchema,
    pattern: patternSchema,
    surface: surfaceSchema,
    twistDeg: num(-360, 360),
    twistEase: z.enum(['linear', 'smooth']),
    walls: int(WALLS_MIN, WALLS_MAX),
    bottomLayers: int(BOTTOM_LAYERS_MIN, BOTTOM_LAYERS_MAX),
    chamfer: num(0, 1.4),
  })
  .superRefine((p, ctx) => {
    if (p.chamfer > p.bottomLayers * LAYER_MM - LAYER_MM + 1e-9) {
      ctx.addIssue({ code: 'custom', path: ['chamfer'], message: 'Die Fase darf höchstens so hoch sein wie der Boden minus eine Schicht.' });
    }
  });

export type VaseParams = Omit<z.infer<typeof vaseParamsSchema>, 'pattern' | 'surface'> & {
  pattern: PatternSpec;
  surface?: SurfaceSpec;
  body?: BodySpec; // nur Wildwuchs; die Vasenwerkstatt setzt es nie
};

const LABEL: Record<string, string> = {
  H: 'Höhe', profile: 'Profil', pattern: 'Grundmuster', surface: 'Oberfläche', twistDeg: 'Drehung', twistEase: 'Drehungsverlauf',
  walls: 'Wände', bottomLayers: 'Bodenschichten', chamfer: 'Bettfase', t: 'Profilhöhe', r: 'Profilbreite',
  kind: 'Muster', n: 'Ecken', lambda: 'Verrundung', k: 'Anzahl', a: 'Tiefe', mu: 'Spitzenrundung', delta: 'Taltiefe', z: 'Zähne', gamma: 'Flankensteilheit',
  depth: 'Tiefe', density: 'Dichte',
};

/** Verständliche deutsche Meldung (kein Zod-Englisch in der Oberfläche). */
function describe(issue: z.core.$ZodIssue): string {
  if (issue.code === 'custom') return issue.message;
  const path = issue.path.filter((x) => typeof x === 'string').map((x) => LABEL[x as string] ?? String(x));
  const where = path.length ? path.join(' › ') : 'Entwurf';
  return `${where}: Der Wert fehlt oder liegt außerhalb des erlaubten Bereichs.`;
}

/** Wirft bei ungültigen Werten (Fehlertext für die Oberfläche, kein stiller Fallback). */
export function parseParams(input: unknown): VaseParams {
  const r = vaseParamsSchema.safeParse(input);
  if (!r.success) throw new Error([...new Set(r.error.issues.map(describe))].join(' '));
  return r.data as VaseParams;
}

/** Für URL-Hash und Entwurfsdatei: Text → geprüfte Parameter. */
export function parseParamsJson(text: string): VaseParams {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Der Entwurf ist keine lesbare Datei.'); }
  return parseParams(data);
}

export const wallThickness = (p: VaseParams) => p.walls * NOZZLE_LINE_MM;
export const floorThickness = (p: VaseParams) => p.bottomLayers * LAYER_MM;

/** Anzahl Perioden des Musters (Netz-Nθ wird darauf aufgerundet). */
export function patternCount(s: PatternSpec): number {
  switch (s.kind) {
    case 'kreis': return 1;
    case 'polygon': return s.n;
    case 'zahnrad': return s.z;
    default: return s.k;
  }
}
