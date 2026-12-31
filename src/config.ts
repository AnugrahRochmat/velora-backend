import { existsSync } from 'node:fs';
import path from 'node:path';

export const HOST = '127.0.0.1';
export const DEV_PORT = 4681;
export const API_VERSION = '0.1.0';
export const LOG_FILE_NAME = 'velora.log';
// How long a start waits for whatever is at its address to answer.
export const ASK_ADDRESS_TIMEOUT_MS = 3000;
// AC-3: a second start closes its window by itself.
export const ALREADY_RUNNING_CLOSE_MS = 5000;

export const BACKEND_DIR = path.resolve(import.meta.dirname, '..');
export const FRONTEND_DIR = path.resolve(BACKEND_DIR, '../frontend/dist');

const DEFAULT_PORT = 4680;
// Seen from the backend folder: next to the Velora folder, outside all repos.
const DEFAULT_DATA_DIR = '../../data';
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

export function readSettings(env: NodeJS.ProcessEnv, backendDir: string): Settings {
  return {
    port: readPort(env['PORT']),
    dataDir: path.resolve(backendDir, env['DATA_DIR'] || DEFAULT_DATA_DIR),
    logLevel: readLogLevel(env['LOG_LEVEL']),
  };
}

function readPort(value: string | undefined): number {
  const port = Number(value || DEFAULT_PORT);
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
