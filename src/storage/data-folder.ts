import { closeSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Creates the data folder if needed, and throws when Velora cannot save files there. */
export function prepareDataFolder(dataDir: string, logFileName: string): void {
  mkdirSync(dataDir, { recursive: true });
  const testFile = path.join(dataDir, `.velora-write-test-${String(process.pid)}`);
  writeFileSync(testFile, '');
  rmSync(testFile);
  // A log that cannot be added to would only fail later, while Velora runs.
  closeSync(openSync(path.join(dataDir, logFileName), 'a'));
}
