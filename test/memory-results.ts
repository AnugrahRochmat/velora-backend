import type { EndedImport, ResultStore } from '../src/logic/latest-import.ts';

/** Keeps the result in memory, as the database would between two starts. */
export function memoryResults(): ResultStore & { saved: EndedImport | undefined } {
  const results: ResultStore & { saved: EndedImport | undefined } = {
    saved: undefined,
    savedResult: () => structuredClone(results.saved),
    saveResult: (result) => {
      results.saved = structuredClone(result);
    },
    deleteResult: () => {
      results.saved = undefined;
    },
  };
  return results;
}
