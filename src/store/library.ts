import { readRundown, readShow } from '../domain/schema';
import { buildSchedule } from '../domain/schedule';
import { IDLE, isActive, type Show } from '../domain/show';
import { isCue, type Id, type Rundown } from '../domain/types';

/** The part of localStorage we use, so tests can pass in one that fails on purpose. */
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const DOC = 'standby:v1:doc:';
const SHOW = 'standby:v1:show:';
const DAMAGED = 'standby:v1:damaged:';

export interface Envelope { rev: number; savedAt: number; doc: Rundown }
export interface Summary {
  id: Id; name: string; date: string; start: number; duration: number; cues: number; savedAt: number; live: boolean;
}
export type LoadResult =
  | { status: 'ok'; envelope: Envelope; show: Show }
  | { status: 'missing' }
  | { status: 'damaged'; raw: string };

const parse = (raw: string): unknown => { try { return JSON.parse(raw); } catch { return undefined; } };

function openEnvelope(raw: string): Envelope | null {
  const data = parse(raw);
  if (typeof data !== 'object' || data === null || !('doc' in data)) return null;
  const doc = readRundown(data.doc);
  if (!doc) return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    rev: num('rev' in data ? data.rev : 0), savedAt: num('savedAt' in data ? data.savedAt : 0), doc,
  };
}

export class Library {
  constructor(private readonly store: Store) {}

  load(id: Id): LoadResult {
    const raw = this.read(DOC + id);
    if (raw === null) return { status: 'missing' };
    const envelope = openEnvelope(raw);
    if (!envelope || envelope.doc.id !== id) {
      // Keep the unreadable bytes. The user can still download them.
      this.write(DAMAGED + id, raw);
      return { status: 'damaged', raw };
    }
    const show = this.read(SHOW + id);
    return { status: 'ok', envelope, show: show === null ? IDLE : readShow(parse(show), envelope.doc) };
  }

  /** false means the browser refused (storage full or blocked); the caller must tell the user. */
  save(envelope: Envelope): boolean { return this.write(DOC + envelope.doc.id, JSON.stringify(envelope)); }

  saveShow(id: Id, show: Show): boolean {
    if (show.status !== 'idle') return this.write(SHOW + id, JSON.stringify(show));
    this.drop(SHOW + id);
    return true;
  }

  remove(id: Id): void { this.drop(DOC + id); this.drop(SHOW + id); }

  list(): Summary[] {
    const out: Summary[] = [];
    let ids: string[] = [];
    try {
      ids = Array.from({ length: this.store.length }, (_, i) => this.store.key(i) ?? '')
        .filter((k) => k.startsWith(DOC)).map((k) => k.slice(DOC.length));
    } catch { /* storage blocked: an empty list is the honest answer */ }
    for (const id of ids) {
      const found = this.load(id);
      if (found.status !== 'ok') continue;
      const { doc, savedAt } = found.envelope;
      const plan = buildSchedule(doc);
      out.push({
        id, name: doc.name, date: doc.date, start: plan.start, duration: plan.end - plan.start,
        cues: doc.rows.filter(isCue).length, savedAt, live: isActive(found.show),
      });
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }

  private read(key: string): string | null { try { return this.store.getItem(key); } catch { return null; } }
  private write(key: string, value: string): boolean {
    try { this.store.setItem(key, value); return true; } catch { return false; }
  }
  private drop(key: string): void { try { this.store.removeItem(key); } catch { /* nothing to undo */ } }
}
