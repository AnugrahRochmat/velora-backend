import { describe, expect, it } from 'vitest';

import * as texts from '../src/logic/window-texts.js';

const address = 'http://127.0.0.1:4680';

// The exact texts of flow.md 4.1.
describe('start window texts', () => {
  it('says that Velora is starting', () => {
    expect(texts.STARTING).toBe('Starting Velora...');
  });

  it('says where Velora is running and how to stop it', () => {
    expect(texts.running(address)).toBe(
      'Velora is running. Your browser opens it at http://127.0.0.1:4680.\n' +
        'Keep this window open while you use Velora.\n' +
        'To stop Velora, close this window or press Ctrl+C.',
    );
  });

  it('says that Velora is already running', () => {
    expect(texts.ALREADY_RUNNING).toBe('Velora is already running. Opening it in your browser.');
  });

  it('says that another program uses the address', () => {
    expect(texts.addressTaken(address)).toBe(
      "Velora couldn't start: another program is using its address (http://127.0.0.1:4680). Close that program, then double-click Start Velora again.",
    );
  });

  it('says that the data folder cannot be written', () => {
    expect(texts.cannotSaveFiles('X:\\velora-data')).toBe(
      "Velora couldn't start: it can't save files in its data folder (X:\\velora-data). Check that the folder exists and isn't read-only, then double-click Start Velora again.",
    );
  });

  it('says that unfinished code does not open the real rides', () => {
    expect(texts.UNFINISHED_CODE).toBe(
      "Velora didn't start: unfinished code is checked out, and your real rides are only opened with finished code.",
    );
  });

  it('says that the data is newer than the code', () => {
    expect(texts.NEWER_DATA).toBe(
      "Velora couldn't start: its data was saved by a newer version. Update Velora, then try again.",
    );
  });

  it('says that Velora is not set up', () => {
    expect(texts.NOT_SET_UP).toBe(
      "Velora couldn't start: it isn't fully set up on this computer. Run the setup steps in the Velora README, then double-click Start Velora again.",
    );
  });

  it('introduces the details of any other reason', () => {
    expect(texts.UNEXPECTED_PROBLEM).toBe(
      "Velora couldn't start because of an unexpected problem. The details are below.",
    );
  });
});
