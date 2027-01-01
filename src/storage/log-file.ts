import { appendFileSync } from 'node:fs';

/**
 * Where the log lines go. A line that cannot be written, as on a full disk, is shown
 * in the window instead. The logger's own file writer would stop Velora then.
 */
export function createLogFile(logFile: string): { write(line: string): void } {
  return {
    write(line) {
      try {
        appendFileSync(logFile, line);
      } catch (error) {
        console.error(line.trimEnd());
        console.error(error instanceof Error ? error.message : error);
      }
    },
  };
}
