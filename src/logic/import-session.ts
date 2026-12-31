// The one import of the moment: its states and counts. It lives in memory only.
import { readRide } from './read-fit-file.ts';
import type { Ride } from './ride.ts';

/** How many added rides a result names. */
const NAMED_RIDES = 5;

/** What an import needs from storage. */
export interface RideStore {
  countRides(): number;
  hasRideStartingAt(startedAt: string): boolean;
  /** Keeps the original file and the ride, or throws and saves no ride. */
  saveRide(ride: Ride, original: Buffer, sourceFileName: string): void;
}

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
  failed: { name: string; reason: (typeof FAILURE_REASONS)[number] }[];
  ridesInVelora: number;
}

export interface FoundFiles {
  totalFiles: number;
  folderCount: number;
  firstName?: string | undefined;
}

export interface SentFile {
  name: string;
  /** Left out for the last file, which ends the import. */
  nextName?: string | undefined;
  bytes: Buffer;
}

export type Refusal = 'unknown' | 'already_running' | 'ended' | 'not_listed' | 'already_listed';

const REFUSALS: Record<Refusal, string> = {
  unknown: 'Velora does not know this import.',
  already_running: 'An import is already running.',
  ended: 'This import has ended.',
  not_listed: 'The files of this import are not listed yet.',
  already_listed: 'The files of this import are already listed.',
};

export class ImportRefused extends Error {
  readonly refusal: Refusal;

  constructor(refusal: Refusal) {
    super(REFUSALS[refusal]);
    this.refusal = refusal;
  }
}

/** Told about a file that did not go in, so that the reason can be logged. */
export type ProblemReport = (error: unknown, fileName: string) => void;

type State = Omit<Import, 'ridesInVelora'>;

export type ImportSession = ReturnType<typeof createImportSession>;

export function createImportSession(store: RideStore) {
  let current: State | undefined;
  const find = (id: string): State => known(current, id);
  const view = (state: State): Import =>
    structuredClone({ ...state, ridesInVelora: store.countRides() });

  return {
    start(): Import {
      if (current && isUnderWay(current)) {
        throw new ImportRefused('already_running');
      }
      current = newImport();
      return view(current);
    },

    found(id: string, files: FoundFiles): Import {
      const state = find(id);
      listFiles(state, files);
      return view(state);
    },

    async importFile(id: string, file: SentFile, report: ProblemReport): Promise<Import> {
      checkRunning(find(id));
      const ride = await tryToRead(file, report);
      // Asked again: reading takes a moment, in which the import can change.
      const state = find(id);
      checkRunning(state);
      if (ride) {
        count(state, ride, file.name, keep(store, ride, file, report));
      } else {
        state.failed.push({ name: file.name, reason: 'unreadable' });
      }
      state.filesRead += 1;
      moveOn(state, file.nextName);
      return view(state);
    },
  };
}

async function tryToRead(file: SentFile, report: ProblemReport): Promise<Ride | undefined> {
  try {
    return await readRide(file.bytes);
  } catch (error) {
    report(error, file.name);
    return undefined;
  }
}

function known(current: State | undefined, id: string): State {
  if (current?.id !== id) {
    throw new ImportRefused('unknown');
  }
  return current;
}

function listFiles(state: State, files: FoundFiles): void {
  if (state.status !== 'looking') {
    throw new ImportRefused(state.status === 'running' ? 'already_listed' : 'ended');
  }
  state.totalFiles = files.totalFiles;
  state.folderCount = files.folderCount;
  moveOn(state, files.totalFiles > 0 ? (files.firstName ?? '') : undefined);
}

function newImport(): State {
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

function isUnderWay({ status }: State): boolean {
  return status === 'looking' || status === 'running';
}

function checkRunning(state: State): void {
  if (state.status !== 'running') {
    throw new ImportRefused(state.status === 'looking' ? 'not_listed' : 'ended');
  }
}

/** To the next file, or to the end when there is none. */
function moveOn(state: State, nextName: string | undefined): void {
  state.status = nextName === undefined ? 'finished' : 'running';
  state.currentFileName = nextName ?? null;
}

type Outcome = 'added' | 'duplicate' | 'not_saved';

function keep(store: RideStore, ride: Ride, file: SentFile, report: ProblemReport): Outcome {
  try {
    // AC-7. Checked before saving, so the original of a saved ride is never overwritten.
    if (store.hasRideStartingAt(ride.startedAt)) {
      return 'duplicate';
    }
    store.saveRide(ride, file.bytes, file.name);
    return 'added';
  } catch (error) {
    report(error, file.name);
    return 'not_saved';
  }
}

function count(state: State, ride: Ride, fileName: string, outcome: Outcome): void {
  if (outcome === 'duplicate') {
    state.skipped.duplicates += 1;
  } else if (outcome === 'not_saved') {
    state.failed.push({ name: fileName, reason: 'not_saved' });
  } else {
    state.addedCount += 1;
    const { startedAt, distanceKm } = ride;
    state.newestAdded = [...state.newestAdded, { startedAt, distanceKm }]
      .sort((first, second) => second.startedAt.localeCompare(first.startedAt))
      .slice(0, NAMED_RIDES);
  }
}
