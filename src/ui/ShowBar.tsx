import { memo } from 'react';
import type { Schedule } from '../domain/schedule';
import { elapsedMs, liveDuration, type ActiveShow } from '../domain/show';
import { formatClock, formatDuration } from '../domain/time';
import type { Id } from '../domain/types';
import { useNow } from './hooks';

/** The whole show to scale. Pinned cues carry a peg; gaps are left open; overlaps show red. */
export const ShowBar = memo(function ShowBar({ schedule, show, onJump }: { schedule: Schedule; show: ActiveShow | null; onJump: (id: Id) => void }) {
  const { playable, slots, start, end } = schedule;
  const span = Math.max(1, end - start);
  const pct = (sec: number) => `${((sec - start) / span) * 100}%`;
  if (playable.length === 0) return null;
  return (
    <div className="showbar" aria-hidden>
      {playable.map((c) => {
        const s = slots.get(c.id)!;
        return (
          <button key={c.id} type="button" tabIndex={-1} className="seg" data-color={c.color} data-live={show?.cueId === c.id || undefined}
            data-played={show?.log.some((e) => e.cueId === c.id) || undefined} data-over={s.gap < 0 || undefined}
            style={{ left: pct(s.start), width: `${(c.duration / span) * 100}%` }}
            title={`${formatClock(s.start)}  ${c.title || 'Untitled cue'}  (${formatDuration(c.duration)})`} onClick={() => onJump(c.id)}>
            {c.hardStart !== null && <i className="peg" />}
          </button>
        );
      })}
      {show && <Playhead schedule={schedule} show={show} pct={pct} />}
    </div>
  );
});

function Playhead({ schedule, show, pct }: { schedule: Schedule; show: ActiveShow; pct: (s: number) => string }) {
  const now = useNow(500, show.status === 'running');
  const cue = schedule.playable.find((c) => c.id === show.cueId);
  if (!cue) return null;
  const total = liveDuration(show, cue);
  const part = total > 0 ? Math.min(1, elapsedMs(show, now) / 1000 / total) : 1;
  return <i className="playhead" style={{ left: pct(schedule.slots.get(cue.id)!.start + part * cue.duration) }} />;
}
