import { ChevronDown, Pause, Play, RotateCcw, SkipForward, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { advance, endShow, IDLE, isActive, nudge, pause, project, resume, startShow, suggestMode, type Mode } from '../domain/show';
import { clockOf, formatClock, formatDuration, parseDuration, planEpoch, spellDuration } from '../domain/time';
import type { Session, Snapshot } from '../store/session';
import { useNow } from './hooks';
import { Item, Popover } from './Popover';

export const lateness = (delta: number) =>
  Math.abs(delta) <= 1 ? { text: 'On time', tone: 'good' } : { text: `${formatDuration(delta)} ${delta > 0 ? 'late' : 'early'}`, tone: delta > 0 ? 'bad' : 'good' };

/** Round up while counting down and down while counting over, so 00:00 is shown once. */
export const countdown = (remaining: number) => (remaining >= 0 ? formatDuration(Math.ceil(remaining)) : `+${formatDuration(Math.floor(-remaining))}`);

export const showActions = (session: Session) => ({
  start: (mode?: Mode, from?: string) => session.setShow((s, { doc, schedule }, now) => (s.status === 'idle' ? startShow(doc, schedule, now, mode ?? suggestMode(doc, schedule, now), from) : s)),
  next: () => session.setShow((s, { doc, schedule }, now) => (isActive(s) ? advance(doc, schedule, s, now) : s)),
  toggle: () => session.setShow((s, _, now) => (s.status === 'running' ? pause(s, now) : s.status === 'paused' ? resume(s, now) : s)),
  end: () => session.setShow((s, { doc, schedule }, now) => (isActive(s) ? endShow(doc, schedule, s, now) : s)),
  reset: () => session.setShow(() => IDLE),
  nudge: (sec: number) => session.setShow((s, { schedule }) => { const c = isActive(s) && schedule.playable.find((x) => x.id === s.cueId); return c && isActive(s) ? nudge(s, c, sec) : s; }),
});

export function Transport({ session, snap }: { session: Session; snap: Snapshot }) {
  const { doc, schedule, show } = snap;
  const live = isActive(show) ? show : null;
  const now = useNow(live ? 200 : 1000);
  const act = showActions(session);
  const p = live ? project(doc, schedule, live, now) : null;
  const suggested = suggestMode(doc, schedule, now);
  const spoken = p ? `On air: ${p.cue.title || 'Untitled cue'}. Next: ${p.next?.title || 'end of show'}.` : '';

  return (
    <section className="transport" data-status={show.status} aria-label="Show control">
      <p className="sr-only" role="status">{spoken}</p>
      {p && live ? (
        <>
          <div className="onair" data-tone={p.remaining < 0 ? 'over' : p.remaining <= 30 ? 'soon' : 'ok'}>
            <span className="big num" role="timer" aria-label="Time left in this cue">{countdown(p.remaining)}</span>
            <div className="onair-text">
              <strong>{p.cue.title || 'Untitled cue'}</strong>
              <span>{p.next ? <>Next: {p.next.title || 'Untitled cue'}{p.next.auto && live.status === 'running' ? ', starts by itself' : ''}</> : 'Last cue'}</span>
            </div>
          </div>
          <div className="controls">
            <button type="button" className="button round" onClick={act.toggle} aria-label={live.status === 'paused' ? 'Resume' : 'Pause'} title={live.status === 'paused' ? 'Resume (P)' : 'Pause (P)'}>
              {live.status === 'paused' ? <Play size={18} /> : <Pause size={18} />}
            </button>
            <button type="button" className="button next" onClick={act.next} title="Space">
              {p.next ? <><SkipForward size={18} />Next cue</> : <><Square size={16} />End show</>}
            </button>
            {p.next && <button type="button" className="button round" onClick={act.end} aria-label="End show now" title="End show now"><Square size={16} /></button>}
            <div className="nudge">
              <button type="button" className="button" onClick={() => act.nudge(-60)} aria-label="−1m from this cue">−1m</button>
              <button type="button" className="button" onClick={() => act.nudge(60)} aria-label="+1m to this cue">+1m</button>
              <Popover role="dialog" label="Change the time on this cue" trigger={(t) => <button type="button" className="button chevron" aria-label="More time changes" {...t}><ChevronDown size={14} /></button>}>
                {(close) => <NudgePad current={p.duration} onNudge={act.nudge} close={close} />}
              </Popover>
            </div>
          </div>
        </>
      ) : show.status === 'ended' ? (
        <>
          <div className="onair"><span className="big num">{formatDuration((show.endedAt - show.startedAt) / 1000)}</span>
            <div className="onair-text"><strong>Show ended</strong><span>{show.log.length} cues played, finished {lateness(show.delta).text.toLowerCase()}</span></div></div>
          <div className="controls"><button type="button" className="button primary" onClick={act.reset}><RotateCcw size={16} />Reset show</button></div>
        </>
      ) : (
        <>
          <div className="onair"><span className="big num">{formatDuration(schedule.end - schedule.start)}</span>
            <div className="onair-text"><strong>{formatClock(schedule.start).slice(0, 5)} to {formatClock(schedule.end).slice(0, 5)}</strong><span>{until(planEpoch(doc.date, schedule.start) - now)}</span></div></div>
          <div className="controls">
            <div className="split">
              <button type="button" className="button go" disabled={schedule.playable.length === 0} onClick={() => act.start()} title="Alt + Space"><Play size={17} />{suggested === 'live' ? 'Start show' : 'Rehearse now'}</button>
              <Popover label="How to start" trigger={(t) => <button type="button" className="button go chevron" aria-label="Other ways to start" disabled={schedule.playable.length === 0} {...t}><ChevronDown size={14} /></button>}>
                {(close) => (
                  <>
                    <Item icon={<Play size={15} />} onSelect={() => { close(); act.start('live'); }}>Start against the clock<small>Early and late are measured from {formatClock(schedule.start).slice(0, 5)} on the show date.</small></Item>
                    <Item icon={<RotateCcw size={15} />} onSelect={() => { close(); act.start('rehearsal'); }}>Rehearse<small>The whole plan shifts to begin now. Your saved times don’t change.</small></Item>
                  </>
                )}
              </Popover>
            </div>
          </div>
        </>
      )}
      <dl className="readouts">
        <div><dt>Clock</dt><dd className="num">{clockOf(now)}</dd></div>
        <div><dt>{p ? 'Expected end' : 'Planned end'}</dt><dd className="num">{p ? clockOf(p.endsAt) : formatClock(schedule.end)}</dd></div>
        {(p || show.status === 'ended') && (() => { const l = lateness(p ? p.delta : show.status === 'ended' ? show.delta : 0); return <div><dt>{live?.mode === 'rehearsal' || (show.status === 'ended' && show.mode === 'rehearsal') ? 'Rehearsal' : 'Show'}</dt><dd className="num" data-tone={l.tone}>{l.text}</dd></div>; })()}
      </dl>
    </section>
  );
}

function until(ms: number): string {
  if (ms < 0) return 'The planned start has passed';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'Starts in under a minute';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return `Starts in ${[d && `${d}d`, h && `${h}h`, `${min % 60}m`].filter(Boolean).join(' ')}`;
}

function NudgePad({ current, onNudge, close }: { current: number; onNudge: (sec: number) => void; close: () => void }) {
  const [text, setText] = useState('');
  const sec = parseDuration(text);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form className="form nudge-pad" onSubmit={(e) => { e.preventDefault(); if (sec !== null) { onNudge(sec - current); close(); } }}>
      <div className="chips">
        {[10, 30, 60, 300, 600].map((s) => <button key={-s} type="button" className="button" onClick={() => onNudge(-s)} >−{spellDuration(s)}</button>)}
        {[10, 30, 60, 300, 600].map((s) => <button key={s} type="button" className="button" onClick={() => onNudge(s)} >+{spellDuration(s)}</button>)}
      </div>
      <label>Set the full length of this cue<input ref={ref} className="num" value={text} placeholder={spellDuration(current)} onChange={(e) => setText(e.target.value)} aria-invalid={text !== '' && sec === null} /></label>
      <div className="form-actions"><span className="muted">{text === '' ? 'Try 4m30s' : sec === null ? 'Not a length yet' : `Becomes ${spellDuration(sec)}`}</span><button type="submit" className="button primary" disabled={sec === null}>Set length</button></div>
    </form>
  );
}
