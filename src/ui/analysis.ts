// Prüfungen für die Anzeige: ein Durchlauf in Vorschau-Auflösung.
import { maxOverhangDeg, supportStatus, wallIssues, type SupportStatus, type WallIssue } from '../domain/checks';
import { H_MAX } from '../domain/constants';
import { bbox, capacity, meshVolume } from '../domain/measure';
import { buildMesh, type Mesh } from '../domain/mesh';
import type { VaseParams } from '../domain/params';
import { stability, type Stability } from '../domain/stability';

export interface Analysis {
  size: [number, number, number];
  capacityMl: number;
  volumeCm3: number;
  maxBeta: number;
  support: SupportStatus;
  stab: Stability;
  walls: WallIssue[];
  fitsBed: boolean;
  mesh: Mesh;
}

export function analyze(p: VaseParams): Analysis {
  const mesh = buildMesh(p, 'preview');
  const size = bbox(mesh).size as [number, number, number];
  const beta = maxOverhangDeg(mesh, p.chamfer);
  return {
    size,
    capacityMl: capacity(mesh) / 1000,
    volumeCm3: meshVolume(mesh) / 1000,
    maxBeta: beta,
    support: supportStatus(beta),
    stab: stability(p, mesh),
    walls: wallIssues(p, 'preview'),
    fitsBed: size.every((s) => s <= H_MAX + 1e-6),
    mesh,
  };
}
