// Zustand mit Undo/Redo (Snapshots, max. 100). URL-Hash und Dateien folgen in Aufgabe 9.
import { parseParams, type VaseParams } from '../domain/params';
import { TEMPLATES } from '../domain/templates';

export interface Snapshot { params: VaseParams; templateId: string | null }
const MAX = 100;

export class Store {
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  cur: Snapshot;
  private listeners: (() => void)[] = [];

  constructor(initial: Snapshot) { this.cur = initial; }

  subscribe(f: () => void) { this.listeners.push(f); }
  private emit() { this.listeners.forEach((f) => f()); }

  /** Neuer Zustand (wird geprüft). Wirft mit verständlicher Meldung; der alte Zustand bleibt. `record: false` für Zwischenschritte beim Ziehen. */
  set(params: unknown, templateId: string | null = null, record = true): void {
    const next = { params: parseParams(params), templateId };
    if (record) { this.past.push(this.cur); if (this.past.length > MAX) this.past.shift(); this.future = []; }
    this.cur = next;
    this.emit();
  }
  /** Beginn einer Ziehaktion: einen Undo-Schritt anlegen. */
  mark() { this.past.push(this.cur); if (this.past.length > MAX) this.past.shift(); this.future = []; }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  undo() { const s = this.past.pop(); if (!s) return; this.future.push(this.cur); this.cur = s; this.emit(); }
  redo() { const s = this.future.pop(); if (!s) return; this.past.push(this.cur); this.cur = s; this.emit(); }
}

export const defaultSnapshot = (): Snapshot => ({ params: parseParams(TEMPLATES[1]!.params), templateId: TEMPLATES[1]!.id });
