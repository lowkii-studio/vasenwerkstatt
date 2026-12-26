// Netz für die Grafikkarte: Punkte werden geteilt und weich beleuchtet, nur an echten Kanten und Überhanggrenzen getrennt.
// Rein rechnerisch (ohne Three.js), damit es im Worker läuft und die Bedienung nicht blockiert.
import { OVERHANG_HINT_DEG, OVERHANG_SUPPORT_DEG } from '../domain/constants';
import type { Mesh } from '../domain/mesh';

export interface Zeichennetz {
  pos: Float32Array; normal: Float32Array; index: Uint32Array;
  over: Uint8Array;            // Überhangstufe: 0 ok, 1 Grenzbereich (>45°), 2 Stützen (>55°)
  durch: Float32Array | null;  // Lampenschirm: wie hell die Wand hier leuchtet
  relief: Float32Array | null; // 0 Grund … 1 Spitze
  flagged: boolean;
  H: number; size: number;     // Höhe und größte Ausdehnung in mm
}

const KANTE = Math.cos((40 * Math.PI) / 180); // steilere Knicke bleiben scharf

/**
 * `relief`: Reliefhöhe je Punkt des Netzes. `glatteInnenwand`: Schirm ohne Rippen und Löcher innen; die Innenwand
 * sieht man kaum, dort reicht ein Sechzehntel der Dreiecke. Fase und Boden zählen nicht als Überhang (wie maxOverhangDeg).
 */
export function zeichennetz(m: Mesh, chamfer: number, relief: Float32Array | null = null, glatteInnenwand = false): Zeichennetz {
  const { positions: P, ranges, N, zOut } = m, halb = zOut.length * N, schirm = P.length === 6 * halb;
  let T = m.indices, innenVon = ranges.inner[0], innenBis = ranges.inner[1];
  if (glatteInnenwand && schirm) {
    const ringe = zOut.flatMap((z, j) => (z < 6 || j % 4 === 0 || j === zOut.length - 1 ? [j] : [])), neu: number[] = []; // unten liegt die Auflageschräge
    for (let r = 0; r < ringe.length - 1; r++) for (let i = 0; i < N; i += 4) {
      const a = halb + ringe[r]! * N, b = halb + ringe[r + 1]! * N, k = Math.min(N, i + 4) % N;
      neu.push(a + i, b + k, a + k, a + i, b + i, b + k);
    }
    const vorn = T.subarray(0, 3 * innenVon), hinten = T.subarray(3 * innenBis), alle = new Uint32Array(vorn.length + neu.length + hinten.length);
    alle.set(vorn); alle.set(neu, vorn.length); alle.set(hinten, vorn.length + neu.length);
    T = alle; innenBis = innenVon + neu.length / 3;
  }

  const n = T.length, index = new Uint32Array(n);
  // Je Netzpunkt eine Liste von Zeichenpunkten: einer reicht, solange die Flächen ringsum ähnlich stehen.
  const kopf = new Int32Array(P.length / 3).fill(-1);
  let platz = Math.ceil(P.length / 3 * 1.5) + 1024, zahl = 0, flagged = false;
  let quelle = new Uint32Array(platz), weiter = new Int32Array(platz), over = new Uint8Array(platz), S = new Float32Array(3 * platz);
  const groesser = () => {
    platz *= 2;
    const a = new Uint32Array(platz), b = new Int32Array(platz), c = new Uint8Array(platz), d = new Float32Array(3 * platz);
    a.set(quelle); b.set(weiter); c.set(over); d.set(S); quelle = a; weiter = b; over = c; S = d;
  };
  for (let t = 0; t < n; t += 3) {
    const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3, tri = t / 3;
    const e1x = P[b]! - P[a]!, e1y = P[b + 1]! - P[a + 1]!, e1z = P[b + 2]! - P[a + 2]!;
    const e2x = P[c]! - P[a]!, e2y = P[c + 1]! - P[a + 1]!, e2z = P[c + 2]! - P[a + 2]!;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    let stufe = 0;
    const innen = tri >= innenVon && tri < innenBis;
    if (len > 1e-12 && nz < 0 && (innen || (tri >= ranges.outer[0] && tri < ranges.outer[1] && Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) > chamfer + 1e-4))) {
      const beta = Math.asin(Math.min(1, -nz / len)) * (180 / Math.PI);
      stufe = beta > OVERHANG_SUPPORT_DEG ? 2 : beta > OVERHANG_HINT_DEG ? 1 : 0;
      if (stufe) flagged = true;
    }
    for (let k = 0; k < 3; k++) {
      const v = T[t + k]!;
      let q = kopf[v]!;
      for (; q >= 0; q = weiter[q]!) {
        if (over[q] !== stufe) continue;
        const x = S[3 * q]!, y = S[3 * q + 1]!, z = S[3 * q + 2]!;
        if (x * nx + y * ny + z * nz >= KANTE * len * Math.sqrt(x * x + y * y + z * z)) break;
      }
      if (q < 0) {
        if (zahl === platz) groesser();
        q = zahl++; quelle[q] = v; over[q] = stufe; weiter[q] = kopf[v]!; kopf[v] = q;
      }
      S[3 * q]! += nx; S[3 * q + 1]! += ny; S[3 * q + 2]! += nz;
      index[t + k] = q;
    }
  }

  const pos = new Float32Array(3 * zahl), normal = new Float32Array(3 * zahl), durch = schirm ? new Float32Array(zahl) : null, hoehe = relief ? new Float32Array(zahl) : null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let q = 0; q < zahl; q++) {
    const v = quelle[q]!, l = Math.hypot(S[3 * q]!, S[3 * q + 1]!, S[3 * q + 2]!) || 1;
    for (let d = 0; d < 3; d++) {
      const x = P[3 * v + d]!;
      pos[3 * q + d] = x; normal[3 * q + d] = S[3 * q + d]! / l;
      if (x < min[d]!) min[d] = x;
      if (x > max[d]!) max[d] = x;
    }
    if (hoehe) hoehe[q] = relief![v]!;
    if (durch) { // Außen- und Innenpunkte im selben Raster: dünne Wand leuchtet heller als dicke
      const k = v % halb, d = Math.hypot(P[k * 3]! - P[(halb + k) * 3]!, P[k * 3 + 1]! - P[(halb + k) * 3 + 1]!);
      durch[q] = Math.min(1.5, Math.max(0.2, Math.exp((m.w - d) / 1.2))); // ponytail: Näherung wie in material.ts, ungemessen
    }
  }
  return { pos, normal, index, over: over.slice(0, zahl), durch, relief: hoehe, flagged, H: max[2]!, size: Math.max(max[2]!, max[0]! - min[0]!, max[1]! - min[1]!) };
}

/** Speicher, der ohne Kopie aus dem Worker übergeben wird. */
export const speicher = (z: Zeichennetz): ArrayBuffer[] => [z.pos, z.normal, z.index, z.over, z.durch, z.relief].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []));
