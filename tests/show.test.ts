import { describe, expect, it } from 'vitest';
import { buildSchedule } from '../src/domain/schedule';
import { readShow } from '../src/domain/schema';
import * as S from '../src/domain/show';
import { planEpoch } from '../src/domain/time';
import type { Row } from '../src/domain/types';
import { cue, doc } from './helpers';

const T = planEpoch('2026-12-28', 36_000);
const setup = (rows: Row[], mode: S.Mode = 'live', at = T) => {
  const d = doc(rows);
  const s = buildSchedule(d);
  return { d, s, show: S.startShow(d, s, at, mode) as S.ActiveShow };
};
const at = (sec: number) => T + sec * 1000;

describe('live show', () => {
  it('does nothing on an empty rundown', () => {
    const d = doc([]);
    expect(S.startShow(d, buildSchedule(d), T, 'live')).toEqual(S.IDLE);
  });
  it('counts down, runs over, and reports late', () => {
    const { d, s, show } = setup([cue('aaaa', 60), cue('bbbb', 60)]);
    expect(S.project(d, s, show, at(20))).toMatchObject({ remaining: 40, delta: 0 });
    expect(S.project(d, s, show, at(90))).toMatchObject({ remaining: -30, delta: 30 });
  });
  it('reports early after a quick cue', () => {
    const { d, s, show } = setup([cue('aaaa', 60), cue('bbbb', 60)]);
    const b = S.advance(d, s, show, at(45)) as S.ActiveShow;
    expect(S.project(d, s, b, at(45))!.delta).toBe(-15);
  });
  it('a pinned cue absorbs lateness when there is slack', () => {
    const { d, s, show } = setup([cue('aaaa', 60), cue('bbbb', 60, { hardStart: 36_120 })]);
    const p = S.project(d, s, show, at(90))!;
    expect(p.delta).toBe(0);
    expect(p.nextPinned!.slack).toBe(30);
  });
  it('freezes the countdown while paused but keeps drifting late', () => {
    const { d, s, show } = setup([cue('aaaa', 60), cue('bbbb', 60)]);
    const paused = S.pause(show, at(10));
    expect(S.project(d, s, paused, at(40))).toMatchObject({ remaining: 50, delta: 30 });
    const back = S.resume(paused, at(40));
    expect(S.project(d, s, back, at(50))!.remaining).toBe(40);
  });
  it('rehearsal moves the plan to now', () => {
    const { d, s, show } = setup([cue('aaaa', 60)], 'rehearsal', at(-50_000));
    expect(S.project(d, s, show, at(-50_000))!.delta).toBe(0);
  });
  it('nudges only the live length and never below zero', () => {
    const { d, s, show } = setup([cue('aaaa', 60), cue('bbbb', 60)]);
    expect(S.project(d, s, S.nudge(show, d.rows[0] as never, 60), at(0))!.delta).toBe(60);
    expect(S.liveDuration(S.nudge(show, d.rows[0] as never, -600), d.rows[0] as never)).toBe(0);
  });
  it('follows a cue picked by hand, forwards or back', () => {
    const { d, s, show } = setup([cue('aaaa', 60), cue('bbbb', 60), cue('cccc', 60)]);
    const c = S.advance(d, s, S.cueUp(show, 'cccc'), at(1)) as S.ActiveShow;
    expect(c.cueId).toBe('cccc');
    expect((S.advance(d, s, S.cueUp(c, 'aaaa'), at(2)) as S.ActiveShow).cueId).toBe('aaaa');
  });
  it('ends on the last cue and keeps the result', () => {
    const { d, s, show } = setup([cue('aaaa', 60)]);
    expect(S.advance(d, s, show, at(75))).toMatchObject({ status: 'ended', delta: 15, log: [{ cueId: 'aaaa' }] });
  });
});

describe('auto-start', () => {
  const rows = [cue('aaaa', 60), cue('bbbb', 60, { auto: true }), cue('cccc', 60, { auto: true }), cue('dddd', 60)];
  it('catches up after the laptop slept, at the exact moments cues were due', () => {
    const { d, s, show } = setup(rows);
    const woke = S.tick(d, s, show, at(500)) as S.ActiveShow;
    expect(woke).toMatchObject({ cueId: 'cccc', cueStartedAt: at(120) });
  });
  it('gives the same answer no matter how often it is called', () => {
    const { d, s, show } = setup(rows);
    let often: S.Show = show;
    for (let t = 0; t <= 300; t += 0.2) often = S.tick(d, s, often, at(t));
    expect(often).toEqual(S.tick(d, s, show, at(300)));
  });
  it('starts a pinned cue on its clock time, even early', () => {
    const { d, s, show } = setup([cue('aaaa', 600), cue('bbbb', 60, { auto: true, hardStart: 36_300 })]);
    expect(S.tick(d, s, show, at(299))).toBe(show);
    expect(S.tick(d, s, show, at(301))).toMatchObject({ cueId: 'bbbb', cueStartedAt: at(300) });
  });
  it('does not fire while paused, or for a pinned time that has gone', () => {
    const { d, s, show } = setup(rows);
    const p = S.pause(show, at(5));
    expect(S.tick(d, s, p, at(900))).toBe(p);
    const late = setup([cue('aaaa', 600), cue('bbbb', 60, { auto: true, hardStart: 36_300 })], 'live', at(400));
    expect(S.tick(late.d, late.s, late.show, at(5000))).toBe(late.show);
  });
  it('survives zero-length cues', () => {
    const { d, s, show } = setup([cue('aaaa', 0), cue('bbbb', 0, { auto: true }), cue('cccc', 0, { auto: true })]);
    expect(S.tick(d, s, show, at(0))).toMatchObject({ cueId: 'cccc' });
  });
});

describe('restoring a show', () => {
  it('round-trips, and drops one whose cue is gone', () => {
    const { d, show } = setup([cue('aaaa', 60)]);
    expect(readShow(JSON.parse(JSON.stringify(show)), d)).toEqual(show);
    expect(readShow(show, doc([cue('zzzz', 60)]))).toEqual(S.IDLE);
    for (const junk of [null, 1, 'x', [], {}, { status: 'running' }]) expect(readShow(junk, d)).toEqual(S.IDLE);
  });
});
