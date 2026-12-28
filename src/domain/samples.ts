import { newId } from './ids';
import { isoDate } from './time';
import type { Color, Column, Cue, Row, Rundown } from './types';

const column = (name: string, type: Column['type'], width: number, options: string[] = []): Column =>
  ({ id: newId(), name, type, width, options });

interface Line { t: string; s?: string; d: number; at?: number; c?: Color; auto?: boolean; skip?: boolean; cells?: string[] }

function rows(columns: Column[], lines: (string | Line)[]): Row[] {
  return lines.map((line): Row => {
    if (typeof line === 'string') return { kind: 'heading', id: newId(), title: line };
    const cells: Cue['cells'] = {};
    line.cells?.forEach((v, i) => { const c = columns[i]; if (c && v) cells[c.id] = v; });
    return {
      kind: 'cue', id: newId(), title: line.t, subtitle: line.s ?? '', duration: line.d, hardStart: line.at ?? null,
      auto: line.auto ?? false, skip: line.skip ?? false, color: line.c ?? 'none', cells,
    };
  });
}

const base = (name: string, startSec: number, columns: Column[], lines: (string | Line)[]): Rundown =>
  ({ id: newId(), name, date: isoDate(new Date()), startSec, columns, rows: rows(columns, lines) });

const H = 3600;
const M = 60;

export function awardsNight(): Rundown {
  const cols = [
    column('Stage', 'select', 150, ['Main', 'B-stage', 'House', 'Screens only']),
    column('Audio', 'text', 180),
    column('Lights', 'text', 180),
    column('Script', 'script', 300),
  ];
  return base('Lantern Awards 2026', 18 * H + 30 * M, cols, [
    'Doors',
    { t: 'House open', s: 'Walk-in playlist, sponsor loop', d: 25 * M, c: 'blue', cells: ['House', 'Playlist A at −18 dB', 'House at 60%, stage preset 1'] },
    { t: 'Five-minute call', s: 'Front of house to clear the foyer', d: 5 * M, cells: ['House', 'Chime, then VO 1', 'House at 40%', 'Ladies and gentlemen, please take your seats. Tonight’s ceremony begins in five minutes.'] },
    'Opening',
    { t: 'Blackout and opening film', d: 90, at: 19 * H, c: 'violet', cells: ['Screens only', 'Film track, full range', 'Blackout, 2 second fade'] },
    { t: 'Host welcome', s: 'Meera Kapoor', d: 4 * M, auto: true, c: 'amber', cells: ['Main', 'Handheld 1', 'Warm wash, follow spot 1', 'Good evening, and welcome to the Lantern Awards.\n\nTonight we celebrate people who kept a light on for someone else. Some of them have never stood on a stage before.\n\nBe kind. Be loud. Let’s begin.'] },
    { t: 'Dance company: “Tideline”', d: 6 * M + 30, c: 'pink', cells: ['Main', 'Track 2, no mics', 'Cue stack 10 to 24'] },
    'First awards',
    { t: 'Community Lantern', s: 'Presenter: Arjun Rao', d: 5 * M, cells: ['Main', 'Lectern pair', 'Lectern special', 'The first award goes to a neighbour.\n\nWhen the river came up in July, she opened her school hall and did not close it for nineteen days.'] },
    { t: 'Acceptance speech', d: 2 * M, c: 'amber', cells: ['Main', 'Lectern pair, play-off ready', 'Hold'] },
    { t: 'Young Maker Lantern', s: 'Presenter: Leela Menon', d: 5 * M, cells: ['Main', 'Lectern pair', 'Lectern special', 'Our next winner is sixteen. She built a water sensor from a broken phone, and then she built forty more.'] },
    { t: 'Backup act', s: 'Only if the B-stage reset runs long', d: 3 * M, skip: true, cells: ['B-stage', 'DI 3 and 4', 'Side light only'] },
    { t: 'String quartet', d: 6 * M, c: 'pink', cells: ['B-stage', 'DPA ×4', 'Slow blue fade up'] },
    'Broadcast window',
    { t: 'Live link to the city square', s: 'Broadcaster takes the feed on the dot', d: 8 * M, at: 19 * H + 35 * M, c: 'red', cells: ['Screens only', 'Clean feed to truck', 'Audience at 30%', 'Hello to everyone watching in the square! We can see you. Give us a wave.'] },
    { t: 'Lifetime Lantern', s: 'Presenter: Meera Kapoor', d: 9 * M, c: 'amber', cells: ['Main', 'Handheld 1, lectern pair', 'Gold wash', 'Some people win an award for one great year.\n\nThis one is for forty-one of them.'] },
    { t: 'Off-air handover', d: 60, auto: true, cells: ['Main', 'Clean feed out', 'Hold'] },
    'Finale',
    { t: 'All winners on stage', d: 3 * M, at: 19 * H + 50 * M, cells: ['Main', 'Handheld 1', 'Full stage'] },
    { t: 'Closing song', d: 5 * M + 30, c: 'pink', cells: ['Main', 'Full band', 'Cue stack 40 to 58, confetti on cue 55'] },
    { t: 'House up and walk-out', d: 10 * M, auto: true, c: 'blue', cells: ['House', 'Playlist B at −16 dB', 'House at 100%'] },
  ]);
}

export function podcast(): Rundown {
  const cols = [column('Who', 'select', 150, ['Host', 'Guest', 'Producer']), column('Notes', 'text', 260), column('Script', 'script', 320)];
  return base('Podcast recording', 11 * H, cols, [
    'Warm up',
    { t: 'Mic check', d: 5 * M, cells: ['Producer', 'Peaks around −12 dB'] },
    'Record',
    { t: 'Cold open', d: 60, c: 'violet', cells: ['Host', 'One line, then straight to music'] },
    { t: 'Introductions', d: 4 * M, cells: ['Host'] },
    { t: 'Main conversation', d: 25 * M, c: 'amber', cells: ['Guest', 'Leave room for the story about the ferry'] },
    { t: 'Quick questions', d: 6 * M, cells: ['Host'] },
    { t: 'Sign-off', d: 2 * M, cells: ['Host'] },
  ]);
}

export function blank(): Rundown {
  const cols = [column('Notes', 'text', 260), column('Script', 'script', 320)];
  return base('Untitled rundown', 9 * H, cols, [{ t: '', d: 5 * M }]);
}

export const emptyCue = (duration = 5 * M): Cue => ({
  kind: 'cue', id: newId(), title: '', subtitle: '', duration, hardStart: null, auto: false, skip: false, color: 'none', cells: {},
});
