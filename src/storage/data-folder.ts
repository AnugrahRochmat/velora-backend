import { mkdirSync } from 'node:fs';

export function createDataFolder(dataDir: string): void {
  mkdirSync(dataDir, { recursive: true });
}
