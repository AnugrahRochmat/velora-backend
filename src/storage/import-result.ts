import type { ImportState } from '../logic/import.ts';
import type { ResultStore } from '../logic/latest-import.ts';
import type { VeloraDatabase } from './database.ts';

interface Row {
  import_json: string;
  is_seen: number;
}

export function createResultStore(database: VeloraDatabase): ResultStore {
  const find = database.prepare<[], Row>('SELECT import_json, is_seen FROM import_result');
  const save = database.prepare(
    'INSERT OR REPLACE INTO import_result (id, import_json, is_seen) VALUES (1, ?, ?)',
  );
  const remove = database.prepare('DELETE FROM import_result');
  return {
    savedResult() {
      const row = find.get();
      return (
        row && { import: JSON.parse(row.import_json) as ImportState, isSeen: row.is_seen === 1 }
      );
    },
    saveResult(result) {
      save.run(JSON.stringify(result.import), result.isSeen ? 1 : 0);
    },
    deleteResult() {
      remove.run();
    },
  };
}
