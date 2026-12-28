import { isActive, type Show } from './show';
import { isCue, LIMITS, type Column, type Cue, type Id, type Row, type Rundown } from './types';

/** Every change to a rundown is one of these. Nothing else may write to the document. */
export type Command =
  | { type: 'rename'; name: string }
  | { type: 'setDate'; date: string }
  | { type: 'setShowStart'; sec: number }
  | { type: 'insert'; rows: Row[]; before: Id | null }
  | { type: 'remove'; ids: Id[] }
  | { type: 'move'; ids: Id[]; before: Id | null }
  | { type: 'patchCues'; ids: Id[]; patch: Partial<Omit<Cue, 'kind' | 'id' | 'cells'>> }
  | { type: 'setTitle'; id: Id; title: string }
  | { type: 'setCell'; id: Id; column: Id; value: string }
  | { type: 'addColumn'; column: Column }
  | { type: 'patchColumn'; id: Id; patch: Partial<Omit<Column, 'id'>> }
  | { type: 'removeColumn'; id: Id };

const clip = (text: string, max: number) => text.slice(0, max);

function insertAt(rows: Row[], before: Id | null, added: Row[]): Row[] {
  const i = before === null ? -1 : rows.findIndex((r) => r.id === before);
  return i < 0 ? [...rows, ...added] : [...rows.slice(0, i), ...added, ...rows.slice(i)];
}

/** Pure. Returns the same object when nothing changed, which is how no-op edits stay out of undo. */
export function apply(doc: Rundown, cmd: Command): Rundown {
  switch (cmd.type) {
    case 'rename': {
      const name = clip(cmd.name.trim(), LIMITS.name) || 'Untitled rundown';
      return name === doc.name ? doc : { ...doc, name };
    }
    case 'setDate':
      return cmd.date === doc.date ? doc : { ...doc, date: cmd.date };
    case 'setShowStart': {
      // The first cue and the show start are one fact, so moving one clears the other's override.
      const first = doc.rows.find((r): r is Cue => isCue(r) && !r.skip);
      if (cmd.sec === doc.startSec && (first?.hardStart ?? null) === null) return doc;
      return {
        ...doc,
        startSec: cmd.sec,
        rows: doc.rows.map((r) => (r === first && r.hardStart !== null ? { ...r, hardStart: null } : r)),
      };
    }
    case 'insert': {
      const room = LIMITS.rows - doc.rows.length;
      if (room <= 0 || cmd.rows.length === 0) return doc;
      return { ...doc, rows: insertAt(doc.rows, cmd.before, cmd.rows.slice(0, room)) };
    }
    case 'remove': {
      const ids = new Set(cmd.ids);
      const rows = doc.rows.filter((r) => !ids.has(r.id));
      return rows.length === doc.rows.length ? doc : { ...doc, rows };
    }
    case 'move': {
      const ids = new Set(cmd.ids);
      const moving = doc.rows.filter((r) => ids.has(r.id));
      if (moving.length === 0) return doc;
      // Dropping onto one of the moving rows means "before whatever follows it that stays put".
      let anchor = cmd.before;
      if (anchor !== null && ids.has(anchor)) {
        const from = doc.rows.findIndex((r) => r.id === anchor);
        anchor = doc.rows.slice(from).find((r) => !ids.has(r.id))?.id ?? null;
      }
      const rows = insertAt(doc.rows.filter((r) => !ids.has(r.id)), anchor, moving);
      return rows.every((r, i) => r === doc.rows[i]) ? doc : { ...doc, rows };
    }
    case 'patchCues': {
      const ids = new Set(cmd.ids);
      const keys = Object.keys(cmd.patch) as (keyof typeof cmd.patch)[];
      let changed = false;
      const rows = doc.rows.map((r) => {
        if (!isCue(r) || !ids.has(r.id) || keys.every((k) => r[k] === cmd.patch[k])) return r;
        changed = true;
        return { ...r, ...cmd.patch };
      });
      return changed ? { ...doc, rows } : doc;
    }
    case 'setTitle': {
      const title = clip(cmd.title, LIMITS.name);
      const row = doc.rows.find((r) => r.id === cmd.id);
      if (!row || row.title === title) return doc;
      return { ...doc, rows: doc.rows.map((r) => (r === row ? { ...r, title } : r)) };
    }
    case 'setCell': {
      const value = clip(cmd.value, LIMITS.text);
      const row = doc.rows.find((r) => r.id === cmd.id);
      if (!row || !isCue(row) || !doc.columns.some((c) => c.id === cmd.column)) return doc;
      if ((row.cells[cmd.column] ?? '') === value) return doc;
      const next = { ...row, cells: { ...row.cells, [cmd.column]: value } };
      return { ...doc, rows: doc.rows.map((r) => (r === row ? next : r)) };
    }
    case 'addColumn':
      return doc.columns.length >= LIMITS.columns ? doc : { ...doc, columns: [...doc.columns, cmd.column] };
    case 'patchColumn':
      return { ...doc, columns: doc.columns.map((c) => (c.id === cmd.id ? { ...c, ...cmd.patch } : c)) };
    case 'removeColumn':
      return {
        ...doc,
        columns: doc.columns.filter((c) => c.id !== cmd.id),
        rows: doc.rows.map((r) => {
          if (!isCue(r) || !(cmd.id in r.cells)) return r;
          const { [cmd.id]: _gone, ...cells } = r.cells;
          return { ...r, cells };
        }),
      };
  }
}

/** The cue on air must stay in the plan. Checked for commands, and again for undo and redo. */
export function blockedByShow(after: Rundown, show: Show): string | null {
  if (!isActive(show)) return null;
  const onAir = after.rows.find((r) => r.id === show.cueId);
  if (!onAir) return 'That cue is on air. Move to the next cue before you delete it.';
  if (isCue(onAir) && onAir.skip) return "That cue is on air, so it can't be skipped.";
  return null;
}
