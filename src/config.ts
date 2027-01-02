import { existsSync } from 'node:fs';
import path from 'node:path';

export const HOST = '127.0.0.1';
export const DEV_PORT = 4681;
export const API_VERSION = '0.4.0';
// 50 MB: the largest file an import takes.
export const LARGEST_FILE_BYTES = 52_428_800;
export const LOG_FILE_NAME = 'velora.log';
// AC-13 gives 10 s to notice a closed tab. Its connection may break and come back within this.
export const ABANDONED_IMPORT_MS = 6000;
// How soon the browser is told to reconnect, well within the time above.
export const RECONNECT_AFTER_MS = 1000;
// How long a write waits while another program holds the database. Nothing else is answered
// meanwhile, the screens give up after 3 s, and one request may write twice.
export const DATABASE_LOCK_WAIT_MS = 500;
// How long a start waits for whatever is at its address to answer.
export const ASK_ADDRESS_TIMEOUT_MS = 3000;
// AC-3: a second start closes its window by itself.
export const ALREADY_RUNNING_CLOSE_MS = 5000;

export const BACKEND_DIR = path.resolve(import.meta.dirname, '..');
export const FRONTEND_DIR = path.resolve(BACKEND_DIR, '../frontend/dist');

const DEFAULT_PORT = 4680;
// Seen from the backend folder: next to the Velora folder, outside all repos.
const DEFAULT_DATA_DIR = '../../data';
const DEFAULT_DEV_DATA_DIR = '../../data-dev';
const DEFAULT_LOG_LEVEL = 'warn';
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];
const HIGHEST_PORT = 65_535;

export interface Settings {
  port: number;
  dataDir: string;
  logLevel: string;
}

/** Adds the values of `backend/.env` to the environment. The file is optional. */
export function loadEnvFile(): void {
  const envFile = path.join(BACKEND_DIR, '.env');
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

export interface StartMode {
  /** `npm start`, as opposed to Start Velora. */
  isDevelopment: boolean;
  /** Only Start Velora passes this, and only finished code may use it. */
  usesRealRides: boolean;
}

export function readStartMode(args: string[]): StartMode {
  return {
    isDevelopment: args.includes('--development'),
    usesRealRides: args.includes('--real-rides'),
  };
}

export function readSettings(
  env: NodeJS.ProcessEnv,
  backendDir: string,
  mode: StartMode,
): Settings {
  return {
    port: readPort(env['PORT'], mode.isDevelopment ? DEV_PORT : DEFAULT_PORT),
    dataDir: readDataDir(env, backendDir, mode.usesRealRides),
    logLevel: readLogLevel(env['LOG_LEVEL']),
  };
}

function readDataDir(env: NodeJS.ProcessEnv, backendDir: string, usesRealRides: boolean): string {
  const real = path.resolve(backendDir, env['DATA_DIR'] || DEFAULT_DATA_DIR);
  const development = path.resolve(backendDir, env['DEV_DATA_DIR'] || DEFAULT_DEV_DATA_DIR);
  // Windows does not tell capitals apart in a folder name.
  if (real.toLowerCase() === development.toLowerCase()) {
    throw new Error('DATA_DIR and DEV_DATA_DIR in .env must be two different folders.');
  }
  return usesRealRides ? real : development;
}

function readPort(value: string | undefined, defaultPort: number): number {
  const port = Number(value || defaultPort);
  if (!Number.isInteger(port) || port < 1 || port > HIGHEST_PORT) {
    throw new Error(`PORT in .env must be a whole number from 1 to ${String(HIGHEST_PORT)}.`);
  }
  return port;
}

function readLogLevel(value: string | undefined): string {
  const logLevel = value || DEFAULT_LOG_LEVEL;
  if (!LOG_LEVELS.includes(logLevel)) {
    throw new Error(`LOG_LEVEL in .env must be one of: ${LOG_LEVELS.join(', ')}.`);
  }
  return logLevel;
}
