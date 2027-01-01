// The one import of the moment: what each step of the importing tab does to it.
// While it runs it lives in memory only.
import { checkFile, FileNotImported } from './file-reasons.ts';
import { ImportRefused } from './import-refused.ts';
import {
  countFile,
  isUnderWay,
  type FailureReason,
  type Import,
  type ImportState,
  type NOT_SENT_REASONS,
  type Outcome,
} from './import.ts';
import { createLatestImport, type ResultStore } from './latest-import.ts';
import { readRide } from './read-fit-file.ts';
import type { Ride } from './ride.ts';
import { createTabWatch, type EndConnection } from './tab-watch.ts';

/** AC-15: a shorter recording is not added. */
const SHORTEST_RIDE_KM = 1;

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

export interface UnsentFile {
  name: string;
  reason: (typeof NOT_SENT_REASONS)[number];
  /** Left out for the last file, which ends the import. */
  nextName?: string | undefined;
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
  const { tab, settle, stopImport } = createEnding(latest, abandonAfterMs);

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
      const read = await tryToRead(file, report);
      // Asked again: reading takes a moment, in which the import can change.
      const state = latest.find(id);
      checkRunning(state);
      addFile(rides, state, { file, read, report });
      settle(state);
      return latest.view(state);
    },

    notSent(id: string, file: UnsentFile): Import {
      const state = latest.find(id);
      addUnsentFile(state, file);
      settle(state);
      return latest.view(state);
    },

    /** Returns what to call when the connection breaks, or nothing if not running. */
    connect(id: string, end: EndConnection): (() => void) | undefined {
      return latest.underWay()?.id === id ? tab.connect(end) : undefined;
    },

    ...panelRequests(latest, stopImport),

    /** Velora is stopping: that ends no import (AC-4). */
    close(): void {
      tab.release();
    },
  };
}

/** What the panel asks of an import. Any tab may, not only the one that sends the files. */
function panelRequests(
  latest: ReturnType<typeof createLatestImport>,
  stopImport: (state: ImportState) => void,
) {
  return {
    stop(id: string): Import {
      const state = latest.find(id);
      stopImport(state);
      return latest.view(state);
    },
    current: (): Import | null => latest.current(),
    get: (id: string): Import => latest.view(latest.find(id)),
    seen: (id: string): Import => latest.seen(id),
  };
}

/** An import ends with its last file, when it is stopped, or when its tab is gone. */
function createEnding(latest: ReturnType<typeof createLatestImport>, abandonAfterMs: number) {
  const tab = createTabWatch(abandonAfterMs, () => {
    // AC-13
    const state = latest.underWay();
    if (state) {
      stopImport(state);
    }
  });
  const settle = (state: ImportState): void => {
    if (!isUnderWay(state)) {
      tab.release();
      latest.keepEnded(state);
    }
  };
  /** What the import added stays (AC-5, AC-13). An ended one is left as it is. */
  const stopImport = (state: ImportState): void => {
    if (isUnderWay(state)) {
      state.status = 'stopped';
      state.currentFileName = null;
      settle(state);
    }
  };
  return { tab, settle, stopImport };
}

async function tryToRead(file: SentFile, report: ProblemReport): Promise<Ride | FailureReason> {
  try {
    checkFile(file.name, file.bytes);
    return await readRide(file.bytes);
  } catch (error) {
    report(error, file.name);
    return error instanceof FileNotImported ? error.reason : 'unreadable';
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

function addUnsentFile(state: ImportState, { name, reason, nextName }: UnsentFile): void {
  checkRunning(state);
  state.failed.push({ name, reason });
  finishFile(state, nextName);
}

interface ReadFile {
  file: SentFile;
  /** The ride, or why there is none. */
  read: Ride | FailureReason;
  report: ProblemReport;
}

/** Saves and counts the file, then goes on to the next. */
function addFile(rides: RideStore, state: ImportState, { file, read, report }: ReadFile): void {
  if (typeof read === 'string') {
    state.failed.push({ name: file.name, reason: read });
  } else {
    countFile(state, read, file.name, keep(rides, read, file, report));
  }
  finishFile(state, file.nextName);
}

function finishFile(state: ImportState, nextName: string | undefined): void {
  state.filesRead += 1;
  moveOn(state, nextName);
}

/** To the next file, or to the end when there is none. */
function moveOn(state: ImportState, nextName: string | undefined): void {
  state.status = nextName === undefined ? 'finished' : 'running';
  state.currentFileName = nextName ?? null;
}

/** The sport was checked when the file was read; then the length, then duplicates. */
function keep(store: RideStore, ride: Ride, file: SentFile, report: ProblemReport): Outcome {
  if (ride.distanceKm < SHORTEST_RIDE_KM) {
    return 'too_short';
  }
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
