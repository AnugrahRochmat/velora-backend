import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createImportSession, type RideStore } from '../src/logic/import-session.ts';
import { makeFitFile } from './fit-files.ts';
import { memoryResults } from './memory-results.ts';

const WAIT_MS = 6000;

const noRides: RideStore = {
  countRides: () => 0,
  hasRideStartingAt: () => false,
  saveRide: () => undefined,
};

function newSession(results = memoryResults(), onProblem = vi.fn()) {
  return createImportSession({ rides: noRides, results, abandonAfterMs: WAIT_MS, onProblem });
}

/** An import of two files, the first still to be sent. */
function runningImport(results = memoryResults(), onProblem = vi.fn()) {
  const session = newSession(results, onProblem);
  const { id } = session.start();
  session.found(id, { totalFiles: 2, folderCount: 0, firstName: 'a.fit' });
  const send = (name: string, nextName?: string) =>
    session.importFile(
      id,
      { name, nextName, bytes: makeFitFile({ totals: { distanceKm: 20 } }) },
      () => undefined,
    );
  return { session, id, send };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the tab running an import', () => {
  it('has 6 s to open its connection, then the import is stopped (AC-13)', () => {
    const session = newSession();
    const { id } = session.start();

    vi.advanceTimersByTime(WAIT_MS - 1);
    expect(session.get(id).status).toBe('looking');
    vi.advanceTimersByTime(1);

    expect(session.get(id)).toMatchObject({ status: 'stopped', totalFiles: null });
  });

  it('keeps its import running for as long as the connection is open', () => {
    const { session, id } = runningImport();
    session.connect(id, () => undefined);

    vi.advanceTimersByTime(3_600_000);

    expect(session.get(id).status).toBe('running');
  });

  it('ends the import 6 s after the connection drops, keeping what was added', async () => {
    const { session, id, send } = runningImport();
    const disconnect = session.connect(id, () => undefined);
    await send('a.fit', 'b.fit');

    disconnect?.();
    vi.advanceTimersByTime(WAIT_MS);

    expect(session.get(id)).toMatchObject({
      status: 'stopped',
      filesRead: 1,
      addedCount: 1,
      currentFileName: null,
    });
    await expect(send('b.fit')).rejects.toThrow('has ended');
  });

  it('can reconnect within 6 s, and the countdown starts again on the next break', () => {
    const { session, id } = runningImport();
    session.connect(id, () => undefined)?.();
    vi.advanceTimersByTime(WAIT_MS - 1);

    const disconnect = session.connect(id, () => undefined);
    vi.advanceTimersByTime(WAIT_MS);
    expect(session.get(id).status).toBe('running');
    disconnect?.();
    vi.advanceTimersByTime(WAIT_MS);

    expect(session.get(id).status).toBe('stopped');
  });

  it('is still there when an old connection closes after the new one opened', () => {
    const { session, id } = runningImport();
    const first = session.connect(id, () => undefined);
    session.connect(id, () => undefined);

    first?.();
    vi.advanceTimersByTime(WAIT_MS);

    expect(session.get(id).status).toBe('running');
  });

  it('lets a new import start once its own is ended', () => {
    const { session, id } = runningImport();
    vi.advanceTimersByTime(WAIT_MS);

    expect(session.start().id).not.toBe(id);
  });
});

describe('the connection of an import', () => {
  it('is closed by Velora when the import finishes, and no countdown follows', async () => {
    const results = memoryResults();
    const { session, id, send } = runningImport(results);
    const end = vi.fn();
    const disconnect = session.connect(id, end);
    await send('a.fit', 'b.fit');
    expect(end).not.toHaveBeenCalled();

    await send('b.fit');
    disconnect?.();
    vi.advanceTimersByTime(WAIT_MS);

    expect(end).toHaveBeenCalledOnce();
    expect(session.get(id).status).toBe('finished');
  });

  it('is refused for an import that is not running', () => {
    const session = newSession();
    const { id } = session.start();
    session.found(id, { totalFiles: 0, folderCount: 1 });

    expect(session.connect(id, () => undefined)).toBeUndefined();
    expect(session.connect('unknown', () => undefined)).toBeUndefined();
  });

  it('ends no import when Velora itself stops (AC-4)', () => {
    const results = memoryResults();
    const { session, id } = runningImport(results);
    const end = vi.fn();
    const disconnect = session.connect(id, end);

    session.close();
    disconnect?.();
    vi.advanceTimersByTime(WAIT_MS);

    expect(end).toHaveBeenCalledOnce();
    expect(results.saved).toBeUndefined();
  });
});

describe('what the panel should show', () => {
  it('nothing before the first import', () => {
    expect(newSession().current()).toBeNull();
  });

  it('the running import, also after a tab said it was seen', () => {
    const { session, id } = runningImport();

    session.seen(id);

    expect(session.current()).toMatchObject({ id, status: 'running' });
  });

  it('an ended import until it has been seen; by its id also after that', () => {
    const { session, id } = runningImport();
    vi.advanceTimersByTime(WAIT_MS);
    expect(session.current()).toMatchObject({ id, status: 'stopped' });

    session.seen(id);

    expect(session.current()).toBeNull();
    expect(session.get(id).status).toBe('stopped');
  });

  it('the ended result after a restart, once (AC-4)', () => {
    const results = memoryResults();
    const { id } = runningImport(results);
    vi.advanceTimersByTime(WAIT_MS);

    const restarted = newSession(results);
    expect(restarted.current()).toMatchObject({ id, status: 'stopped' });
    restarted.seen(id);

    expect(newSession(results).current()).toBeNull();
  });

  it('nothing after Velora stopped during an import, also not an earlier result', () => {
    const results = memoryResults();
    const { session } = runningImport(results);
    vi.advanceTimersByTime(WAIT_MS);

    session.start();

    expect(newSession(results).current()).toBeNull();
  });

  it('the result also when it cannot be saved, and the problem is reported', () => {
    const results = memoryResults();
    results.saveResult = () => {
      throw new Error('Invented full disk');
    };
    const onProblem = vi.fn();
    const { session, id } = runningImport(results, onProblem);

    vi.advanceTimersByTime(WAIT_MS);

    expect(session.current()).toMatchObject({ id, status: 'stopped' });
    expect(onProblem).toHaveBeenCalledOnce();
  });

  it('refuses an unknown import', () => {
    const session = newSession();

    expect(() => session.get('unknown')).toThrow('does not know');
    expect(() => session.seen('unknown')).toThrow('does not know');
  });
});
