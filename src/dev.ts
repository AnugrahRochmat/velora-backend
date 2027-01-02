import path from 'node:path';

import { buildServer } from './api/server.ts';
import {
  ABANDONED_IMPORT_MS,
  BACKEND_DIR,
  DEV_PORT,
  FRONTEND_DIR,
  HOST,
  LOG_FILE_NAME,
  loadEnvFile,
  readSettings,
  readStartMode,
} from './config.ts';
import { makeMissingShapes } from './logic/missing-shapes.ts';
import { prepareDataFolder } from './storage/data-folder.ts';
import { openDatabase } from './storage/database.ts';
import { createResultStore } from './storage/import-result.ts';
import { createLogFile } from './storage/log-file.ts';
import { createRideStore } from './storage/rides.ts';

loadEnvFile();
// Development never opens the real rides.
const mode = readStartMode(['--development']);
const { dataDir, logLevel } = readSettings(process.env, BACKEND_DIR, mode);
prepareDataFolder(dataDir, LOG_FILE_NAME);
const logFile = path.join(dataDir, LOG_FILE_NAME);

const database = openDatabase(dataDir);
const rideStore = createRideStore(database, dataDir);
const server = await buildServer({
  frontendDir: FRONTEND_DIR,
  logger: { level: logLevel, stream: createLogFile(logFile) },
  // The development port is fixed, because the frontend's dev server forwards to it.
  port: DEV_PORT,
  rideStore,
  resultStore: createResultStore(database),
  abandonAfterMs: ABANDONED_IMPORT_MS,
});
await makeMissingShapes(rideStore, (error, message) => {
  server.log.warn(error, message);
});
await server.listen({ host: HOST, port: DEV_PORT });
console.log(`Velora backend (development): http://${HOST}:${String(DEV_PORT)}`);
console.log(`Data folder: ${dataDir}`);
console.log(`Warnings and errors are logged to ${logFile}`);
