// The newest import: the running one, or the last one that ended. Only an ended
// one is saved, so after Velora stopped mid-import there is nothing to show (AC-4).
import { ImportRefused } from './import-refused.ts';
import { isUnderWay, newImport, type Import, type ImportState } from './import.ts';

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
  /** Told when an ended import could not be saved. */
  onProblem: (error: unknown) => void;
}

export function createLatestImport({ results, countRides, onProblem }: LatestImportNeeds) {
  let latest: EndedImport | undefined = results.savedResult();
  const view = (state: ImportState): Import =>
    structuredClone({ ...state, ridesInVelora: countRides() });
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
      results.deleteResult();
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
        results.saveResult({ import: state, isSeen: true });
        latest = { import: state, isSeen: true };
      }
      return view(state);
    },
  };
}

function saveEnded(
  results: ResultStore,
  state: ImportState,
  onProblem: LatestImportNeeds['onProblem'],
): void {
  try {
    results.saveResult({ import: state, isSeen: false });
  } catch (error) {
    // The result still shows until Velora stops; the rides are saved already.
    onProblem(error);
  }
}
