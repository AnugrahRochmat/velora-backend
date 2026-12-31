import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { readSettings, readStartMode, type StartMode } from '../src/config.ts';

const backendDir = path.resolve('velora', 'code', 'backend');
const startVelora: StartMode = { isDevelopment: false, usesRealRides: false };
const npmStart: StartMode = { isDevelopment: true, usesRealRides: false };
const realRides: StartMode = { isDevelopment: false, usesRealRides: true };
const read = (env: NodeJS.ProcessEnv, mode = startVelora) => readSettings(env, backendDir, mode);

describe('settings', () => {
  it('uses the defaults when nothing is set', () => {
    expect(read({})).toStrictEqual({
      port: 4680,
      dataDir: path.resolve('velora', 'data-dev'),
      logLevel: 'warn',
    });
  });

  it('treats an empty value as not set', () => {
    expect(read({ PORT: '', DATA_DIR: '', DEV_DATA_DIR: '', LOG_LEVEL: '' })).toStrictEqual(
      read({}),
    );
  });

  it('takes the values that are set, with a data folder seen from the backend', () => {
    const env = { PORT: '5000', DEV_DATA_DIR: '../my-data', LOG_LEVEL: 'info' };

    expect(read(env)).toStrictEqual({
      port: 5000,
      dataDir: path.resolve('velora', 'code', 'my-data'),
      logLevel: 'info',
    });
  });

  it.each(['abc', '0', '65536', '46.8'])('says in plain words that port %s is wrong', (port) => {
    expect(() => read({ PORT: port })).toThrow(
      'PORT in .env must be a whole number from 1 to 65535',
    );
  });

  it('says in plain words that a log level is wrong', () => {
    expect(() => read({ LOG_LEVEL: 'loud' })).toThrow('LOG_LEVEL in .env must be one of');
  });
});

describe('the data folder', () => {
  const env = { DATA_DIR: '../real', DEV_DATA_DIR: '../development' };
  const folder = (name: string) => path.resolve('velora', 'code', name);

  it('is the development one, unless real rides are asked for', () => {
    expect(read(env, startVelora).dataDir).toBe(folder('development'));
    expect(read(env, npmStart).dataDir).toBe(folder('development'));
    expect(read(env, realRides).dataDir).toBe(folder('real'));
  });

  it('is the real one next to the Velora folder by default', () => {
    expect(read({}, realRides).dataDir).toBe(path.resolve('velora', 'data'));
  });

  it.each(['../../data', '../../DATA/'])(
    'is refused when development would use the real one (%s)',
    (devDataDir) => {
      expect(() => read({ DEV_DATA_DIR: devDataDir })).toThrow('two different folders');
    },
  );
});

describe('the port', () => {
  it('is 4680 for Start Velora, also with real rides, and 4681 for npm start', () => {
    expect(read({}, startVelora).port).toBe(4680);
    expect(read({}, realRides).port).toBe(4680);
    expect(read({}, npmStart).port).toBe(4681);
  });

  it('is PORT for both when it is set', () => {
    expect(read({ PORT: '5000' }, startVelora).port).toBe(5000);
    expect(read({ PORT: '5000' }, npmStart).port).toBe(5000);
  });
});

describe('how Velora was started', () => {
  it.each([
    [[], startVelora],
    [['--development'], npmStart],
    [['--real-rides'], realRides],
  ])('%s', (args, mode) => {
    expect(readStartMode(args)).toStrictEqual(mode);
  });
});
