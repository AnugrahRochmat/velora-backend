// What an import is, and how its files are counted.
import type { Ride } from './ride.ts';

/** How many added rides a result names. */
const NAMED_RIDES = 5;

/** Why a file is not imported: one for each row of the Requirement's table. */
export const FAILURE_REASONS = [
  'not_fit',
  'cut_short',
  'unreadable',
  'no_ride',
  'not_a_ride',
  'unreachable',
  'not_saved',
] as const;

export type FailureReason = (typeof FAILURE_REASONS)[number];

/** Why the browser does not send a file: its reasons for not importing it. */
export const NOT_SENT_REASONS = ['not_fit', 'unreachable', 'unreadable'] as const;

export const IMPORT_STATUSES = ['looking', 'running', 'finished', 'stopped'] as const;

export interface Import {
  id: string;
  status: (typeof IMPORT_STATUSES)[number];
  totalFiles: number | null;
  folderCount: number | null;
  filesRead: number;
  currentFileName: string | null;
  addedCount: number;
  newestAdded: { startedAt: string; distanceKm: number }[];
  skipped: { duplicates: number; tooShort: number };
  failed: { name: string; reason: FailureReason }[];
  ridesInVelora: number;
}

/** An import as Velora keeps it. The number of rides is counted when it is asked for. */
export type ImportState = Omit<Import, 'ridesInVelora'>;

export type Outcome = 'added' | 'duplicate' | 'too_short' | 'not_saved';

export function newImport(): ImportState {
  return {
    id: crypto.randomUUID(),
    status: 'looking',
    totalFiles: null,
    folderCount: null,
    filesRead: 0,
    currentFileName: null,
    addedCount: 0,
    newestAdded: [],
    skipped: { duplicates: 0, tooShort: 0 },
    failed: [],
  };
}

export function isUnderWay({ status }: ImportState): boolean {
  return status === 'looking' || status === 'running';
}

export function countFile(state: ImportState, ride: Ride, name: string, outcome: Outcome): void {
  if (outcome === 'duplicate') {
    state.skipped.duplicates += 1;
  } else if (outcome === 'too_short') {
    state.skipped.tooShort += 1;
  } else if (outcome === 'not_saved') {
    state.failed.push({ name, reason: 'not_saved' });
  } else {
    state.addedCount += 1;
    const { startedAt, distanceKm } = ride;
    state.newestAdded = [...state.newestAdded, { startedAt, distanceKm }]
      .sort((first, second) => second.startedAt.localeCompare(first.startedAt))
      .slice(0, NAMED_RIDES);
  }
}
