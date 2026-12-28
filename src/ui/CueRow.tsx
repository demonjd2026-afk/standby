import { ArrowDown, ArrowUp, ChevronDown, Copy, GripVertical, MoreHorizontal, Pin, Play, Plus, Trash2, Zap } from 'lucide-react';
import { memo, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import type { Fix } from '../domain/fixes';
import type { Section, Slot } from '../domain/schedule';
import { dayOffset, formatClock, formatDuration } from '../domain/time';
import { COLORS, LIMITS, type Color, type Column, type Cue, type Heading, type Id, type Row } from '../domain/types';
import type { Session } from '../store/session';
import { DurationEditor, StartEditor, TextEditor, type Leave } from './Cells';
import { FixMenu } from './FixMenu';
import { Item, Popover } from './Popover';

export type RowAction = 'above' | 'below' | 'duplicate' | 'remove' | 'up' | 'down' | 'auto' | 'pin' | 'skip' | 'next';
export type Edit = { col: string; initial?: string | undefined };

/** Stable callbacks shared by every row, so a row re-renders only when its own data changes. */
export interface RowActions {
  focus(id: Id, col: string): void;
  edit(id: Id, col: string, initial?: string): void;
  leave(id: Id, col: string, leave: Leave): void;
  title(id: Id, title: string): void;
  cell(id: Id, column: Id, value: string): void;
  duration(id: Id, sec: number): void;
  start(id: Id, sec: number | null): void;
  color(id: Id, color: Color): void;
  act(id: Id, action: RowAction): void;
  pick(id: Id, e: MouseEvent): void;
  fold(id: Id): void;
  grab(id: Id, e: PointerEvent): void;
  fix(fix: Fix): void;
}

interface Shared { on: RowActions; active: string | null; editing: Edit | null; selected: boolean; index: number }

function Cell({ id, col, active, className = '', label, children, on, editable = true }: {
  id: Id; col: string; active: string | null; className?: string; label?: string; children: ReactNode; on: RowActions; editable?: boolean;
}) {
  const ready = useRef(false);
  return (
    <div role="gridcell" aria-label={label} data-cell={`${id}:${col}`} tabIndex={active === col ? 0 : -1} className={`cell ${className}`}
      onFocus={(e) => { if (e.target === e.currentTarget) on.focus(id, col); }}
      // Focus arrives before click, so note on the way down whether this cell already had it.
      onPointerDown={(e) => { ready.current = document.activeElement === e.currentTarget; }}
      onClick={(e) => {
        // Second press on a focused cell edits it; on touch screens the first press does.
        if (!editable || (e.target as HTMLElement).closest('button, input, textarea, select')) return;
        if (ready.current || window.matchMedia('(pointer: coarse)').matches) on.edit(id, col);
      }}
      onDoubleClick={() => { if (editable) on.edit(id, col); }}>
      {children}
    </div>
  );
}

const Handle = ({ row, on }: { row: Row; on: RowActions }) => (
  <button type="button" className="handle" tabIndex={-1} aria-label={`Drag ${row.title || 'row'} to move it`} onPointerDown={(e) => on.grab(row.id, e)}><GripVertical size={14} /></button>
);

export function ColorPicker({ value, onPick }: { value: Color | null; onPick: (c: Color) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Cue colour">
      {COLORS.map((c) => <button key={c} type="button" className="swatch" data-color={c} aria-label={c === 'none' ? 'No colour' : c} aria-pressed={value === c} onClick={() => onPick(c)} />)}
    </div>
  );
}

interface CueProps extends Shared {
  cue: Cue; slot: Slot; columns: Column[]; first: boolean; session: Session;
  state: 'live' | 'next' | 'played' | 'idle'; showing: boolean;
  /** Expected real start as a clock time, only when it differs from the plan. */
  expected: string | null;
}

export const CueRow = memo(function CueRow({ cue, slot, columns, first, session, state, showing, expected, on, active, editing, selected, index }: CueProps) {
  const { id } = cue;
  const name = cue.title || `Cue ${slot.number}`;
  const pinned = cue.hardStart !== null || (first && !cue.skip);
  const plus = dayOffset(slot.start);
  const edit = (col: string) => (editing?.col === col ? editing : null);
  const stop = () => on.leave(id, editing!.col, 'stay');
  return (
    <div role="row" aria-rowindex={index} aria-selected={selected} aria-current={state === 'live' ? 'step' : undefined}
      className="row cue" data-row={id} data-state={state} data-color={cue.color} data-skip={cue.skip || undefined}>
      <Cell id={id} col="num" active={active} on={on} editable={false} className="c-num" label={`Cue ${slot.number}${state === 'live' ? ', on air' : state === 'next' ? ', next' : ''}`}>
        <Handle row={cue} on={on} />
        <button type="button" className="number" tabIndex={-1} onClick={(e) => on.pick(id, e)}
          title={showing ? 'Cue this up next (Ctrl or Shift to select)' : 'Select (Shift for a range)'}>{slot.number}</button>
      </Cell>
      <Cell id={id} col="start" active={active} on={on} className="c-start">
        {edit('start') ? (
          <StartEditor label={`Start time of ${name}`} value={slot.start} initial={editing!.initial} first={first} onCancel={stop}
            onCommit={(v, l) => { on.start(id, v); on.leave(id, 'start', l); }} />
        ) : cue.skip ? <span className="muted">Skipped</span> : (
          <>
            <span className="num" data-pinned={pinned || undefined}>{pinned && <Pin size={11} role="img" aria-label="Pinned" />}{formatClock(slot.start)}{plus > 0 && <sup>+{plus}</sup>}</span>
            {expected && <span className="expected">now {expected}</span>}
          </>
        )}
      </Cell>
      <Cell id={id} col="dur" active={active} on={on} className="c-dur">
        {edit('dur') ? (
          <DurationEditor label={`Length of ${name}`} value={cue.duration} initial={editing!.initial} onCancel={stop}
            onCommit={(v, l) => { on.duration(id, v); on.leave(id, 'dur', l); }} />
        ) : <span className="num">{formatDuration(cue.duration)}{cue.auto && <Zap size={11} role="img" aria-label="Starts by itself" />}</span>}
      </Cell>
      <Cell id={id} col="title" active={active} on={on} className="c-title">
        {edit('title') ? (
          <TextEditor label="Cue title" value={cue.title} initial={editing!.initial} max={LIMITS.name} onCancel={stop}
            onCommit={(v, l) => { on.title(id, v.replace(/\s*\n\s*/g, ' ').trim()); on.leave(id, 'title', l); }} />
        ) : (
          <>
            <span className="title">{cue.title || <span className="placeholder">Untitled cue</span>}</span>
            {cue.subtitle && <span className="subtitle">{cue.subtitle}</span>}
            {slot.gap !== 0 && <FixMenu session={session} cueId={id} gap={slot.gap} onFix={on.fix} />}
          </>
        )}
      </Cell>
      {columns.map((c) => {
        const value = cue.cells[c.id] ?? '';
        return (
          <Cell key={c.id} id={id} col={c.id} active={active} on={on} className={`c-extra t-${c.type}${value ? '' : ' empty'}`} label={`${c.name}: ${value || 'empty'}`}>
            <span className="cell-name" aria-hidden>{c.name}</span>
            {edit(c.id) ? c.type === 'select' ? (
              <select className="cell-editor" aria-label={c.name} autoFocus value={value} onBlur={stop}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); stop(); } }}
                onChange={(e) => { on.cell(id, c.id, e.target.value); stop(); }}>
                <option value="">None</option>
                {[...new Set([...c.options, ...(value ? [value] : [])])].map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <TextEditor label={c.name} value={value} initial={editing!.initial} max={LIMITS.text} onCancel={stop}
                onCommit={(v, l) => { on.cell(id, c.id, v.trimEnd()); on.leave(id, c.id, l); }} />
            ) : c.type === 'select' && value ? <span className="tag">{value}</span> : <span className="cell-text">{value}</span>}
          </Cell>
        );
      })}
      <div role="gridcell" className="cell c-menu">
        <Popover label={`Options for ${name}`} trigger={(p) => <button type="button" className="icon-button small" tabIndex={-1} aria-label={`Options for ${name}`} {...p}><MoreHorizontal size={16} /></button>}>
          {(close) => {
            const act = (a: RowAction) => () => { close(); on.act(id, a); };
            return (
              <>
                {showing && state !== 'live' && <Item icon={<Play size={15} />} onSelect={act('next')} blocked={cue.skip ? 'This cue is skipped.' : undefined}>Cue up next</Item>}
                <Item icon={<Plus size={15} />} onSelect={act('above')}>Add cue above</Item>
                <Item icon={<Plus size={15} />} hint="Ctrl ↵" onSelect={act('below')}>Add cue below</Item>
                <Item icon={<Copy size={15} />} hint="Ctrl D" onSelect={act('duplicate')}>Duplicate</Item>
                <Item icon={<ArrowUp size={15} />} hint="Alt ↑" onSelect={act('up')}>Move up</Item>
                <Item icon={<ArrowDown size={15} />} hint="Alt ↓" onSelect={act('down')}>Move down</Item>
                <hr />
                {!first && <Item checked={cue.hardStart !== null} onSelect={act('pin')}>Pin the start time</Item>}
                <Item checked={cue.auto} onSelect={act('auto')} blocked={first ? 'You start the first cue yourself.' : undefined}>Start by itself</Item>
                <Item checked={cue.skip} onSelect={act('skip')}>Skip during show</Item>
                <hr />
                <ColorPicker value={cue.color} onPick={(c) => { close(); on.color(id, c); }} />
                <hr />
                <Item danger icon={<Trash2 size={15} />} onSelect={act('remove')}>Delete cue</Item>
              </>
            );
          }}
        </Popover>
      </div>
    </div>
  );
});

interface HeadingProps extends Shared { heading: Heading; section: Section; folded: boolean }

export const HeadingRow = memo(function HeadingRow({ heading, section, folded, on, active, editing, selected, index }: HeadingProps) {
  const { id } = heading;
  const name = heading.title || 'Untitled section';
  return (
    <div role="row" aria-rowindex={index} aria-selected={selected} className="row heading" data-row={id}>
      <Cell id={id} col="num" active={active} on={on} editable={false} className="c-num" label={`Section ${name}`}>
        <Handle row={heading} on={on} />
        <button type="button" className="icon-button small fold" tabIndex={-1} aria-expanded={!folded} aria-label={`${folded ? 'Open' : 'Fold'} ${name}`} onClick={() => on.fold(id)}><ChevronDown size={16} /></button>
      </Cell>
      <Cell id={id} col="title" active={active} on={on} className="c-heading">
        {editing ? (
          <TextEditor label="Section title" value={heading.title} initial={editing.initial} max={LIMITS.name} onCancel={() => on.leave(id, 'title', 'stay')}
            onCommit={(v, l) => { on.title(id, v.replace(/\s*\n\s*/g, ' ').trim()); on.leave(id, 'title', l); }} />
        ) : <h2>{heading.title || <span className="placeholder">Untitled section</span>}</h2>}
        <span className="section-sum num">
          {section.cues === 0 ? 'No cues yet' : <>{formatClock(section.start).slice(0, 5)} to {formatClock(section.end).slice(0, 5)}<b>{formatDuration(section.duration)}</b></>}
        </span>
      </Cell>
      <div role="gridcell" className="cell c-menu">
        <Popover label={`Options for ${name}`} trigger={(p) => <button type="button" className="icon-button small" tabIndex={-1} aria-label={`Options for ${name}`} {...p}><MoreHorizontal size={16} /></button>}>
          {(close) => (
            <>
              <Item icon={<Plus size={15} />} onSelect={() => { close(); on.act(id, 'below'); }}>Add cue below</Item>
              <Item icon={<ArrowUp size={15} />} onSelect={() => { close(); on.act(id, 'up'); }}>Move section up</Item>
              <Item icon={<ArrowDown size={15} />} onSelect={() => { close(); on.act(id, 'down'); }}>Move section down</Item>
              <hr />
              <Item danger icon={<Trash2 size={15} />} onSelect={() => { close(); on.act(id, 'remove'); }}>Remove heading, keep cues</Item>
            </>
          )}
        </Popover>
      </div>
    </div>
  );
});
