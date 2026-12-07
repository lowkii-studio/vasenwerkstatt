// Volumen, Fassungsvermögen, Hüllquader, Bodenfläche (Plan 3.6).
import { signedVolume, type Mesh } from './mesh';

export const meshVolume = (m: Mesh) => signedVolume(m.positions, m.indices);

export function bbox(m: Mesh) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = m.positions[i + k]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v;
  }
  return { min: lo, max: hi, size: hi.map((h, k) => h - lo[k]!) };
}

/** Innenraum (Innenboden + Innenmantel + Deckel bei z = H) in mm³ per Divergenzsatz. */
export function capacity(m: Mesh): number {
  const { positions: P, indices: T, ranges: r } = m;
  // Innenmantel und Innenboden zeigen in den Hohlraum (aus dem Material heraus): für den Hohlraum umgekehrt.
  const inner = -signedVolume(P, T, r.inner[0], r.inner[1]);
  const floor = -signedVolume(P, T, r.innerFloor[0], r.innerFloor[1]);
  // Deckel bei z = H: Fächer um (0,0,H), Normale +z. Beitrag je Dreieck: (1/6)·H·2·Fläche.
  const N = m.N, nO = m.zOut.length, nI = nO - m.jb, H = m.zOut[nO - 1]!;
  let area = 0;
  const base = (nO + nI - 1) * N;
  for (let i = 0; i < N; i++) {
    const a = (base + i) * 3, b = (base + ((i + 1) % N)) * 3;
    area += 0.5 * (P[a]! * P[b + 1]! - P[b]! * P[a + 1]!);
  }
  return inner + floor + (H * area) / 3; // Fächer in z = H: H·Fläche/3
}

/** Fläche des Fußabdrucks (Polygon O(0,*)). */
export function baseArea(m: Mesh): number {
  let area = 0;
  for (let i = 0; i < m.N; i++) {
    const a = i * 3, b = ((i + 1) % m.N) * 3;
    area += 0.5 * (m.positions[a]! * m.positions[b + 1]! - m.positions[b]! * m.positions[a + 1]!);
  }
  return area;
}
