// Grundmuster als Radialfunktion ρ(θ) mit analytischer 1. und 2. Ableitung (Plan 3.2).
export type PatternSpec =
  | { kind: 'kreis' }
  | { kind: 'polygon'; n: number; lambda: number }
  | { kind: 'welle'; k: number; a: number }
  | { kind: 'stern'; k: number; a: number; mu: number }
  | { kind: 'bluete'; k: number; a: number; delta: number }
  | { kind: 'zahnrad'; z: number; a: number; gamma: number };

export interface PatternValue { rho: number; d1: number; d2: number }

const TWO_PI = 2 * Math.PI;

/** Zähler/Nenner-Konstanten des verrundeten Polygons. */
function polygonConsts(n: number, lambda: number) {
  const A = Math.cos(Math.PI / n);
  const Rc = lambda * A;
  const d = 1 - lambda;
  const M = d + Rc;
  const bt = Math.atan2(Rc * Math.sin(Math.PI / n), d + Rc * Math.cos(Math.PI / n));
  return { A, Rc, d, M, bt };
}

/** Realer Eckenradius in mm bei Profilradius r: r · R_c / M. */
export function polygonCornerRadius(n: number, lambda: number, r: number): number {
  const { Rc, M } = polygonConsts(n, lambda);
  return (r * Rc) / M;
}

export function evalPattern(spec: PatternSpec, theta: number): PatternValue {
  switch (spec.kind) {
    case 'kreis':
      return { rho: 1, d1: 0, d2: 0 };

    case 'welle': {
      const { k, a } = spec;
      const u = k * theta;
      return { rho: 1 - a / 2 + (a / 2) * Math.cos(u), d1: -(a * k / 2) * Math.sin(u), d2: -(a * k * k / 2) * Math.cos(u) };
    }

    case 'stern': {
      const { k, a, mu } = spec;
      const u = k * theta;
      const c = Math.cos(u), c1 = -k * Math.sin(u), c2 = -k * k * c;
      const q = 1 - mu * mu * c * c; // > 0 weil mu < 1
      const s = Math.asin(mu);
      const f = Math.asin(mu * c) / s;
      const f1 = (mu * c1) / (s * Math.sqrt(q));
      const f2 = (mu / s) * (c2 / Math.sqrt(q) + (mu * mu * c * c1 * c1) / Math.pow(q, 1.5));
      return { rho: 1 - (a * (1 - f)) / 2, d1: (a / 2) * f1, d2: (a / 2) * f2 };
    }

    case 'bluete': {
      const { k, a, delta } = spec;
      const u = k * theta;
      const c = Math.cos(u), c1 = -k * Math.sin(u), c2 = -k * k * c;
      const g = Math.sqrt(0.5 * (1 + c) + delta * delta);
      const g1 = c1 / (4 * g);
      const g2 = c2 / (4 * g) - (c1 * c1) / (16 * g * g * g);
      const D = Math.sqrt(1 + delta * delta) - delta;
      return { rho: 1 - a + (a * (g - delta)) / D, d1: (a * g1) / D, d2: (a * g2) / D };
    }

    case 'zahnrad': {
      const { z, a, gamma } = spec;
      const u = z * theta;
      const c = Math.cos(u), c1 = -z * Math.sin(u), c2 = -z * z * c;
      const th = Math.tanh(gamma * c), tg = Math.tanh(gamma);
      const sech2 = 1 - th * th;
      const g = 0.5 + (0.5 * th) / tg;
      const g1 = (0.5 * gamma * sech2 * c1) / tg;
      const g2 = (0.5 / tg) * (gamma * sech2 * c2 - 2 * gamma * gamma * sech2 * th * c1 * c1);
      return { rho: 1 - a * (1 - g), d1: a * g1, d2: a * g2 };
    }

    case 'polygon': {
      const { n, lambda } = spec;
      const { A, Rc, d, M, bt } = polygonConsts(n, lambda);
      const per = TWO_PI / n;
      const shifted = theta + Math.PI / n;
      const beta = shifted - per * Math.floor(shifted / per) - Math.PI / n; // [−π/n, π/n)
      const ab = Math.abs(beta);
      if (ab <= bt) {
        const sb = Math.sin(beta), cb = Math.cos(beta);
        const S = Math.sqrt(Rc * Rc - d * d * sb * sb);
        return {
          rho: (d * cb + S) / M,
          d1: (-d * sb - (d * d * sb * cb) / S) / M,
          d2: (-d * cb - (d * d * Math.cos(2 * beta)) / S - (d ** 4 * sb * sb * cb * cb) / (S * S * S)) / M,
        };
      }
      const psi = Math.PI / n - ab;
      const cp = Math.cos(psi), sp = Math.sin(psi);
      const sgn = beta < 0 ? -1 : 1;
      return { rho: A / (M * cp), d1: (-sgn * A * sp) / (M * cp * cp), d2: (A * (1 + sp * sp)) / (M * cp * cp * cp) };
    }
  }
}
