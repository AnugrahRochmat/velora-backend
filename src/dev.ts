import path from 'node:path';

import { buildServer } from './api/server.ts';
import {
  BACKEND_DIR,
  DEV_PORT,
  FRONTEND_DIR,
  HOST,
  LOG_FILE_NAME,
  loadEnvFile,
  readSettings,
} from './config.ts';
import { prepareDataFolder } from './storage/data-folder.ts';

loadEnvFile();
const { dataDir, logLevel } = readSettings(process.env, BACKEND_DIR);
prepareDataFolder(dataDir, LOG_FILE_NAME);
const logFile = path.join(dataDir, LOG_FILE_NAME);

const server = await buildServer({
  frontendDir: FRONTEND_DIR,
  logger: { level: logLevel, file: logFile },
});
// The development port is fixed, because the frontend's dev server forwards to it.
await server.listen({ host: HOST, port: DEV_PORT });
console.log(`Velora backend (development): http://${HOST}:${String(DEV_PORT)}`);
console.log(`Warnings and errors are logged to ${logFile}`);
