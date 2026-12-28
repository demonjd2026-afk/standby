import { LIMITS } from './types';

export const DAY = 86_400;

const two = (n: number) => String(n).padStart(2, '0');
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** 19:30:00, wrapping past midnight. */
export function formatClock(sec: number): string {
  const s = mod(Math.round(sec), DAY);
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** Whole days past the show date. Shown as "+1" next to a clock time. */
export const dayOffset = (sec: number) => Math.floor(Math.round(sec) / DAY);

/** 04:30, or 1:04:30 from an hour up. */
export function formatDuration(sec: number): string {
  const s = Math.abs(Math.round(sec));
  const h = Math.floor(s / 3600);
  const rest = `${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
  return h > 0 ? `${h}:${rest}` : rest;
}

/** Full HH:MM:SS, used while editing so every segment is visible. */
export function formatSegments(sec: number): string {
  return `${two(Math.floor(sec / 3600))}:${two(Math.floor((sec % 3600) / 60))}:${two(sec % 60)}`;
}

/** 5h 30m, 90s -> 1m 30s. Said back to the user while they type a duration. */
export function spellDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h && `${h}h`, m && `${m}m`, s && `${s}s`].filter(Boolean).join(' ') || '0s';
}

/**
 * Read a typed duration. Matches the reference product: a bare number is minutes and
 * two segments are hours:minutes. Units ("4m30s", "45s") are accepted too.
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  let total: number;
  const units = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/.exec(text);
  if (/^\d+$/.test(text)) {
    total = Number(text) * 60;
  } else if (/^\d+(:\d{1,2}){1,2}$/.test(text)) {
    const [h = 0, m = 0, s = 0] = text.split(':').map(Number);
    if (m > 59 || s > 59) return null;
    total = h * 3600 + m * 60 + s;
  } else if (units) {
    const [, h = '0', m = '0', s = '0'] = units;
    total = Number(h) * 3600 + Number(m) * 60 + Number(s);
  } else {
    return null;
  }
  return total <= LIMITS.duration ? total : null;
}

/** Read a typed time of day: 19:30, 19:30:15, 1930, 7:30pm, 7pm. */
export function parseClock(input: string): number | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, '');
  const match =
    /^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?(am|pm)?$/.exec(text) ?? /^(\d{2})(\d{2})()(am|pm)?$/.exec(text);
  if (!match) return null;
  let h = Number(match[1]);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const half = match[4];
  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half === 'pm' ? 12 : 0);
  }
  return h < 24 && m < 60 && s < 60 ? h * 3600 + m * 60 + s : null;
}

/** Epoch ms of a plan time. The Date constructor applies daylight-saving rules for us. */
export function planEpoch(date: string, sec: number): number {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, sec).getTime();
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const clockOf = (epoch: number) => {
  const d = new Date(epoch);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
