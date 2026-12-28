import { isId, newId } from './ids';
import { IDLE, type LogEntry, type Show } from './show';
import { DAY } from './time';
import { COLORS, LIMITS, type Color, type Column, type Cue, type Row, type Rundown } from './types';

/**
 * The only door for data from outside: saved storage, another window, an imported file.
 * It copies known fields one by one, so unknown keys, wrong types and huge values never get in.
 */
type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const int = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
const realDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};

function readColumn(raw: unknown, seen: Set<string>): Column | null {
  if (!isObject(raw)) return null;
  const id = isId(raw.id) && !seen.has(raw.id) ? raw.id : newId();
  seen.add(id);
  const options = Array.isArray(raw.options) ? raw.options : [];
  return {
    id,
    name: text(raw.name, 60, 'Column') || 'Column',
    type: raw.type === 'select' || raw.type === 'script' ? raw.type : 'text',
    width: int(raw.width, 120, 640, 200),
    options: options.slice(0, LIMITS.options).map((o) => text(o, 60)).filter(Boolean),
  };
}

function readRow(raw: unknown, columns: Column[], seen: Set<string>): Row | null {
  if (!isObject(raw)) return null;
  const id = isId(raw.id) && !seen.has(raw.id) ? raw.id : newId();
  seen.add(id);
  const title = text(raw.title, LIMITS.name);
  if (raw.kind === 'heading') return { kind: 'heading', id, title };
  const source = isObject(raw.cells) ? raw.cells : {};
  const cells: Cue['cells'] = {};
  for (const { id: column } of columns) {
    const value = Object.hasOwn(source, column) ? text(source[column], LIMITS.text) : '';
    if (value) cells[column] = value;
  }
  return {
    kind: 'cue', id, title, cells,
    subtitle: text(raw.subtitle, LIMITS.name),
    duration: int(raw.duration, 0, LIMITS.duration, 0),
    hardStart: raw.hardStart === null || raw.hardStart === undefined ? null : int(raw.hardStart, 0, DAY - 1, 0),
    auto: raw.auto === true,
    skip: raw.skip === true,
    color: COLORS.includes(raw.color as Color) ? (raw.color as Color) : 'none',
  };
}

export function readRundown(raw: unknown): Rundown | null {
  if (!isObject(raw) || !Array.isArray(raw.rows) || !Array.isArray(raw.columns)) return null;
  if (!realDate(raw.date)) return null;
  const seen = new Set<string>();
  const columns = raw.columns.slice(0, LIMITS.columns)
    .map((c) => readColumn(c, seen)).filter((c): c is Column => c !== null);
  const rows = raw.rows.slice(0, LIMITS.rows)
    .map((r) => readRow(r, columns, seen)).filter((r): r is Row => r !== null);
  return {
    id: isId(raw.id) ? raw.id : newId(),
    name: text(raw.name, LIMITS.name, 'Untitled rundown') || 'Untitled rundown',
    date: raw.date,
    startSec: int(raw.startSec, 0, DAY - 1, 9 * 3600),
    columns,
    rows,
  };
}

const moment = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** A show that points at a cue which no longer exists is dropped rather than half-restored. */
export function readShow(raw: unknown, doc: Rundown): Show {
  if (!isObject(raw) || !moment(raw.startedAt) || typeof raw.offsetMs !== 'number') return IDLE;
  const known = new Set(doc.rows.map((r) => r.id));
  const log: LogEntry[] = (Array.isArray(raw.log) ? raw.log : []).flatMap((e: unknown) =>
    isObject(e) && isId(e.cueId) && moment(e.startedAt) && moment(e.endedAt)
      ? [{ cueId: e.cueId, startedAt: e.startedAt, endedAt: e.endedAt }] : []);
  const common = {
    mode: raw.mode === 'live' ? ('live' as const) : ('rehearsal' as const),
    offsetMs: raw.offsetMs, startedAt: raw.startedAt, log,
  };
  if (raw.status === 'ended' && moment(raw.endedAt)) {
    return { ...common, status: 'ended', endedAt: raw.endedAt, delta: int(raw.delta, -1e7, 1e7, 0) };
  }
  if ((raw.status !== 'running' && raw.status !== 'paused') || !isId(raw.cueId) || !known.has(raw.cueId)) return IDLE;
  if (!moment(raw.cueStartedAt)) return IDLE;
  const adjust: Record<string, number> = {};
  if (isObject(raw.adjust)) {
    for (const [id, v] of Object.entries(raw.adjust)) if (known.has(id)) adjust[id] = int(v, -DAY, DAY, 0);
  }
  const paused = raw.status === 'paused' && moment(raw.pausedAt);
  return {
    ...common,
    status: paused ? 'paused' : 'running',
    cueId: raw.cueId,
    cueStartedAt: raw.cueStartedAt,
    pausedMs: typeof raw.pausedMs === 'number' ? Math.max(0, raw.pausedMs) : 0,
    pausedAt: paused ? (raw.pausedAt as number) : null,
    nextId: isId(raw.nextId) && known.has(raw.nextId) ? raw.nextId : null,
    adjust,
  };
}
