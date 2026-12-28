import { FlipHorizontal2, Maximize, Minus, Pause, Play, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isActive, project } from '../domain/show';
import { clockOf, formatClock } from '../domain/time';
import type { Session } from '../store/session';
import { calm, useNow, useShowClock, useSnapshot, useWakeLock } from './hooks';
import { countdown, lateness } from './Transport';

const fullscreen = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };

/** For the person on stage: one number they can read from ten metres away. */
export function StageScreen({ session }: { session: Session }) {
  const { doc, schedule, show } = useSnapshot(session);
  useShowClock(session);
  useWakeLock();
  const now = useNow(200);
  const p = isActive(show) ? project(doc, schedule, show, now) : null;
  const part = p && p.duration > 0 ? Math.max(0, Math.min(1, p.remaining / p.duration)) : 0;
  const tone = !p ? 'idle' : show.status === 'paused' ? 'paused' : p.remaining < 0 ? 'over' : p.remaining <= 30 ? 'soon' : 'ok';
  const text = p ? countdown(p.remaining) : show.status === 'ended' ? 'Done' : clockOf(now).slice(0, 5);
  return (
    <main className="stage" data-tone={tone}>
      <header><b>{p ? p.cue.title || 'Untitled cue' : doc.name}</b><span className="num">{clockOf(now)}</span></header>
      <div className="stage-clock num" data-long={text.length > 6 || undefined} role="timer">{text}</div>
      <div className="stage-bar" aria-hidden><i style={{ transform: `scaleX(${part})` }} /></div>
      <footer>
        <span>{p ? (p.next ? `Next: ${p.next.title || 'Untitled cue'}` : 'Last cue') : show.status === 'ended' ? 'Show ended' : `Show starts at ${formatClock(schedule.start).slice(0, 5)}`}</span>
        {p && <span className="num">{show.status === 'paused' ? 'Paused' : lateness(p.delta).text}</span>}
        <button type="button" className="icon-button" aria-label="Full screen" onClick={fullscreen}><Maximize size={18} /></button>
      </footer>
    </main>
  );
}

interface Look { size: number; speed: number; mirror: boolean }
const LOOK: Look = { size: 64, speed: 60, mirror: false };

export function Prompter({ session }: { session: Session }) {
  const { doc, schedule, show } = useSnapshot(session);
  useShowClock(session);
  useWakeLock();
  const [look, setLook] = useState<Look>(LOOK);
  const [rolling, setRolling] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const now = useNow(250);
  const column = doc.columns.find((c) => c.type === 'script');
  const lines = schedule.playable.filter((c) => column && c.cells[column.id]);
  const live = isActive(show) ? show : null;
  const p = live ? project(doc, schedule, live, now) : null;

  useEffect(() => {
    if (!live) return;
    // Scroll the text only. scrollIntoView would also move the page and hide the toolbar.
    const el = box.current;
    const line = el?.querySelector<HTMLElement>(`[data-line="${live.cueId}"]`);
    if (el && line) el.scrollTo({ top: line.offsetTop - el.clientHeight * 0.24, behavior: calm() ? 'auto' : 'smooth' });
  }, [live?.cueId]); // eslint-disable-line

  useEffect(() => {
    if (!rolling) return;
    let last = performance.now();
    let exact = box.current!.scrollTop;
    let frame = requestAnimationFrame(function roll(t) {
      const el = box.current;
      if (!el) return;
      // Pick up from wherever the page is if someone scrolled by hand or the cue changed.
      if (Math.abs(el.scrollTop - exact) > 2) exact = el.scrollTop;
      exact += (look.speed * Math.min(100, t - last)) / 1000;
      last = t;
      el.scrollTop = exact;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) { setRolling(false); return; }
      frame = requestAnimationFrame(roll);
    });
    return () => cancelAnimationFrame(frame);
  }, [rolling, look.speed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('button')) return;
      if (e.code === 'Space') { e.preventDefault(); setRolling((r) => !r); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setLook((l) => ({ ...l, speed: Math.max(10, Math.min(300, l.speed + (e.key === 'ArrowUp' ? 10 : -10))) })); }
      else if (e.key === 'm') setLook((l) => ({ ...l, mirror: !l.mirror }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const size = (d: number) => setLook((l) => ({ ...l, size: Math.max(28, Math.min(140, l.size + d)) }));
  return (
    <main className="prompter">
      <div className="prompter-bar">
        <button type="button" className="button primary" onClick={() => setRolling(!rolling)} disabled={lines.length === 0}>{rolling ? <Pause size={16} /> : <Play size={16} />}{rolling ? 'Stop' : 'Scroll'}</button>
        <label>Speed<input type="range" min={10} max={300} step={10} value={look.speed} onChange={(e) => setLook({ ...look, speed: Number(e.target.value) })} /></label>
        <span className="stepper"><button type="button" className="icon-button" aria-label="Smaller text" onClick={() => size(-8)}><Minus size={16} /></button><span className="num">{look.size}</span><button type="button" className="icon-button" aria-label="Larger text" onClick={() => size(8)}><Plus size={16} /></button></span>
        <button type="button" className="icon-button" aria-label="Mirror for prompter glass" aria-pressed={look.mirror} title="Mirror (M)" onClick={() => setLook({ ...look, mirror: !look.mirror })}><FlipHorizontal2 size={18} /></button>
        <button type="button" className="icon-button" aria-label="Full screen" onClick={fullscreen}><Maximize size={18} /></button>
        <span className="spacer" />
        {p && <span className="prompter-time num" data-tone={p.remaining < 0 ? 'bad' : undefined}>{countdown(p.remaining)}</span>}
      </div>
      <div className="prompter-text" ref={box} data-mirror={look.mirror || undefined} style={{ fontSize: `${look.size}px` }}>
        {lines.length === 0 ? <p className="prompter-none">{column ? 'No cue has a script yet.' : 'Add a column that holds a script, and its text appears here.'}</p> : lines.map((c) => (
          <section key={c.id} data-line={c.id} data-live={live?.cueId === c.id || undefined}>
            <h2>{c.title || 'Untitled cue'}</h2>
            <p>{c.cells[column!.id]}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
