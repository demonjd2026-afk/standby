import { describe, expect, it } from 'vitest';
import { apply } from '../src/domain/commands';
import { planFixes } from '../src/domain/fixes';
import { buildSchedule } from '../src/domain/schedule';
import { IDLE, startShow } from '../src/domain/show';
import type { Row } from '../src/domain/types';
import { cue, doc, random } from './helpers';

describe('schedule', () => {
  it('handles an empty rundown', () => {
    const s = buildSchedule(doc([]));
    expect([s.start, s.end, s.playable.length]).toEqual([36_000, 36_000, 0]);
  });
  it('chains soft cues and leaves skipped ones out of the time but not the numbering', () => {
    const s = buildSchedule(doc([cue('aaaa', 60), cue('bbbb', 600, { skip: true }), cue('cccc', 30)]));
    expect(s.slots.get('cccc')).toMatchObject({ start: 36_060, end: 36_090, number: 3 });
    expect(s.duration).toBe(90);
  });
  it('reports gaps and overlaps at a pinned cue', () => {
    const gapAt = (hardStart: number) => buildSchedule(doc([cue('aaaa', 600), cue('bbbb', 60, { hardStart })])).slots.get('bbbb')!.gap;
    expect([gapAt(36_900), gapAt(36_300), gapAt(36_600)]).toEqual([300, -300, 0]);
  });
  it('treats a pinned time just after midnight as tomorrow', () => {
    const s = buildSchedule(doc([cue('aaaa', 600), cue('bbbb', 60, { hardStart: 900 })], 85_800));
    expect(s.slots.get('bbbb')).toMatchObject({ start: 87_300, gap: 900 });
  });
  it('sums sections', () => {
    const s = buildSchedule(doc([{ kind: 'heading', id: 'head', title: 'A' }, cue('aaaa', 60), cue('bbbb', 60)]));
    expect(s.sections.get('head')).toEqual({ start: 36_000, end: 36_120, duration: 120, cues: 2 });
  });
  it('keeps its promises for 500 random rundowns', () => {
    const r = random(7);
    for (let n = 0; n < 500; n += 1) {
      const rows: Row[] = Array.from({ length: r(30) }, (_, i) =>
        cue(`c${n}q${i}`, r(3000), { skip: r(6) === 0, hardStart: r(5) === 0 ? r(86_400) : null }));
      const s = buildSchedule(doc(rows, r(86_400)));
      let cursor = s.start;
      for (const c of s.playable) {
        const slot = s.slots.get(c.id)!;
        expect(slot.start).toBe(cursor + slot.gap);
        expect(Math.abs(slot.gap)).toBeLessThanOrEqual(43_200);
        expect(slot.end - slot.start).toBe(c.duration);
        if (c.hardStart === null) expect(slot.gap).toBe(0);
        cursor = slot.end;
      }
      expect(s.end).toBe(cursor);
    }
  });
});

describe('fixes', () => {
  const build = (hardStart: number) => doc([cue('aaaa', 300), cue('bbbb', 600), cue('cccc', 60, { hardStart })]);
  it('offers nothing when the join is clean', () => {
    const d = build(36_900);
    expect(planFixes(d, buildSchedule(d), 'cccc', IDLE)).toBeNull();
  });
  it('every allowed fix really closes the gap or overlap', () => {
    for (const hard of [37_500, 36_700, 36_100]) {
      const d = build(hard);
      const plan = planFixes(d, buildSchedule(d), 'cccc', IDLE)!;
      const fixes = [plan.moveThis, plan.moveEarlier, plan.insert, ...plan.durations].filter((f) => !f.blocked);
      expect(fixes.length).toBeGreaterThan(1);
      for (const f of fixes) {
        const after = buildSchedule(apply(d, f.command!));
        expect(after.slots.get('cccc')!.gap, `${hard} ${f.key}`).toBe(0);
        if (f.key !== 'this') expect(after.slots.get('cccc')!.start).toBe(hard);
      }
    }
  });
  it('says why a fix is not possible', () => {
    const d = build(36_100); // 800 s overlap: longer than both cues above
    const plan = planFixes(d, buildSchedule(d), 'cccc', IDLE)!;
    expect(plan.durations.map((f) => f.blocked)).toEqual(Array(2).fill('The overlap is longer than this cue.'));
    expect(plan.insert.blocked).toMatch(/worse/);
  });
  it('locks played cues and backtiming during a show', () => {
    const d = build(37_500);
    const s = buildSchedule(d);
    const plan = planFixes(d, s, 'cccc', startShow(d, s, 1e12, 'rehearsal', 'bbbb'))!;
    expect(plan.moveEarlier.blocked).toMatch(/played/);
    expect(plan.durations[1]!.blocked).toMatch(/On air/);
    expect(plan.insert.blocked).toBeUndefined();
  });
});
