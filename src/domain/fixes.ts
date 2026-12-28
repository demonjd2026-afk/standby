import type { Command } from './commands';
import { newId } from './ids';
import type { Schedule } from './schedule';
import { isActive, type Show } from './show';
import { DAY, formatClock, spellDuration } from './time';
import { isCue, LIMITS, type Cue, type Id, type Rundown } from './types';

export interface Fix {
  key: string;
  label: string;
  /** The exact new value, shown before the user commits. */
  detail: string;
  command: Command | null;
  /** Why it can't be used right now. */
  blocked?: string;
}

export interface FixPlan {
  gap: number;
  moveThis: Fix;
  moveEarlier: Fix;
  durations: Fix[];
  insert: Fix;
}

const wrap = (sec: number) => ((sec % DAY) + DAY) % DAY;

/** The four ways to close a gap or overlap above a pinned cue. */
export function planFixes(doc: Rundown, schedule: Schedule, cueId: Id, show: Show): FixPlan | null {
  const { playable, slots } = schedule;
  const at = playable.findIndex((c) => c.id === cueId);
  const cue = playable[at];
  const gap = slots.get(cueId)?.gap ?? 0;
  if (at < 1 || !cue || gap === 0) return null;

  let anchorAt = at - 1;
  while (anchorAt > 0 && playable[anchorAt]!.hardStart === null) anchorAt -= 1;
  const anchor = playable[anchorAt]!;
  const anchorStart = slots.get(anchor.id)!.start + gap;
  const between = playable.slice(anchorAt, at);
  const started = show.status !== 'idle';
  const played = new Set(show.status === 'idle' ? [] : show.log.map((e) => e.cueId));
  const target = slots.get(cueId)!.start - gap;

  const moveEarlier: Fix = {
    key: 'earlier',
    label: anchorAt === 0 ? 'Move the show start' : `Move “${anchor.title || 'Untitled'}”`,
    detail: `to ${formatClock(anchorStart)}`,
    command:
      anchorAt === 0
        ? { type: 'setShowStart', sec: wrap(anchorStart) }
        : { type: 'patchCues', ids: [anchor.id], patch: { hardStart: wrap(anchorStart) } },
  };
  if (started) moveEarlier.blocked = 'Earlier cues have already played.';
  else if (anchorStart < 0) moveEarlier.blocked = 'That would start before midnight.';

  const durations = between.map((c): Fix => {
    const value = c.duration + gap;
    const fix: Fix = {
      key: c.id,
      label: c.title || 'Untitled cue',
      detail: value >= 0 ? `${spellDuration(c.duration)} → ${spellDuration(value)}` : spellDuration(c.duration),
      command: { type: 'patchCues', ids: [c.id], patch: { duration: value } },
    };
    if (value < 0) fix.blocked = 'The overlap is longer than this cue.';
    else if (value > LIMITS.duration) fix.blocked = 'A cue can be at most 24 hours.';
    else if (played.has(c.id)) fix.blocked = 'Already played, so its length is locked.';
    else if (isActive(show) && show.cueId === c.id) fix.blocked = 'On air. Use the +/− time buttons.';
    return fix;
  });

  const filler: Cue = {
    kind: 'cue', id: newId(), title: 'Filler', subtitle: '', duration: Math.max(0, gap),
    hardStart: null, auto: false, skip: false, color: 'none', cells: {},
  };
  const insert: Fix = {
    key: 'insert',
    label: 'Insert a filler cue',
    detail: gap > 0 ? spellDuration(gap) : '',
    command: { type: 'insert', rows: [filler], before: cueId },
  };
  if (gap < 0) insert.blocked = 'Another cue would make the overlap worse.';
  else if (doc.rows.filter(isCue).length >= LIMITS.rows) insert.blocked = 'This rundown is full.';

  return {
    gap,
    moveThis: {
      key: 'this',
      label: 'Move this cue',
      detail: `to ${formatClock(target)}`,
      command: { type: 'patchCues', ids: [cueId], patch: { hardStart: wrap(target) } },
    },
    moveEarlier,
    durations,
    insert,
  };
}
