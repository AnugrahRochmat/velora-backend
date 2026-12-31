import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { readSettings } from '../src/config.ts';

const backendDir = path.resolve('velora', 'code', 'backend');

describe('settings', () => {
  it('uses the defaults when nothing is set', () => {
    expect(readSettings({}, backendDir)).toStrictEqual({
      port: 4680,
      dataDir: path.resolve('velora', 'data'),
      logLevel: 'warn',
    });
  });

  it('treats an empty value as not set', () => {
    const settings = readSettings({ PORT: '', DATA_DIR: '', LOG_LEVEL: '' }, backendDir);

    expect(settings).toStrictEqual(readSettings({}, backendDir));
  });

  it('takes the values that are set, with the data folder seen from the backend', () => {
    const env = { PORT: '5000', DATA_DIR: '../my-data', LOG_LEVEL: 'info' };

    expect(readSettings(env, backendDir)).toStrictEqual({
      port: 5000,
      dataDir: path.resolve('velora', 'code', 'my-data'),
      logLevel: 'info',
    });
  });

  it.each(['abc', '0', '65536', '46.8'])('says in plain words that port %s is wrong', (port) => {
    expect(() => readSettings({ PORT: port }, backendDir)).toThrow(
      'PORT in .env must be a whole number from 1 to 65535',
    );
  });

  it('says in plain words that a log level is wrong', () => {
    expect(() => readSettings({ LOG_LEVEL: 'loud' }, backendDir)).toThrow(
      'LOG_LEVEL in .env must be one of',
    );
  });
});
