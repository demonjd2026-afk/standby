import { apply, blockedByShow, type Command } from '../domain/commands';
import { buildSchedule, type Schedule } from '../domain/schedule';
import { readRundown, readShow } from '../domain/schema';
import { isActive, tick, type Show } from '../domain/show';
import type { Rundown } from '../domain/types';
import type { Envelope, Library } from './library';

export interface Snapshot {
  doc: Rundown;
  schedule: Schedule;
  show: Show;
  canUndo: boolean;
  canRedo: boolean;
  save: 'saved' | 'saving' | 'failed';
}

/** The slice of BroadcastChannel we use. */
export interface Wire {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
}

interface Step { doc: Rundown; label: string; mergeKey: string | null; at: number }

const HISTORY = 200;
const MERGE_MS = 900;
const SAVE_MS = 250;

/**
 * One open rundown. Owns the document, the live show, undo, saving and the link to other
 * windows. React only reads snapshots and calls these methods.
 */
export class Session {
  private listeners = new Set<() => void>();
  private past: Step[] = [];
  private future: Step[] = [];
  private rev: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private snap: Snapshot;

  constructor(
    private readonly library: Library,
    envelope: Envelope,
    show: Show,
    private readonly wire: Wire | null = null,
    private readonly now: () => number = Date.now,
  ) {
    this.rev = envelope.rev;
    this.snap = {
      doc: envelope.doc, schedule: buildSchedule(envelope.doc), show, canUndo: false, canRedo: false, save: 'saved',
    };
    if (wire) wire.onmessage = (event) => this.receive(event.data);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.snap;

  /** Returns a reason when refused, else null. Same mergeKey in quick succession = one undo step. */
  dispatch(cmd: Command, label: string, mergeKey: string | null = null): string | null {
    const before = this.snap.doc;
    const doc = apply(before, cmd);
    if (doc === before) return null;
    const blocked = blockedByShow(doc, this.snap.show);
    if (blocked) return blocked;
    const last = this.past.at(-1);
    const at = this.now();
    if (last && mergeKey !== null && last.mergeKey === mergeKey && at - last.at < MERGE_MS) last.at = at;
    else this.past = [...this.past, { doc: before, label, mergeKey, at }].slice(-HISTORY);
    this.future = [];
    this.commit(doc);
    return null;
  }

  undo() { return this.travel('past', 'future'); }
  redo() { return this.travel('future', 'past'); }

  setShow(change: (show: Show, snap: Snapshot, now: number) => Show): void {
    const show = change(this.snap.show, this.snap, this.now());
    if (show === this.snap.show) return;
    const ok = this.library.saveShow(this.snap.doc.id, show);
    this.wire?.postMessage({ type: 'show', show });
    this.emit({ show, ...(ok ? {} : { save: 'failed' as const }) });
  }

  /** Called on a timer. Only does work when a cue is due to start by itself. */
  tick(): void {
    if (isActive(this.snap.show)) this.setShow((show, { doc, schedule }, now) => tick(doc, schedule, show, now));
  }

  /** Write now: used before the page goes away. */
  flush = () => {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    const ok = this.library.save({ rev: this.rev, savedAt: this.now(), doc: this.snap.doc });
    this.emit({ save: ok ? 'saved' : 'failed' });
  };

  close(): void { this.flush(); this.wire?.close(); this.listeners.clear(); }

  private travel(from: 'past' | 'future', to: 'past' | 'future'): { label: string } | { blocked: string } | null {
    const step = this[from].at(-1);
    if (!step) return null;
    const blocked = blockedByShow(step.doc, this.snap.show);
    if (blocked) return { blocked: 'That would remove the cue on air. Move to the next cue first.' };
    this[from] = this[from].slice(0, -1);
    this[to] = [...this[to], { ...step, doc: this.snap.doc, mergeKey: null }];
    this.commit(step.doc);
    return { label: step.label };
  }

  private commit(doc: Rundown): void {
    this.rev += 1;
    this.wire?.postMessage({ type: 'doc', rev: this.rev, doc });
    this.emit({ doc, schedule: buildSchedule(doc), save: 'saving' });
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(this.flush, SAVE_MS);
  }

  private receive(data: unknown): void {
    if (typeof data !== 'object' || data === null || !('type' in data)) return;
    if (data.type === 'doc' && 'doc' in data && 'rev' in data && typeof data.rev === 'number') {
      const doc = readRundown(data.doc);
      if (!doc || doc.id !== this.snap.doc.id || data.rev < this.rev) return;
      this.rev = data.rev;
      // Undoing here could silently revert the other window's work, so history starts again.
      this.past = [];
      this.future = [];
      if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
      this.emit({ doc, schedule: buildSchedule(doc), save: 'saved' });
    } else if (data.type === 'show' && 'show' in data) {
      this.emit({ show: readShow(data.show, this.snap.doc) });
    }
  }

  private emit(change: Partial<Snapshot>): void {
    this.snap = { ...this.snap, ...change, canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
    for (const listener of this.listeners) listener();
  }
}
