import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromCsv, parseCsv, toCsv } from '../src/domain/csv';
import { awardsNight } from '../src/domain/samples';
import { buildSchedule } from '../src/domain/schedule';
import { readRundown } from '../src/domain/schema';
import { startShow } from '../src/domain/show';
import type { Row } from '../src/domain/types';
import { Library } from '../src/store/library';
import { Session, type Wire } from '../src/store/session';
import { cue, doc, MemoryStore, random } from './helpers';

let store: MemoryStore;
let library: Library;
let clock = 1_000_000;
const open = (rows: Row[] = [cue('aaaa', 60), cue('bbbb', 60), cue('cccc', 60)], wire: Wire | null = null) =>
  new Session(library, { rev: 1, savedAt: 0, doc: doc(rows) }, { status: 'idle' }, wire, () => clock);
const ids = (s: Session) => s.getSnapshot().doc.rows.map((r) => r.id).join();

beforeEach(() => { vi.useFakeTimers(); store = new MemoryStore(); library = new Library(store); clock = 1_000_000; });

describe('undo', () => {
  it('undoes and redoes a move', () => {
    const s = open();
    s.dispatch({ type: 'move', ids: ['cccc'], before: 'aaaa' }, 'move');
    expect(ids(s)).toBe('cccc,aaaa,bbbb');
    s.undo(); expect(ids(s)).toBe('aaaa,bbbb,cccc');
    s.redo(); expect(ids(s)).toBe('cccc,aaaa,bbbb');
  });
  it('merges quick edits to one field into one step', () => {
    const s = open();
    for (const title of ['H', 'He', 'Hey']) { clock += 100; s.dispatch({ type: 'setTitle', id: 'aaaa', title }, 'edit', 'aaaa'); }
    s.undo();
    expect(s.getSnapshot().doc.rows[0]!.title).toBe('aaaa');
    expect(s.getSnapshot().canUndo).toBe(false);
  });
  it('keeps no-op edits out of history', () => {
    const s = open();
    s.dispatch({ type: 'setTitle', id: 'aaaa', title: 'aaaa' }, 'edit');
    s.dispatch({ type: 'move', ids: ['aaaa'], before: 'aaaa' }, 'move');
    expect(s.getSnapshot().canUndo).toBe(false);
  });
  it('returns to the start after 180 random edits', () => {
    const r = random(11);
    const s = open(Array.from({ length: 12 }, (_, i) => cue(`row${i}`, 60)));
    const before = s.getSnapshot().doc;
    let steps = 0;
    for (let i = 0; i < 180; i += 1) {
      const rows = s.getSnapshot().doc.rows;
      const any = () => rows[r(rows.length)]?.id ?? 'none';
      const kind = r(4);
      if (kind === 0) s.dispatch({ type: 'move', ids: [any(), any()], before: r(5) ? any() : null }, 'm');
      else if (kind === 1) s.dispatch({ type: 'insert', rows: [cue(`n${i}n`, r(100))], before: any() }, 'i');
      else if (kind === 2 && rows.length > 3) s.dispatch({ type: 'remove', ids: [any()] }, 'r');
      else s.dispatch({ type: 'patchCues', ids: [any()], patch: { duration: r(999) } }, 'p');
      const now = s.getSnapshot().doc.rows.map((x) => x.id);
      expect(new Set(now).size).toBe(now.length);
    }
    while (s.undo()) steps += 1;
    expect(steps).toBeGreaterThan(100);
    expect(s.getSnapshot().doc).toEqual(before);
  });
  it('will not delete, skip or undo away the cue on air', () => {
    const s = open();
    s.dispatch({ type: 'insert', rows: [cue('newx', 60)], before: 'aaaa' }, 'add');
    s.setShow((_, snap, now) => startShow(snap.doc, snap.schedule, now, 'rehearsal'));
    expect(s.dispatch({ type: 'remove', ids: ['newx'] }, 'delete')).toMatch(/on air/);
    expect(s.dispatch({ type: 'patchCues', ids: ['newx'], patch: { skip: true } }, 'skip')).toMatch(/on air/);
    expect(s.undo()).toHaveProperty('blocked');
  });
});

describe('saving', () => {
  it('saves after a pause and loads back the same', () => {
    const s = open();
    s.dispatch({ type: 'rename', name: 'Gala' }, 'rename');
    expect(s.getSnapshot().save).toBe('saving');
    vi.advanceTimersByTime(300);
    expect(s.getSnapshot().save).toBe('saved');
    const back = library.load('docdoc');
    expect(back.status === 'ok' && back.envelope.doc).toEqual(s.getSnapshot().doc);
  });
  it('says so when storage is full, and keeps the work in memory', () => {
    const s = open();
    store.full = true;
    s.dispatch({ type: 'rename', name: 'Gala' }, 'rename');
    s.flush();
    expect(s.getSnapshot()).toMatchObject({ save: 'failed', doc: { name: 'Gala' } });
  });
  it('sets damaged data aside instead of overwriting it', () => {
    store.setItem('standby:v1:doc:docdoc', '{"rev":3,"doc":{"rows":');
    expect(library.load('docdoc').status).toBe('damaged');
    expect(store.getItem('standby:v1:damaged:docdoc')).toContain('"rev":3');
    expect(library.list()).toEqual([]);
  });
});

describe('two windows', () => {
  const pair = () => {
    const a: Wire = { onmessage: null, close() {}, postMessage: (data) => b.onmessage?.({ data: structuredClone(data) }) };
    const b: Wire = { onmessage: null, close() {}, postMessage: (data) => a.onmessage?.({ data: structuredClone(data) }) };
    return [open(undefined, a), open(undefined, b)] as const;
  };
  it('share edits and the running show', () => {
    const [a, b] = pair();
    a.dispatch({ type: 'rename', name: 'From A' }, 'rename');
    expect(b.getSnapshot().doc.name).toBe('From A');
    b.setShow((_, snap, now) => startShow(snap.doc, snap.schedule, now, 'rehearsal'));
    expect(a.getSnapshot().show).toEqual(b.getSnapshot().show);
  });
  it('ignore junk messages', () => {
    const wire: Wire = { onmessage: null, close() {}, postMessage() {} };
    const s = open(undefined, wire);
    const before = s.getSnapshot();
    for (const data of [null, 5, {}, { type: 'doc', rev: 99, doc: {} }, { type: 'doc', rev: 0, doc: before.doc }]) wire.onmessage!({ data });
    expect(s.getSnapshot().doc).toBe(before.doc);
  });
});

describe('importing', () => {
  it('cleans hostile JSON', () => {
    const evil = JSON.parse(`{"id":"../../x","name":"N","date":"2026-12-28","startSec":-5,"extra":1,
      "columns":[{"id":"__proto__","name":"P","width":99999},{"id":"constructor"}],
      "rows":[{"kind":"cue","id":"__proto__","title":7,"duration":1e99,"color":"url(x)","cells":{"__proto__":{"a":1}}},null,3]}`) as unknown;
    const d = readRundown(evil)!;
    expect(d.id).toMatch(/^[a-z0-9]{12}$/);
    expect(d).not.toHaveProperty('extra');
    expect(d.startSec).toBe(0);
    expect(d.columns[0]).toMatchObject({ width: 640 });
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]).toMatchObject({ title: '', duration: 86_399, color: 'none' });
    expect(({} as Record<string, unknown>).a).toBeUndefined();
    for (const bad of [null, [], {}, { rows: [], columns: [], date: '2026-02-31' }]) expect(readRundown(bad)).toBeNull();
  });
  it('parses awkward CSV', () => {
    expect(parseCsv('\uFEFFa,"b ""q"", c"\r\n"line\nbreak",\n\n')).toEqual([['a', 'b "q", c'], ['line\nbreak', '']]);
  });
  it('round-trips the sample through CSV with the same times', () => {
    const d = awardsNight();
    const back = fromCsv(toCsv(d), d.name);
    if ('error' in back) throw new Error(back.error);
    const shape = (x: typeof d) => { const s = buildSchedule(x); return x.rows.map((r) => [r.kind, r.title, s.slots.get(r.id)?.start, s.slots.get(r.id)?.gap]); };
    expect(shape(back.doc)).toEqual(shape(d));
    expect(back.warnings).toEqual([]);
  });
  it('defuses spreadsheet formulas and restores them on import', () => {
    const d = doc([cue('aaaa', 60, { title: '=HYPERLINK("http://x")' })]);
    const csv = toCsv(d);
    expect(csv).toContain(`"'=HYPERLINK`);
    const back = fromCsv(csv, 'x');
    expect('doc' in back && back.doc.rows[0]!.title).toBe('=HYPERLINK("http://x")');
  });
  it('explains bad files', () => {
    expect(fromCsv('', 'x')).toEqual({ error: 'The file is empty.' });
    expect(fromCsv('a,b\n1,2', 'x')).toHaveProperty('error');
    expect(fromCsv('Title,Duration\nHi,soon', 'x')).toMatchObject({ warnings: [expect.stringContaining('Row 2')] });
  });
});
