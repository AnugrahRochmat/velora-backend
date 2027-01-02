// The newest import: the running one, or the last one that ended. Only an ended
// one is saved, so after Velora stopped mid-import there is nothing to show (AC-4).
import { ImportRefused } from './import-refused.ts';
import { isUnderWay, newImport, type Import, type ImportState } from './import.ts';
import { shownOneDecimal } from './shown-values.ts';

export interface EndedImport {
  import: ImportState;
  /** The panel has shown it, so it is not shown again when the panel opens. */
  isSeen: boolean;
}

/** Where the last ended import is kept, over a restart too. */
export interface ResultStore {
  savedResult(): EndedImport | undefined;
  saveResult(result: EndedImport): void;
  deleteResult(): void;
}

export interface LatestImportNeeds {
  results: ResultStore;
  countRides: () => number;
  /** Told when a result could not be saved or deleted. Neither stops anything. */
  onProblem: (error: unknown) => void;
}

export function createLatestImport({ results, countRides, onProblem }: LatestImportNeeds) {
  let latest: EndedImport | undefined = results.savedResult();
  const view = (state: ImportState): Import => importView(state, countRides());
  const find = (id: string): ImportState => {
    if (latest?.import.id !== id) {
      throw new ImportRefused('unknown');
    }
    return latest.import;
  };
  const underWay = (): ImportState | undefined =>
    latest && isUnderWay(latest.import) ? latest.import : undefined;

  return {
    view,
    find,
    underWay,

    /** A new import replaces the earlier one and its saved result. */
    startNew(): ImportState {
      if (underWay()) {
        throw new ImportRefused('already_running');
      }
      forgetSaved(results, onProblem);
      latest = { import: newImport(), isSeen: false };
      return latest.import;
    },

    keepEnded(state: ImportState): void {
      saveEnded(results, state, onProblem);
    },

    /** What the panel should show: the running import, or an ended one not yet seen. */
    current(): Import | null {
      return latest && (underWay() || !latest.isSeen) ? view(latest.import) : null;
    },

    seen(id: string): Import {
      const state = find(id);
      // A running import has no result to have seen.
      if (!isUnderWay(state)) {
        latest = markSeen(results, state, onProblem);
      }
      return view(state);
    },
  };
}

/**
 * A copy to send. Distances are rounded here, not when they are saved, so that a
 * result saved by an earlier version shows the same way.
 */
function importView(state: ImportState, ridesInVelora: number): Import {
  const newestAdded = state.newestAdded.map((ride) => ({
    ...ride,
    distanceKm: shownOneDecimal(ride.distanceKm),
  }));
  return structuredClone({ ...state, newestAdded, ridesInVelora });
}

/**
 * A disk that refuses writes still lets an import start: each ride then says that
 * it was not saved, and what to check.
 */
function forgetSaved(results: ResultStore, onProblem: LatestImportNeeds['onProblem']): void {
  attempt(() => {
    results.deleteResult();
  }, onProblem);
}

/** If this fails, the result still shows until Velora stops. */
function saveEnded(
  results: ResultStore,
  state: ImportState,
  onProblem: LatestImportNeeds['onProblem'],
): void {
  attempt(() => {
    results.saveResult({ import: state, isSeen: false });
  }, onProblem);
}

/** Seen while Velora runs, even if the mark cannot be saved. */
function markSeen(
  results: ResultStore,
  state: ImportState,
  onProblem: LatestImportNeeds['onProblem'],
): EndedImport {
  const ended = { import: state, isSeen: true };
  attempt(() => {
    results.saveResult(ended);
  }, onProblem);
  return ended;
}

function attempt(write: () => void, onProblem: LatestImportNeeds['onProblem']): void {
  try {
    write();
  } catch (error) {
    onProblem(error);
  }
}
