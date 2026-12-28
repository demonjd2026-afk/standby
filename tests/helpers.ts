import type { Cue, Row, Rundown } from '../src/domain/types';
import type { Store } from '../src/store/library';

export const cue = (id: string, duration: number, more: Partial<Cue> = {}): Cue => ({
  kind: 'cue', id: id.padEnd(4, 'x'), title: id, subtitle: '', duration, hardStart: null, auto: false, skip: false, color: 'none', cells: {}, ...more,
});
export const doc = (rows: Row[], startSec = 36_000): Rundown =>
  ({ id: 'docdoc', name: 'Test', date: '2026-12-28', startSec, columns: [{ id: 'col1', name: 'Notes', type: 'text', width: 200, options: [] }], rows });

export class MemoryStore implements Store {
  map = new Map<string, string>();
  full = false;
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.full) throw new DOMException('full', 'QuotaExceededError'); this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

/** Small seeded generator, so a failing random case can be replayed. */
export function random(seed: number) {
  let s = seed;
  return (max: number) => { s = (s * 1_664_525 + 1_013_904_223) >>> 0; return Math.floor((s / 2 ** 32) * max); };
}
