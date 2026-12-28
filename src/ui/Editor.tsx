import { ChevronLeft, Copy, Download, FileJson, Keyboard, Lightbulb, Monitor, MoreHorizontal, Pause, Play, Printer, Redo2, ScrollText, Search, SkipForward, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Command } from '../domain/commands';
import { toCsv } from '../domain/csv';
import { newId } from '../domain/ids';
import { isActive } from '../domain/show';
import { formatClock, formatDuration } from '../domain/time';
import { isCue, LIMITS, type Id } from '../domain/types';
import type { Session } from '../store/session';
import { ColorPicker } from './CueRow';
import { Dialog } from './Dialog';
import { Grid } from './Grid';
import { download, useEvent, useShowClock, useSnapshot } from './hooks';
import { NextPinned } from './NextPinned';
import { Palette, type Action } from './Palette';
import { Item, Popover } from './Popover';
import { ShowBar } from './ShowBar';
import { useToast } from './Toasts';
import { showActions, Transport } from './Transport';

const KEYS: [string, string][] = [
  ['Alt Space', 'Start the show'], ['Space', 'Next cue (during a show)'], ['P', 'Pause or resume'],
  ['Arrow keys', 'Move between cells'], ['Enter', 'Edit, then save and go down'], ['Tab', 'While editing: save and go right'], ['Esc', 'Cancel an edit'],
  ['Shift ↑ ↓', 'Select a range'], ['Alt ↑ ↓', 'Move the row or section'], ['Ctrl Enter', 'Add a cue below'], ['Ctrl D', 'Duplicate'], ['Delete', 'Clear the cell, or delete selected rows'],
  ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['Ctrl K', 'Find a cue or command'], ['?', 'Show this list'],
];

export function Editor({ session, toggleLights }: { session: Session; toggleLights: () => void }) {
  const snap = useSnapshot(session);
  const { doc, schedule, show } = snap;
  const live = isActive(show) ? show : null;
  const say = useToast();
  const [selected, setSelected] = useState<Set<Id>>(new Set());
  const [panel, setPanel] = useState<'palette' | 'keys' | null>(null);
  const [jump, setJump] = useState<{ id: Id; n: number } | null>(null);
  useShowClock(session);
  useEffect(() => { document.title = `${doc.name} | Standby`; }, [doc.name]);

  const run = useEvent((cmd: Command, label: string, merge: string | null = null) => {
    const blocked = session.dispatch(cmd, label, merge);
    if (blocked) say(blocked, { tone: 'bad' });
    return blocked === null;
  });
  const travel = useEvent((dir: 'undo' | 'redo') => {
    const r = session[dir]();
    if (r && 'blocked' in r) say(r.blocked, { tone: 'bad' });
    else if (r) say(`${dir === 'undo' ? 'Undid' : 'Redid'}: ${r.label.toLowerCase()}`);
  });
  const jumpTo = useEvent((id: Id) => setJump({ id, n: Date.now() }));
  const act = useMemo(() => showActions(session), [session]);
  const picked = doc.rows.filter((r) => selected.has(r.id));
  const pickedIds = picked.map((r) => r.id);

  useEffect(() => {
    let tabbing = false;
    const onPointer = () => { tabbing = false; };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbing = true;
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable]');
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const take = () => e.preventDefault();
      if (mod && key === 'k') { take(); setPanel('palette'); return; }
      if (typing) return;
      if (mod && key === 'z') { take(); travel(e.shiftKey ? 'redo' : 'undo'); return; }
      if (mod && key === 'y') { take(); travel('redo'); return; }
      if (mod) return;
      if (e.code === 'Space') {
        const s = session.getSnapshot().show;
        if (e.altKey || e.shiftKey) { take(); act.start(); return; }
        // A held key must not race through the show. After a mouse click the button still has focus, and
        // Space must fire the cue, not press it again. Someone tabbing by keyboard keeps normal buttons.
        const control = el.closest<HTMLElement>('button, a, [role="separator"]');
        if (isActive(s) && !el.closest('.popover, dialog') && (!control || !tabbing)) { take(); control?.blur(); if (!e.repeat) act.next(); }
        return;
      }
      if (key === 'p' && !e.altKey && isActive(session.getSnapshot().show) && !el.closest('[data-cell]:not([data-cell$=":num"])')) { take(); act.toggle(); return; }
      if (e.key === '?') { take(); setPanel('keys'); return; }
      if (e.key === 'Escape') setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onPointer, true); };
  }, [session, act, travel]);

  const file = {
    csv: () => download(`${doc.name}.csv`, 'text/csv;charset=utf-8', `\uFEFF${toCsv(doc)}`),
    json: () => download(`${doc.name}.standby.json`, 'application/json', JSON.stringify(doc, null, 2)),
  };
  const open = (view: 'stage' | 'prompter') => { session.flush(); window.open(`${location.pathname}${location.search}#/r/${doc.id}/${view}`, '_blank', 'noopener'); };
  const actions: Action[] = panel !== 'palette' ? [] : [
    ...(live
      ? [{ id: 'next', label: 'Next cue', hint: 'Space', icon: <SkipForward size={15} />, run: act.next }, { id: 'pause', label: live.status === 'paused' ? 'Resume' : 'Pause', hint: 'P', icon: <Pause size={15} />, run: act.toggle }]
      : show.status === 'idle' ? [{ id: 'live', label: 'Start against the clock', icon: <Play size={15} />, run: () => act.start('live') }, { id: 'rehearse', label: 'Rehearse', words: 'start show', icon: <Play size={15} />, run: () => act.start('rehearsal') }]
        : [{ id: 'reset', label: 'Reset show', icon: <Play size={15} />, run: act.reset }]),
    { id: 'stage', label: 'Open the stage screen', words: 'timer output countdown', icon: <Monitor size={15} />, run: () => open('stage') },
    { id: 'prompter', label: 'Open the prompter', words: 'script teleprompter', icon: <ScrollText size={15} />, run: () => open('prompter') },
    { id: 'lights', label: 'Switch the house lights', words: 'theme dark light mode', icon: <Lightbulb size={15} />, run: toggleLights },
    { id: 'csv', label: 'Export as CSV', words: 'excel sheet download', icon: <Download size={15} />, run: file.csv },
    { id: 'json', label: 'Save a backup file', words: 'json export download', icon: <FileJson size={15} />, run: file.json },
    { id: 'print', label: 'Print or save as PDF', icon: <Printer size={15} />, run: () => window.print() },
    { id: 'keys', label: 'Keyboard shortcuts', hint: '?', icon: <Keyboard size={15} />, run: () => setPanel('keys') },
    ...doc.rows.map((r) => ({
      id: r.id, label: r.title || 'Untitled', run: () => jumpTo(r.id),
      ...(isCue(r) ? { hint: formatClock(schedule.slots.get(r.id)!.start).slice(0, 5), icon: <span className="num muted">{schedule.slots.get(r.id)!.number}</span>, words: `${r.subtitle} ${Object.values(r.cells).join(' ')}` } : { hint: 'Section' }),
    })),
  ];

  return (
    <div className="app">
      <header className="topbar">
        <a className="icon-button" href="#/library" aria-label="All rundowns" title="All rundowns"><ChevronLeft size={20} /></a>
        <h1 className="sr-only">{doc.name}</h1>
        <input key={doc.name} className="doc-name" aria-label="Rundown name" defaultValue={doc.name} maxLength={LIMITS.name}
          onBlur={(e) => run({ type: 'rename', name: e.target.value }, 'Renamed')} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <input type="date" className="date" aria-label="Show date" value={doc.date} disabled={live !== null} title={live ? 'The date is locked while a show is running' : 'Show date'}
          onChange={(e) => { if (/^\d{4}-\d\d-\d\d$/.test(e.target.value) && e.target.value >= '1970') run({ type: 'setDate', date: e.target.value }, 'Changed the date', 'date'); }} />
        <span className="save-state" data-state={snap.save}>{snap.save === 'saved' ? 'Saved on this device' : snap.save === 'saving' ? 'Saving' : 'Not saved'}</span>
        <span className="spacer" />
        <span className="badge" title="A clean-room study build for the haX.baby Clone Hackathon, modelled on Rundown Studio. Not affiliated with it.">Clone Hackathon build</span>
        <button type="button" className="icon-button" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!snap.canUndo} onClick={() => travel('undo')}><Undo2 size={18} /></button>
        <button type="button" className="icon-button" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!snap.canRedo} onClick={() => travel('redo')}><Redo2 size={18} /></button>
        <button type="button" className="button find" onClick={() => setPanel('palette')}><Search size={15} /><span>Find</span><kbd>Ctrl K</kbd></button>
        <Popover label="Screens" trigger={(p) => <button type="button" className="button screens" {...p}><Monitor size={16} /><span>Screens</span></button>}>
          {(close) => (
            <>
              <Item icon={<Monitor size={15} />} onSelect={() => { close(); open('stage'); }}>Stage screen<small>A big countdown for whoever is on stage</small></Item>
              <Item icon={<ScrollText size={15} />} onSelect={() => { close(); open('prompter'); }}>Prompter<small>The script column, scrolling</small></Item>
            </>
          )}
        </Popover>
        <Popover label="More" trigger={(p) => <button type="button" className="icon-button" aria-label="More" {...p}><MoreHorizontal size={18} /></button>}>
          {(close) => (
            <>
              <Item icon={<Lightbulb size={15} />} onSelect={() => { close(); toggleLights(); }}>Switch the house lights</Item>
              <Item icon={<Keyboard size={15} />} hint="?" onSelect={() => { close(); setPanel('keys'); }}>Keyboard shortcuts</Item>
              <hr />
              <Item icon={<Download size={15} />} onSelect={() => { close(); file.csv(); }}>Export as CSV</Item>
              <Item icon={<Printer size={15} />} onSelect={() => { close(); setTimeout(() => window.print(), 50); }}>Print or save as PDF</Item>
              <Item icon={<FileJson size={15} />} onSelect={() => { close(); file.json(); }}>Save a backup file</Item>
            </>
          )}
        </Popover>
      </header>

      {snap.save === 'failed' && (
        <div className="banner" role="alert"><TriangleAlert size={16} /><span>This browser refused to save. Your changes are only in this tab.</span><button type="button" className="button" onClick={file.json}>Save a backup file</button></div>
      )}
      <Transport session={session} snap={snap} />
      <ShowBar schedule={schedule} show={live} onJump={jumpTo} />
      <main className="work">
      <Grid session={session} snap={snap} selected={selected} setSelected={setSelected} run={run} jump={jump} />
      {live && picked.length === 0 && <NextPinned snap={snap} onJump={jumpTo} />}

      {picked.length > 0 && (
        <div className="batch" role="toolbar" aria-label="Selected rows">
          <span><b>{picked.length}</b> selected, <span className="num">{formatDuration(picked.reduce((n, r) => n + (isCue(r) && !r.skip ? r.duration : 0), 0))}</span></span>
          <ColorPicker value={null} onPick={(color) => run({ type: 'patchCues', ids: pickedIds, patch: { color } }, 'Changed colours')} />
          <button type="button" className="button quiet" onClick={() => {
            const last = doc.rows.findIndex((r) => r.id === pickedIds.at(-1));
            run({ type: 'insert', rows: picked.map((r) => (isCue(r) ? { ...r, id: newId(), hardStart: null } : { ...r, id: newId() })), before: doc.rows[last + 1]?.id ?? null }, 'Duplicated');
          }}><Copy size={15} />Duplicate</button>
          <button type="button" className="button quiet danger" onClick={() => {
            if (run({ type: 'remove', ids: pickedIds }, 'Deleted')) { setSelected(new Set()); say(`Deleted ${pickedIds.length} rows.`, { action: { label: 'Undo', run: () => travel('undo') } }); }
          }}><Trash2 size={15} />Delete</button>
          <button type="button" className="icon-button" aria-label="Clear selection" onClick={() => setSelected(new Set())}><X size={16} /></button>
        </div>
      )}
      </main>
      {panel === 'palette' && <Palette actions={actions} onClose={() => setPanel(null)} />}
      {panel === 'keys' && (
        <Dialog title="Keyboard shortcuts" onClose={() => setPanel(null)}>
          <dl className="keys">{KEYS.map(([k, what]) => <div key={k}><dt>{k.split(' ').map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{what}</dd></div>)}</dl>
          <p className="muted">On a Mac, use ⌘ instead of Ctrl and ⌥ instead of Alt. Shift Space also starts the show.</p>
        </Dialog>
      )}
    </div>
  );
}
