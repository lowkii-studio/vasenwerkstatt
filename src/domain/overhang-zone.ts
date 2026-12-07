// Hilfsbereich beim Ziehen eines Profilpunkts: wo darf er liegen, damit die Wand zu den Nachbarpunkten höchstens 45° steil ist
// (Näherung mit Geraden; die genaue Prüfung macht die Überhangmessung am Netz).
export type RZ = readonly [number, number]; // [Radius mm, Höhe mm]

type Plane = [number, number, number]; // a·r + b·z ≤ c

function clip(poly: RZ[], [a, b, c]: Plane): RZ[] {
  const out: RZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
    const dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 0) out.push(p);
    if (dp * dq < 0) { const t = dp / (dp - dq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  return out;
}

/** Fläche, in der der Punkt zwischen `below` (Punkt darunter) und `above` (Punkt darüber, sonst Oberkante `zTop`) frei von Stützen bleibt. */
export function freeZone(below: RZ, above: RZ | null, zTop: number, rMin: number, rMax: number, slope = 1): RZ[] {
  const [rb, zb] = below, zt = above ? above[1] : zTop;
  let poly: RZ[] = [[rMin, zb], [rMax, zb], [rMax, zt], [rMin, zt]];
  // r − rb ≤ slope·(z − zb) und rb − r ≤ slope·(z − zb)
  poly = clip(poly, [1, -slope, rb - slope * zb]);
  poly = clip(poly, [-1, -slope, -rb - slope * zb]);
  if (above) {
    const [ra, za] = above;
    poly = clip(poly, [1, slope, ra + slope * za]);   // r − ra ≤ slope·(za − z)
    poly = clip(poly, [-1, slope, -ra + slope * za]); // ra − r ≤ slope·(za − z)
  }
  return poly;
}
