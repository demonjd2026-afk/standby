import { Columns3, Crosshair, Heading as HeadingIcon, Plus, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { Command } from '../domain/commands';
import { newId } from '../domain/ids';
import { emptyCue } from '../domain/samples';
import { cueUp, elapsedMs, isActive, liveDuration, project, type ActiveShow } from '../domain/show';
import { clockOf } from '../domain/time';
import { isCue, LIMITS, type Column, type Cue, type Id, type Row } from '../domain/types';
import type { Session, Snapshot } from '../store/session';
import { CueRow, HeadingRow, type RowActions, type Edit } from './CueRow';
import { calm, useEvent, useGlide, useNow } from './hooks';
import { Popover } from './Popover';
import { useToast } from './Toasts';

export interface GridState {
  selected: Set<Id>;
  setSelected: (ids: Set<Id>) => void;
  run: (cmd: Command, label: string, merge?: string | null) => boolean;
  /** Set by the palette or show bar to ask for a cue to be shown. */
  jump: { id: Id; n: number } | null;
}
interface Props extends GridState { session: Session; snap: Snapshot }

/** A heading travels with the cues under it. */
export function withSection(rows: Row[], id: Id): Id[] {
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0 || isCue(rows[i]!)) return [id];
  const rest = rows.slice(i + 1);
  const stop = rest.findIndex((r) => !isCue(r));
  return [id, ...(stop < 0 ? rest : rest.slice(0, stop)).map((r) => r.id)];
}

export function Grid({ session, snap, selected, setSelected, run, jump }: Props) {
  const { doc, schedule, show } = snap;
  const live = isActive(show) ? show : null;
  const say = useToast();
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState<Set<Id>>(new Set());
  const [active, setActive] = useState<{ id: Id; col: string } | null>(null);
  const [editing, setEditing] = useState<({ id: Id } & Edit) | null>(null);
  const [follow, setFollow] = useState(true);
  const [drag, setDrag] = useState<{ ids: Id[]; before: Id | null; y: number } | null>(null);
  const lastPick = useRef<Id | null>(null);
  const pending = useRef<string | null>(null);

  const second = useNow(1000, live !== null);
  const plan = live ? project(doc, schedule, live, second) : null;
  const played = useMemo(() => new Set(show.status === 'idle' ? [] : show.log.map((e) => e.cueId)), [show]);

  const visible = useMemo(() => {
    let hide = false;
    return doc.rows.filter((r) => { if (!isCue(r)) { hide = folded.has(r.id); return true; } return !hide; });
  }, [doc.rows, folded]);
  const cols = useMemo(() => ['num', 'start', 'dur', 'title', ...doc.columns.map((c) => c.id)], [doc.columns]);
  useGlide(body, visible.map((r) => r.id).join());

  // Exactly one cell is in the tab order. If the active one is gone, it is the first.
  const activeRow = active && visible.some((r) => r.id === active.id) ? active.id : (visible[0]?.id ?? null);
  const activeCol = active && activeRow === active.id ? active.col : 'title';

  const focusCell = (id: Id, col: string) => {
    pending.current = `${id}:${col}`;
    setActive({ id, col });
  };
  // Move focus in the same step as the render, before the next key can arrive. Waiting a frame
  // let a fast typist's next key land on the wrong row.
  useLayoutEffect(() => {
    if (pending.current === null) return;
    const el = body.current?.querySelector<HTMLElement>(`[data-cell="${pending.current}"]`);
    pending.current = null;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  const step = (id: Id, col: string, dy: number, dx: number) => {
    const y = Math.max(0, Math.min(visible.length - 1, visible.findIndex((r) => r.id === id) + dy));
    const row = visible[y];
    if (!row) return;
    const x = Math.max(0, Math.min(cols.length - 1, cols.indexOf(col) + dx));
    const to = cols[x]!;
    focusCell(row.id, isCue(row) || to === 'num' ? to : 'title');
  };

  const addCue = (before: Id | null) => {
    const cue = emptyCue();
    if (run({ type: 'insert', rows: [cue], before }, 'Added a cue')) { focusCell(cue.id, 'title'); setEditing({ id: cue.id, col: 'title' }); }
  };
  const after = (id: Id) => doc.rows[doc.rows.findIndex((r) => r.id === id) + 1]?.id ?? null;
  const reveal = (id: Id) => {
    const i = doc.rows.findIndex((r) => r.id === id);
    const head = doc.rows.slice(0, i).findLast((r) => !isCue(r));
    if (head && folded.has(head.id)) setFolded((f) => { const n = new Set(f); n.delete(head.id); return n; });
  };
  const nudgeRow = (id: Id, dir: -1 | 1) => {
    const ids = selected.has(id) ? doc.rows.filter((r) => selected.has(r.id)).map((r) => r.id) : withSection(doc.rows, id);
    const section = !isCue(doc.rows.find((r) => r.id === id)!);
    const stay = (r: Row) => !ids.includes(r.id) && (!section || !isCue(r));
    const top = doc.rows.findIndex((r) => r.id === ids[0]);
    const end = doc.rows.findIndex((r) => r.id === ids.at(-1));
    if (dir < 0) {
      const target = doc.rows.slice(0, top).findLast(stay);
      if (target) run({ type: 'move', ids, before: target.id }, 'Moved');
    } else {
      const next = doc.rows.slice(end + 1).find(stay);
      if (next) run({ type: 'move', ids, before: after(section ? withSection(doc.rows, next.id).at(-1)! : next.id) }, 'Moved');
    }
    focusCell(id, activeCol);
  };

  const duplicate = (ids: Id[]) => {
    const rows = doc.rows.filter((r) => ids.includes(r.id));
    // A copy with the same pinned time would always overlap the original.
    const copies = rows.map((r): Row => (isCue(r) ? { ...r, id: newId(), hardStart: null } : { ...r, id: newId() }));
    if (rows.length && run({ type: 'insert', rows: copies, before: after(rows.at(-1)!.id) }, 'Duplicated')) focusCell(copies[0]!.id, activeCol);
  };
  const remove = (ids: Id[]) => {
    const at = visible.findIndex((r) => ids.includes(r.id));
    const near = visible.slice(at).find((r) => !ids.includes(r.id)) ?? visible.slice(0, at).at(-1);
    if (!run({ type: 'remove', ids }, 'Deleted')) return;
    setSelected(new Set());
    say(ids.length === 1 ? 'Deleted 1 row.' : `Deleted ${ids.length} rows.`, { action: { label: 'Undo', run: () => session.undo() } });
    if (near) focusCell(near.id, activeCol);
  };

  const grab = (id: Id, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const ids = selected.has(id) ? doc.rows.filter((r) => selected.has(r.id)).map((r) => r.id) : withSection(doc.rows, id);
    const box = scroller.current!;
    let before: Id | null = id;
    let pointer = e.clientY;
    let frame = 0;
    let moved = false;
    const aim = () => {
      const els = [...body.current!.querySelectorAll<HTMLElement>('[data-row]')];
      const hit = els.find((el) => { const r = el.getBoundingClientRect(); return pointer < r.top + r.height / 2; });
      before = hit?.dataset.row ?? null;
      const last = els.at(-1);
      setDrag({ ids, before, y: hit ? hit.offsetTop : last ? last.offsetTop + last.offsetHeight : 0 });
    };
    const roll = () => {
      const r = box.getBoundingClientRect();
      const pull = pointer < r.top + 70 ? pointer - r.top - 70 : pointer > r.bottom - 60 ? pointer - r.bottom + 60 : 0;
      if (pull && moved) { box.scrollTop += pull / 4; aim(); }
      frame = requestAnimationFrame(roll);
    };
    const move = (ev: PointerEvent) => { pointer = ev.clientY; if (moved || Math.abs(ev.clientY - e.clientY) > 4) { moved = true; aim(); } };
    const finish = (drop: boolean) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', esc, true);
      setDrag(null);
      if (drop && moved) run({ type: 'move', ids, before }, 'Moved');
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const esc = (ev: globalThis.KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); finish(false); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', esc, true);
    frame = requestAnimationFrame(roll);
    setFollow(false);
  };

  const pick = (id: Id, range: boolean, toggle: boolean) => {
    if (range && lastPick.current) {
      const a = visible.findIndex((r) => r.id === lastPick.current);
      const b = visible.findIndex((r) => r.id === id);
      if (a >= 0) { setSelected(new Set(visible.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id))); return; }
    }
    lastPick.current = id;
    const next = new Set(toggle || selected.has(id) ? selected : []);
    if (selected.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };
  const cueNext = (id: Id) => {
    const cue = doc.rows.find((r): r is Cue => r.id === id && isCue(r));
    if (!cue || cue.skip) { say('A skipped cue can’t be next.'); return; }
    session.setShow((s) => (isActive(s) ? cueUp(s, id) : s));
  };

  const on: RowActions = {
    focus: useEvent((id, col) => { if (active?.id !== id || active.col !== col) setActive({ id, col }); }),
    edit: useEvent((id, col, initial) => {
      const row = doc.rows.find((r) => r.id === id);
      if (!row || col === 'num' || (col === 'start' && isCue(row) && row.skip)) return;
      setActive({ id, col });
      setEditing({ id, col, initial });
    }),
    leave: useEvent((id, col, leave) => {
      setEditing(null);
      if (leave === 'down') step(id, col, 1, 0);
      else if (leave === 'right') step(id, col, 0, 1);
      else if (leave === 'left') step(id, col, 0, -1);
      else requestAnimationFrame(() => { if (document.activeElement === document.body) focusCell(id, col); });
    }),
    title: useEvent((id, title) => { run({ type: 'setTitle', id, title }, 'Edited the title'); }),
    cell: useEvent((id, column, value) => { run({ type: 'setCell', id, column, value }, 'Edited a cell'); }),
    duration: useEvent((id, duration) => { run({ type: 'patchCues', ids: [id], patch: { duration } }, 'Changed a length'); }),
    start: useEvent((id, sec) => {
      if (id === schedule.playable[0]?.id) { if (sec !== null) run({ type: 'setShowStart', sec }, 'Moved the show start'); }
      else run({ type: 'patchCues', ids: [id], patch: { hardStart: sec } }, sec === null ? 'Unpinned' : 'Pinned');
    }),
    color: useEvent((id, color) => { run({ type: 'patchCues', ids: [id], patch: { color } }, 'Changed a colour'); }),
    act: useEvent((id, action) => {
      const cue = doc.rows.find((r): r is Cue => r.id === id && isCue(r));
      const patch = (p: Partial<Pick<Cue, 'auto' | 'skip' | 'hardStart'>>, label: string) => { run({ type: 'patchCues', ids: [id], patch: p }, label); };
      if (action === 'above') addCue(id);
      else if (action === 'below') addCue(after(id));
      else if (action === 'duplicate') duplicate([id]);
      else if (action === 'remove') remove([id]);
      else if (action === 'up' || action === 'down') nudgeRow(id, action === 'up' ? -1 : 1);
      else if (action === 'next') cueNext(id);
      else if (cue && action === 'auto') patch({ auto: !cue.auto }, 'Changed auto-start');
      else if (cue && action === 'skip') patch({ skip: !cue.skip }, cue.skip ? 'Un-skipped' : 'Skipped');
      else if (cue && action === 'pin') patch({ hardStart: cue.hardStart === null ? schedule.slots.get(id)!.start % 86_400 : null }, 'Changed the pin');
    }),
    pick: useEvent((id, e) => { if (live && !e.shiftKey && !e.ctrlKey && !e.metaKey) cueNext(id); else pick(id, e.shiftKey, e.ctrlKey || e.metaKey); }),
    fold: useEvent((id) => setFolded((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n; })),
    grab: useEvent(grab),
    fix: useEvent((fix) => { if (fix.command && run(fix.command, 'Fixed the timing')) say(`${fix.label}: done.`, { action: { label: 'Undo', run: () => session.undo() } }); }),
  };
  // The object itself must be stable too, or memo() on rows would never hit.
  const actions = useRef(on).current;

  const onKeyDown = (e: KeyboardEvent) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]');
    if (!target || e.target !== target || !activeRow) return;
    const id = activeRow;
    const col = activeCol;
    const row = doc.rows.find((r) => r.id === id)!;
    const mod = e.ctrlKey || e.metaKey;
    const ids = selected.has(id) ? [...selected] : [id];
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    const page = 10;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { take(); nudgeRow(id, e.key === 'ArrowUp' ? -1 : 1); return; }
    if (mod && e.key === 'Enter') { take(); addCue(after(id)); return; }
    if (mod && e.key.toLowerCase() === 'd') { take(); duplicate(ids); return; }
    if (mod && e.key.toLowerCase() === 'a') { take(); setSelected(new Set(visible.map((r) => r.id))); return; }
    if (mod && e.key === 'Home') { take(); focusCell(visible[0]!.id, col); return; }
    if (mod && e.key === 'End') { take(); focusCell(visible.at(-1)!.id, isCue(visible.at(-1)!) ? col : 'title'); return; }
    if (mod || e.altKey) return;
    if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      take();
      const to = visible[visible.findIndex((r) => r.id === id) + (e.key === 'ArrowUp' ? -1 : 1)];
      if (to) { if (!selected.has(id)) lastPick.current = id; pick(to.id, true, false); step(id, col, e.key === 'ArrowUp' ? -1 : 1, 0); }
      return;
    }
    switch (e.key) {
      case 'ArrowUp': take(); step(id, col, -1, 0); break;
      case 'ArrowDown': take(); step(id, col, 1, 0); break;
      case 'ArrowLeft': take(); if (!isCue(row)) step(id, col, 0, -99); else step(id, col, 0, -1); break;
      case 'ArrowRight': take(); step(id, isCue(row) || col !== 'num' ? col : 'dur', 0, 1); break;
      case 'PageUp': take(); step(id, col, -page, 0); break;
      case 'PageDown': take(); step(id, col, page, 0); break;
      case 'Home': take(); focusCell(id, 'num'); break;
      case 'End': take(); focusCell(id, isCue(row) ? cols.at(-1)! : 'title'); break;
      case 'Enter': case 'F2':
        take();
        if (col !== 'num') on.edit(id, col); else if (isCue(row)) { if (live) cueNext(id); else pick(id, false, true); } else on.fold(id);
        break;
      case 'Delete': case 'Backspace':
        take();
        if (col === 'num' || selected.size > 0) remove(ids);
        else if (col === 'title') on.title(id, '');
        else if (col === 'start') on.start(id, null);
        else if (col !== 'dur') on.cell(id, col, '');
        break;
      case ' ':
        if (live) return; // Space is "next cue" during a show; the editor handles it.
        take(); pick(id, false, true); break;
      default: {
        const column = doc.columns.find((c) => c.id === col);
        const typed = e.key.length === 1 && e.key !== '?';
        if (typed && col !== 'num' && column?.type !== 'select' && (col === 'dur' || col === 'start' ? /\d/.test(e.key) : true)) { take(); on.edit(id, col, e.key); }
      }
    }
  };

  // Follow the live cue until the operator scrolls away; a button brings them back.
  const liveId = live?.cueId ?? null;
  const toRow = (id: Id) => {
    const el = body.current?.querySelector<HTMLElement>(`[data-row="${id}"]`);
    const box = scroller.current;
    if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 3, behavior: calm() ? 'auto' : 'smooth' });
  };
  useEffect(() => { if (liveId) { reveal(liveId); if (follow) requestAnimationFrame(() => toRow(liveId)); } }, [liveId, follow]); // eslint-disable-line
  const settle = useEvent(() => { if (liveId && follow) toRow(liveId); });
  useEffect(() => { window.addEventListener('resize', settle); return () => window.removeEventListener('resize', settle); }, [settle]);
  useEffect(() => { if (liveId) setFollow(true); }, [liveId === null]); // eslint-disable-line
  useEffect(() => { if (jump) { reveal(jump.id); setFollow(false); requestAnimationFrame(() => { toRow(jump.id); focusCell(jump.id, 'title'); }); } }, [jump]); // eslint-disable-line

  const template: CSSProperties = { '--cols': `72px 116px 108px minmax(250px, 1fr) ${doc.columns.map((c) => `${c.width}px`).join(' ')} 48px` } as CSSProperties;

  return (
    <div className="grid-wrap">
      <div className="scroller" ref={scroller} onWheel={() => liveId && setFollow(false)} onTouchMove={() => liveId && setFollow(false)}>
        <div className="grid" role="grid" aria-label="Cues" aria-rowcount={visible.length + 1} aria-multiselectable style={template} onKeyDown={onKeyDown} data-dragging={drag !== null || undefined}>
          <div className="row head" role="row" aria-rowindex={1}>
            <div role="columnheader" className="cell c-num">Cue</div>
            <div role="columnheader" className="cell">Start</div>
            <div role="columnheader" className="cell">Length</div>
            <div role="columnheader" className="cell">Title</div>
            {doc.columns.map((c) => <ColumnHead key={c.id} column={c} run={run} />)}
            <div role="columnheader" className="cell c-menu">
              <button type="button" className="icon-button small" aria-label="Add a column" title="Add a column" disabled={doc.columns.length >= LIMITS.columns}
                onClick={() => run({ type: 'addColumn', column: { id: newId(), name: 'New column', type: 'text', width: 200, options: [] } }, 'Added a column')}><Columns3 size={15} /></button>
            </div>
          </div>
          <div className="rows" role="rowgroup" ref={body}>
            {live && <Tally show={live} cue={schedule.playable.find((c) => c.id === live.cueId) ?? null} body={body} order={visible} />}
            {visible.map((row, i) => {
              const shared = {
                on: actions, index: i + 2, selected: selected.has(row.id),
                active: activeRow === row.id ? activeCol : null,
                editing: editing?.id === row.id ? editing : null,
              };
              if (!isCue(row)) return <HeadingRow key={row.id} heading={row} section={schedule.sections.get(row.id)!} folded={folded.has(row.id)} {...shared} />;
              const slot = schedule.slots.get(row.id)!;
              const due = plan?.starts.get(row.id);
              const late = due !== undefined && Math.abs(due - (planMs(doc.date, slot.start) + live!.offsetMs)) >= 1000;
              return (
                <CueRow key={row.id} cue={row} slot={slot} columns={doc.columns} first={schedule.playable[0]?.id === row.id} session={session}
                  showing={live !== null} expected={late ? clockOf(due) : null}
                  state={liveId === row.id ? 'live' : plan?.next?.id === row.id ? 'next' : played.has(row.id) ? 'played' : 'idle'} {...shared} />
              );
            })}
            {drag && <div className="drop-line" style={{ transform: `translateY(${drag.y}px)` }} />}
          </div>
        </div>
        {doc.rows.length === 0 && <div className="empty"><h2>No cues yet</h2><p>Add the first thing that happens in your show. Start times fill themselves in.</p></div>}
        <div className="add-row">
          <button type="button" className="button" onClick={() => addCue(null)}><Plus size={16} />Add cue</button>
          <button type="button" className="button quiet" onClick={() => {
            const id = newId();
            if (run({ type: 'insert', rows: [{ kind: 'heading', id, title: '' }], before: null }, 'Added a section')) { focusCell(id, 'title'); setEditing({ id, col: 'title' }); }
          }}><HeadingIcon size={15} />Add section</button>
        </div>
      </div>
      {liveId && !follow && <button type="button" className="follow" onClick={() => setFollow(true)}><Crosshair size={15} />Back to live cue</button>}
    </div>
  );
}

const planMs = (date: string, sec: number) => { const [y = 0, m = 1, d = 1] = date.split('-').map(Number); return new Date(y, m - 1, d, 0, 0, sec).getTime(); };

/** One red bar for the whole show. It glides to the new cue instead of blinking on and off. */
function Tally({ show, cue, body, order }: { show: ActiveShow; cue: Cue | null; body: React.RefObject<HTMLDivElement | null>; order: Row[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const now = useNow(250, show.status === 'running');
  const place = useEvent(() => {
    const row = body.current?.querySelector<HTMLElement>(`[data-row="${show.cueId}"]`);
    const el = ref.current;
    if (!el) return;
    el.hidden = !row;
    if (row) { el.style.transform = `translateY(${row.offsetTop}px)`; el.style.height = `${row.offsetHeight}px`; }
  });
  useLayoutEffect(place, [place, show.cueId, order]);
  useEffect(() => {
    const watch = new ResizeObserver(place);
    if (body.current) watch.observe(body.current);
    return () => watch.disconnect();
  }, [body, place]);
  const total = cue ? liveDuration(show, cue) * 1000 : 0;
  const part = total > 0 ? Math.min(1, elapsedMs(show, now) / total) : 1;
  return <div className="tally" ref={ref} data-over={part >= 1 || undefined} data-paused={show.status === 'paused' || undefined} aria-hidden><i style={{ transform: `scaleX(${part})` }} /></div>;
}

function ColumnHead({ column, run }: { column: Column; run: GridState['run'] }) {
  const resize = (width: number) => run({ type: 'patchColumn', id: column.id, patch: { width: Math.max(120, Math.min(640, Math.round(width))) } }, 'Resized a column', `width:${column.id}`);
  const pull = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const from = e.clientX;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { resize(column.width + ev.clientX - from); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <div role="columnheader" className="cell column-head">
      <Popover role="dialog" label={`Column ${column.name}`} trigger={(p) => <button type="button" className="column-name" {...p}>{column.name}<Settings2 size={12} aria-hidden /></button>}>
        {(close) => <ColumnForm column={column} onSave={(patch) => { close(); run({ type: 'patchColumn', id: column.id, patch }, 'Changed a column'); }}
          onRemove={() => { close(); run({ type: 'removeColumn', id: column.id }, 'Deleted a column'); }} />}
      </Popover>
      <div className="resizer" role="separator" aria-orientation="vertical" aria-label={`Width of ${column.name}`} aria-valuenow={column.width} aria-valuemin={120} aria-valuemax={640} tabIndex={0}
        onPointerDown={pull} onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); resize(column.width + (e.key === 'ArrowLeft' ? -16 : 16)); } }} />
    </div>
  );
}

function ColumnForm({ column, onSave, onRemove }: { column: Column; onSave: (patch: Partial<Omit<Column, 'id'>>) => void; onRemove: () => void }) {
  const [name, setName] = useState(column.name);
  const [type, setType] = useState(column.type);
  const [options, setOptions] = useState(column.options.join('\n'));
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      const list = [...new Set(options.split('\n').map((o) => o.trim().slice(0, 60)).filter(Boolean))].slice(0, LIMITS.options);
      onSave({ name: name.trim() || 'Column', type, options: list });
    }}>
      <label>Name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
      <label>Holds<select value={type} onChange={(e) => setType(e.target.value as Column['type'])}><option value="text">Notes</option><option value="select">A choice from a list</option><option value="script">Script for the prompter</option></select></label>
      {type === 'select' && <label>Choices, one per line<textarea rows={4} value={options} onChange={(e) => setOptions(e.target.value)} /></label>}
      <div className="form-actions"><button type="button" className="button quiet danger" onClick={onRemove}><Trash2 size={14} />Delete</button><button type="submit" className="button primary">Save column</button></div>
    </form>
  );
}
