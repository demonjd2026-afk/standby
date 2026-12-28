import { DAY } from './time';
import { isCue, type Cue, type Id, type Rundown } from './types';

export interface Slot {
  /** Seconds after midnight on the show date. May pass 86,400 when a show runs past midnight. */
  start: number;
  end: number;
  /** Only for pinned cues: >0 is spare time above it, <0 is an overlap, 0 is a clean join. */
  gap: number;
  pinned: boolean;
  number: number;
}

export interface Section {
  start: number;
  end: number;
  duration: number;
  cues: number;
}

export interface Schedule {
  slots: Map<Id, Slot>;
  sections: Map<Id, Section>;
  /** Cues that will be played, in order. Skipped cues are left out. */
  playable: Cue[];
  start: number;
  end: number;
  duration: number;
}

/**
 * A pinned time has no date, so pick the day that puts it closest to where the plan already is.
 * 00:15 after a 23:50 cue is tomorrow; 19:55 after a 20:05 cue is a ten-minute overlap.
 */
export function resolvePinned(hardStart: number, cursor: number): number {
  const base = Math.floor(cursor / DAY) * DAY + hardStart;
  return [base - DAY, base, base + DAY].reduce((best, candidate) =>
    Math.abs(candidate - cursor) <= Math.abs(best - cursor) ? candidate : best,
  );
}

/** The whole plan in one pass. Start times are always derived, never stored, so they can't go stale. */
export function buildSchedule(doc: Rundown): Schedule {
  const slots = new Map<Id, Slot>();
  const sections = new Map<Id, Section>();
  const playable: Cue[] = [];
  let cursor = doc.startSec;
  let start = doc.startSec;
  let number = 0;
  let duration = 0;
  let section: Section | null = null;

  for (const row of doc.rows) {
    if (!isCue(row)) {
      section = { start: cursor, end: cursor, duration: 0, cues: 0 };
      sections.set(row.id, section);
      continue;
    }
    number += 1;
    if (row.skip) {
      slots.set(row.id, { start: cursor, end: cursor, gap: 0, pinned: false, number });
      continue;
    }
    const first = playable.length === 0;
    let at = cursor;
    let gap = 0;
    if (row.hardStart !== null) {
      at = first ? row.hardStart : resolvePinned(row.hardStart, cursor);
      gap = first ? 0 : at - cursor;
    }
    if (first) start = at;
    const end = at + row.duration;
    slots.set(row.id, { start: at, end, gap, pinned: first || row.hardStart !== null, number });
    playable.push(row);
    duration += row.duration;
    cursor = end;
    if (section) {
      if (section.cues === 0) section.start = at;
      section.end = end;
      section.duration += row.duration;
      section.cues += 1;
    }
  }
  return { slots, sections, playable, start, end: cursor, duration };
}
