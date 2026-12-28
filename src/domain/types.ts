/** All plan times are whole seconds. A clock time is seconds after midnight on the show date. */
export type Id = string;

export const COLORS = ['none', 'red', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'] as const;
export type Color = (typeof COLORS)[number];

export interface Column {
  id: Id;
  name: string;
  type: 'text' | 'select' | 'script';
  width: number;
  options: string[];
}

export interface Cue {
  kind: 'cue';
  id: Id;
  title: string;
  subtitle: string;
  /** Planned length in seconds. */
  duration: number;
  /** null = soft start (follows the cue above); a number = pinned time of day. */
  hardStart: number | null;
  /** Start by itself when its moment comes, without the operator pressing Next. */
  auto: boolean;
  skip: boolean;
  color: Color;
  cells: Record<Id, string>;
}

export interface Heading {
  kind: 'heading';
  id: Id;
  title: string;
}

export type Row = Cue | Heading;

export interface Rundown {
  id: Id;
  name: string;
  /** Show date, YYYY-MM-DD, in the device's time zone. */
  date: string;
  /** Show start, used by the first cue. */
  startSec: number;
  columns: Column[];
  rows: Row[];
}

export const LIMITS = {
  rows: 1000,
  columns: 16,
  options: 40,
  text: 8000,
  name: 160,
  duration: 86_399,
  importBytes: 2_000_000,
} as const;

export const isCue = (row: Row): row is Cue => row.kind === 'cue';
