import { newId } from './ids';
import { buildSchedule } from './schedule';
import { formatClock, formatSegments, isoDate, parseClock, parseDuration } from './time';
import { isCue, LIMITS, type Column, type Cue, type Row, type Rundown } from './types';

/** RFC 4180: quoted fields, doubled quotes, line breaks inside quotes, CRLF or LF. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const text = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = false;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Spreadsheets run cells that begin with these characters as formulas, so they are defused. */
const defuse = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

export function toCsv(doc: Rundown): string {
  const { slots } = buildSchedule(doc);
  const lines = [['Type', 'Number', 'Start', 'Pinned', 'Duration', 'Title', 'Subtitle', ...doc.columns.map((c) => c.name)]];
  for (const row of doc.rows) {
    if (!isCue(row)) { lines.push(['Heading', '', '', '', '', row.title, '']); continue; }
    const slot = slots.get(row.id)!;
    lines.push([
      row.skip ? 'Skipped' : 'Cue', String(slot.number), formatClock(slot.start), row.hardStart === null ? '' : 'yes',
      formatSegments(row.duration), row.title, row.subtitle, ...doc.columns.map((c) => row.cells[c.id] ?? ''),
    ]);
  }
  return lines.map((l) => l.map((f) => quote(defuse(f))).join(',')).join('\r\n');
}

const KNOWN = ['type', 'number', 'start', 'pinned', 'duration', 'title', 'subtitle'];

/** Needs a header row with at least Title. Unknown headers become columns. */
export function fromCsv(input: string, name: string): { doc: Rundown; warnings: string[] } | { error: string } {
  const [header, ...body] = parseCsv(input);
  if (!header) return { error: 'The file is empty.' };
  const heads = header.map((h) => h.trim().toLowerCase());
  const col = (key: string) => heads.indexOf(key);
  if (col('title') < 0) return { error: 'The first row needs a “Title” heading.' };
  const restore = (v: string) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
  const extra = heads.flatMap((h, i) => (h && !KNOWN.includes(h) ? [i] : [])).slice(0, LIMITS.columns);
  const columns: Column[] = extra.map((i) => ({
    id: newId(), name: header[i]!.trim().slice(0, 60), type: heads[i] === 'script' ? 'script' : 'text', width: 200, options: [],
  }));
  const warnings: string[] = [];
  let startSec: number | null = null;
  const rows = body.slice(0, LIMITS.rows).map((line, n): Row => {
    const get = (key: string) => restore((line[col(key)] ?? '').trim());
    const id = newId();
    const title = get('title').slice(0, LIMITS.name);
    if (get('type').toLowerCase() === 'heading') return { kind: 'heading', id, title };
    const duration = parseDuration(get('duration') || '0');
    if (duration === null) warnings.push(`Row ${n + 2}: couldn't read the duration “${get('duration')}”, so it is 0.`);
    const start = parseClock(get('start'));
    if (startSec === null && start !== null) startSec = start;
    const cells: Cue['cells'] = {};
    extra.forEach((i, c) => { const v = restore(line[i] ?? '').slice(0, LIMITS.text); if (v) cells[columns[c]!.id] = v; });
    return {
      kind: 'cue', id, title, subtitle: get('subtitle').slice(0, LIMITS.name), duration: duration ?? 0,
      hardStart: get('pinned').toLowerCase() === 'yes' ? start : null,
      auto: false, skip: get('type').toLowerCase() === 'skipped', color: 'none', cells,
    };
  });
  if (body.length > LIMITS.rows) warnings.push(`Only the first ${LIMITS.rows} rows were imported.`);
  return { doc: { id: newId(), name: name || 'Imported rundown', date: isoDate(new Date()), startSec: startSec ?? 9 * 3600, columns, rows }, warnings };
}
