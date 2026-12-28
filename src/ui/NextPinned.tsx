import { Pin } from 'lucide-react';
import { isActive, project } from '../domain/show';
import { formatDuration } from '../domain/time';
import type { Id } from '../domain/types';
import type { Snapshot } from '../store/session';
import { useNow } from './hooks';

/** The next time that can't move, and whether we will make it. */
export function NextPinned({ snap, onJump }: { snap: Snapshot; onJump: (id: Id) => void }) {
  const now = useNow(500);
  const p = isActive(snap.show) ? project(snap.doc, snap.schedule, snap.show, now)?.nextPinned : null;
  if (!p) return null;
  const left = (p.at - now) / 1000;
  return (
    <button type="button" className="next-pinned" onClick={() => onJump(p.cue.id)}>
      <Pin size={14} aria-hidden /><b>{p.cue.title || 'Untitled cue'}</b>
      <span className="num">{left >= 0 ? `in ${formatDuration(left)}` : `was due ${formatDuration(left)} ago`}</span>
      <span className="num" data-tone={p.slack < 0 ? 'bad' : 'good'}>{Math.abs(p.slack) <= 1 ? 'lands exactly' : p.slack > 0 ? `${formatDuration(p.slack)} spare` : `${formatDuration(p.slack)} short`}</span>
    </button>
  );
}
