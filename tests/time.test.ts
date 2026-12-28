import { describe, expect, it } from 'vitest';
import { formatClock, formatDuration, parseClock, parseDuration, spellDuration } from '../src/domain/time';

describe('durations', () => {
  it.each([
    ['90', 5400], ['5:30', 19_800], ['0:05:30', 330], ['4m30s', 270], ['4m 30s', 270], ['45s', 45], ['1h', 3600], ['0', 0], ['24:00:00', null],
    ['', null], ['abc', null], ['1:75', null], ['-5', null], ['1.5', null], ['1:2:3:4', null],
  ])('reads %j as %j', (input, want) => expect(parseDuration(input)).toBe(want));
  it('formats', () => {
    expect(formatDuration(270)).toBe('04:30');
    expect(formatDuration(3870)).toBe('1:04:30');
    expect(formatDuration(-65)).toBe('01:05');
    expect(spellDuration(0)).toBe('0s');
    expect(spellDuration(19_800)).toBe('5h 30m');
  });
});

describe('clock times', () => {
  it.each([
    ['19:30', 70_200], ['19:30:15', 70_215], ['1930', 70_200], ['7:30pm', 70_200], ['7 PM', 68_400], ['12am', 0], ['12pm', 43_200],
    ['24:00', null], ['7:60', null], ['13pm', null], ['', null], ['noon', null],
  ])('reads %j as %j', (input, want) => expect(parseClock(input)).toBe(want));
  it('wraps past midnight', () => expect(formatClock(86_400 + 900)).toBe('00:15:00'));
});
