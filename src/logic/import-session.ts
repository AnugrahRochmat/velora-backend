// The one import of the moment: what each step of the importing tab does to it.
// While it runs it lives in memory only.
import { ImportRefused } from './import-refused.ts';
import { countFile, isUnderWay, type Import, type ImportState, type Outcome } from './import.ts';
import { createLatestImport, type ResultStore } from './latest-import.ts';
import { readRide } from './read-fit-file.ts';
import type { Ride } from './ride.ts';
import { createTabWatch, type EndConnection } from './tab-watch.ts';

/** What an import needs from storage for its rides. */
export interface RideStore {
  countRides(): number;
  hasRideStartingAt(startedAt: string): boolean;
  /** Keeps the original file and the ride, or throws and saves no ride. */
  saveRide(ride: Ride, original: Buffer, sourceFileName: string): void;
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

/** Told about a file that did not go in, so that the reason can be logged. */
export type ProblemReport = (error: unknown, fileName: string) => void;

export interface ImportSessionNeeds {
  rides: RideStore;
  results: ResultStore;
  /** How long an import runs without its tab's connection before it is ended. */
  abandonAfterMs: number;
  onProblem: (error: unknown) => void;
}

export type ImportSession = ReturnType<typeof createImportSession>;

export function createImportSession(needs: ImportSessionNeeds) {
  const { rides, results, abandonAfterMs, onProblem } = needs;
  const latest = createLatestImport({ results, onProblem, countRides: () => rides.countRides() });
  const { tab, settle } = createEnding(latest, abandonAfterMs);

  return {
    start(): Import {
      const state = latest.startNew();
      tab.expectTab();
      return latest.view(state);
    },

    found(id: string, files: FoundFiles): Import {
      const state = latest.find(id);
      listFiles(state, files);
      settle(state);
      return latest.view(state);
    },

    async importFile(id: string, file: SentFile, report: ProblemReport): Promise<Import> {
      checkRunning(latest.find(id));
      const ride = await tryToRead(file, report);
      // Asked again: reading takes a moment, in which the import can change.
      const state = latest.find(id);
      checkRunning(state);
      addFile(rides, state, { file, ride, report });
      settle(state);
      return latest.view(state);
    },

    /** Returns what to call when the connection breaks, or nothing if not running. */
    connect(id: string, end: EndConnection): (() => void) | undefined {
      return latest.underWay()?.id === id ? tab.connect(end) : undefined;
    },

    current: (): Import | null => latest.current(),
    get: (id: string): Import => latest.view(latest.find(id)),
    seen: (id: string): Import => latest.seen(id),

    /** Velora is stopping: that ends no import (AC-4). */
    close(): void {
      tab.release();
    },
  };
}

/** An import ends with its last file, or when its tab is gone. */
function createEnding(latest: ReturnType<typeof createLatestImport>, abandonAfterMs: number) {
  const tab = createTabWatch(abandonAfterMs, () => {
    // AC-13. What the import added stays.
    const state = latest.underWay();
    if (state) {
      state.status = 'stopped';
      state.currentFileName = null;
      settle(state);
    }
  });
  const settle = (state: ImportState): void => {
    if (!isUnderWay(state)) {
      tab.release();
      latest.keepEnded(state);
    }
  };
  return { tab, settle };
}

async function tryToRead(file: SentFile, report: ProblemReport): Promise<Ride | undefined> {
  try {
    return await readRide(file.bytes);
  } catch (error) {
    report(error, file.name);
    return undefined;
  }
}

function listFiles(state: ImportState, files: FoundFiles): void {
  if (state.status !== 'looking') {
    throw new ImportRefused(state.status === 'running' ? 'already_listed' : 'ended');
  }
  state.totalFiles = files.totalFiles;
  state.folderCount = files.folderCount;
  moveOn(state, files.totalFiles > 0 ? (files.firstName ?? '') : undefined);
}

function checkRunning(state: ImportState): void {
  if (state.status !== 'running') {
    throw new ImportRefused(state.status === 'looking' ? 'not_listed' : 'ended');
  }
}

interface ReadFile {
  file: SentFile;
  /** Nothing when the file could not be read. */
  ride: Ride | undefined;
  report: ProblemReport;
}

/** Saves and counts the file, then goes on to the next. */
function addFile(rides: RideStore, state: ImportState, { file, ride, report }: ReadFile): void {
  if (ride) {
    countFile(state, ride, file.name, keep(rides, ride, file, report));
  } else {
    state.failed.push({ name: file.name, reason: 'unreadable' });
  }
  state.filesRead += 1;
  moveOn(state, file.nextName);
}

/** To the next file, or to the end when there is none. */
function moveOn(state: ImportState, nextName: string | undefined): void {
  state.status = nextName === undefined ? 'finished' : 'running';
  state.currentFileName = nextName ?? null;
}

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
