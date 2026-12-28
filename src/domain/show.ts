import type { Schedule } from './schedule';
import { planEpoch } from './time';
import type { Cue, Id, Rundown } from './types';

/**
 * The live show is a small state machine: idle -> running <-> paused -> ended -> idle.
 * It stores moments (epoch ms), not counters, so a reload, a sleeping laptop or a second
 * window all work out the same remaining time from the same facts.
 */
export type Mode = 'live' | 'rehearsal';

export interface LogEntry {
  cueId: Id;
  startedAt: number;
  endedAt: number;
}

interface Common {
  mode: Mode;
  /** Shift between plan and reality. 0 when live; in rehearsal the plan is moved to "now". */
  offsetMs: number;
  startedAt: number;
  log: LogEntry[];
}

export interface ActiveShow extends Common {
  status: 'running' | 'paused';
  cueId: Id;
  cueStartedAt: number;
  /** Time already spent paused during this cue. */
  pausedMs: number;
  pausedAt: number | null;
  /** A cue the operator picked by hand; null means "the one below". */
  nextId: Id | null;
  /** Live changes to cue lengths, in seconds. The plan itself is not touched. */
  adjust: Record<Id, number>;
}

export interface EndedShow extends Common {
  status: 'ended';
  endedAt: number;
  /** Seconds late (+) or early (-) at the finish. */
  delta: number;
}

export type Show = { status: 'idle' } | ActiveShow | EndedShow;

export const IDLE: Show = { status: 'idle' };
export const isActive = (show: Show): show is ActiveShow =>
  show.status === 'running' || show.status === 'paused';

/** Rehearse unless we are within half an hour of the planned start. */
export function suggestMode(doc: Rundown, schedule: Schedule, now: number): Mode {
  return Math.abs(now - planEpoch(doc.date, schedule.start)) <= 30 * 60_000 ? 'live' : 'rehearsal';
}

export function startShow(doc: Rundown, schedule: Schedule, now: number, mode: Mode, fromId?: Id): Show {
  const first = schedule.playable.find((c) => c.id === fromId) ?? schedule.playable[0];
  if (!first) return IDLE;
  const planned = planEpoch(doc.date, schedule.slots.get(first.id)!.start);
  return {
    status: 'running',
    mode,
    offsetMs: mode === 'live' ? 0 : now - planned,
    startedAt: now,
    cueId: first.id,
    cueStartedAt: now,
    pausedMs: 0,
    pausedAt: null,
    nextId: null,
    adjust: {},
    log: [],
  };
}

export function nextCue(schedule: Schedule, show: ActiveShow): Cue | null {
  const { playable } = schedule;
  const chosen = show.nextId && playable.find((c) => c.id === show.nextId);
  if (chosen) return chosen;
  const i = playable.findIndex((c) => c.id === show.cueId);
  return i < 0 ? null : (playable[i + 1] ?? null);
}

export const liveDuration = (show: ActiveShow, cue: Cue) =>
  Math.max(0, cue.duration + (show.adjust[cue.id] ?? 0));

export function elapsedMs(show: ActiveShow, now: number): number {
  return Math.max(0, (show.pausedAt ?? now) - show.cueStartedAt - show.pausedMs);
}

/** Go to the next cue, or finish the show if there is none. `at` is when it really happened. */
export function advance(doc: Rundown, schedule: Schedule, show: ActiveShow, at: number): Show {
  const next = nextCue(schedule, show);
  if (!next) return endShow(doc, schedule, show, at);
  return {
    ...show,
    status: 'running',
    cueId: next.id,
    cueStartedAt: at,
    pausedMs: 0,
    pausedAt: null,
    nextId: null,
    log: [...show.log, { cueId: show.cueId, startedAt: show.cueStartedAt, endedAt: at }],
  };
}

export function endShow(doc: Rundown, schedule: Schedule, show: ActiveShow, at: number): EndedShow {
  const plannedEnd = planEpoch(doc.date, schedule.end) + show.offsetMs;
  return {
    status: 'ended',
    mode: show.mode,
    offsetMs: show.offsetMs,
    startedAt: show.startedAt,
    endedAt: at,
    delta: Math.round((at - plannedEnd) / 1000),
    log: [...show.log, { cueId: show.cueId, startedAt: show.cueStartedAt, endedAt: at }],
  };
}

export const pause = (show: ActiveShow, now: number): ActiveShow =>
  show.status === 'paused' ? show : { ...show, status: 'paused', pausedAt: now };

export const resume = (show: ActiveShow, now: number): ActiveShow =>
  show.pausedAt === null
    ? show
    : { ...show, status: 'running', pausedMs: show.pausedMs + now - show.pausedAt, pausedAt: null };

/** Add or take time on the cue that is on air. It can't go below zero length. */
export function nudge(show: ActiveShow, cue: Cue, seconds: number): ActiveShow {
  const change = Math.max(-cue.duration, (show.adjust[cue.id] ?? 0) + seconds);
  return { ...show, adjust: { ...show.adjust, [cue.id]: change } };
}

export const cueUp = (show: ActiveShow, id: Id): ActiveShow =>
  id === show.cueId ? show : { ...show, nextId: id };

/**
 * Auto-start. Cues start at the exact boundary rather than at the tick that noticed it, so a
 * laptop that slept through three cues wakes up in the right place, and two open windows agree
 * without having to elect a leader.
 */
export function tick(doc: Rundown, schedule: Schedule, show: Show, now: number): Show {
  let state = show;
  for (let guard = 0; guard <= schedule.playable.length; guard += 1) {
    if (state.status !== 'running') return state;
    const active: ActiveShow = state;
    const next = nextCue(schedule, active);
    const current = schedule.playable.find((c) => c.id === active.cueId);
    if (!next?.auto || !current) return state;
    const boundary =
      next.hardStart !== null
        ? planEpoch(doc.date, schedule.slots.get(next.id)!.start) + active.offsetMs
        : active.cueStartedAt + active.pausedMs + liveDuration(active, current) * 1000;
    // A pinned time that had already gone when this cue began can't start anything by itself.
    if (now < boundary || (next.hardStart !== null && boundary < active.cueStartedAt)) return state;
    state = advance(doc, schedule, active, boundary);
  }
  return state;
}

export interface Projection {
  cue: Cue;
  next: Cue | null;
  duration: number;
  elapsed: number;
  /** Seconds left; negative once the cue runs over. */
  remaining: number;
  /** Seconds the show will finish late (+) or early (-) if nothing else changes. */
  delta: number;
  endsAt: number;
  plannedEndsAt: number;
  /** Expected real start of every cue still to come, epoch ms. */
  starts: Map<Id, number>;
  /** The next pinned cue and how much time is spare (+) or missing (-) before it. */
  nextPinned: { cue: Cue; at: number; slack: number } | null;
}

/** Where the show will land from here: play out what is left, waiting for pinned cues. */
export function project(doc: Rundown, schedule: Schedule, show: ActiveShow, now: number): Projection | null {
  const { playable, slots } = schedule;
  const cue = playable.find((c) => c.id === show.cueId);
  if (!cue) return null;
  const next = nextCue(schedule, show);
  const duration = liveDuration(show, cue);
  const elapsed = elapsedMs(show, now);
  const left = duration * 1000 - elapsed;
  let cursor = now + Math.max(0, left);
  const starts = new Map<Id, number>();
  let nextPinned: Projection['nextPinned'] = null;

  if (next) {
    for (const upcoming of playable.slice(playable.indexOf(next))) {
      if (upcoming.hardStart !== null) {
        const at = planEpoch(doc.date, slots.get(upcoming.id)!.start) + show.offsetMs;
        nextPinned ??= { cue: upcoming, at, slack: Math.round((at - cursor) / 1000) };
        cursor = Math.max(cursor, at);
      }
      starts.set(upcoming.id, cursor);
      cursor += liveDuration(show, upcoming) * 1000;
    }
  }
  const plannedEndsAt = planEpoch(doc.date, schedule.end) + show.offsetMs;
  return {
    cue,
    next,
    duration,
    elapsed: elapsed / 1000,
    remaining: left / 1000,
    delta: Math.round((cursor - plannedEndsAt) / 1000),
    endsAt: cursor,
    plannedEndsAt,
    starts,
    nextPinned,
  };
}
