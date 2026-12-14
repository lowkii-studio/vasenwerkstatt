// Entwurf sichern und teilen (Plan 3.8): nur URL-Hash und Datei, nichts im Browser-Speicher, nichts über das Netz.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { parseParams, type VaseParams } from '../domain/params';
import { TEMPLATES } from '../domain/templates';
import { POT_MM_MAX, POT_MM_MIN } from '../domain/constants';
import { potDefault, PURPOSES } from '../domain/purposes';
import { COLORS, MATERIALS } from './materials';

export interface Draft { params: VaseParams; templateId: string | null; material: string; purpose: string; potMm: number; color: string; name: string }
/** Entwurfsname: ohne Steuerzeichen, höchstens 40 Zeichen. */
export const cleanName = (s: string) => s.replace(/[\u0000-\u001f<>]/g, '').slice(0, 40);
const APP = 'vasenwerkstatt';
const VERSION = 1;

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const body = (d: Draft, compact = false) => {
  const params = compact && d.params.surface?.kind === 'glatt'
    ? (({ surface: _s, ...rest }) => rest)(d.params)
    : d.params;
  return { app: APP, v: VERSION, params, templateId: d.templateId, material: d.material, purpose: d.purpose, potMm: d.potMm, color: d.color, name: d.name };
};

/** Text (Hash oder Datei) → geprüfter Entwurf. Wirft mit verständlicher Meldung. */
function fromText(text: string): Draft {
  let data: Record<string, unknown>;
  try { data = JSON.parse(text); } catch { throw new Error('Der Entwurf ist keine lesbare Datei.'); }
  if (!data || data.app !== APP) throw new Error('Das ist kein Entwurf der Vasenwerkstatt.');
  if (data.v !== VERSION) throw new Error('Dieser Entwurf stammt aus einer anderen Programmversion.');
  const templateId = typeof data.templateId === 'string' && TEMPLATES.some((t) => t.id === data.templateId) ? data.templateId : null;
  const material = MATERIALS.some((m) => m.id === data.material) ? (data.material as string) : MATERIALS[0]!.id;
  const purpose = PURPOSES.some((x) => x.id === data.purpose) ? (data.purpose as string) : PURPOSES[0]!.id;
  const potMm = typeof data.potMm === 'number' && data.potMm >= POT_MM_MIN && data.potMm <= POT_MM_MAX ? Math.round(data.potMm) : potDefault(purpose);
  const color = COLORS.some((c) => c.id === data.color) ? (data.color as string) : COLORS[0]!.id;
  const name = typeof data.name === 'string' ? cleanName(data.name) : '';
  return { params: parseParams(data.params), templateId, material, purpose, potMm, color, name };
}

export const encodeHash = (d: Draft) => `#d=${b64(deflateSync(strToU8(JSON.stringify(body(d, true)))))}`;
export function decodeHash(hash: string): Draft | null {
  const m = /^#d=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  try { return fromText(strFromU8(inflateSync(unb64(m[1]!)))); } catch { return null; }
}
export const encodeFile = (d: Draft) => JSON.stringify(body(d), null, 2);
export const decodeFile = fromText;
