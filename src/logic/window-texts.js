// The texts of the start window, word for word as in the design (flow.md 4.1).
// Plain JavaScript, so that launch.js can use them on a Node too old for TypeScript.
// "Press any key to close this window." is added by Start Velora.cmd, which does the waiting.

export const STARTING = 'Starting Velora...';

export const ALREADY_RUNNING = 'Velora is already running. Opening it in your browser.';

export const NOT_SET_UP =
  "Velora couldn't start: it isn't fully set up on this computer. Run the setup steps in the Velora README, then double-click Start Velora again.";

export const UNEXPECTED_PROBLEM =
  "Velora couldn't start because of an unexpected problem. The details are below.";

export const UNFINISHED_CODE =
  "Velora didn't start: unfinished code is checked out, and your real rides are only opened with finished code.";

export const NEWER_DATA =
  "Velora couldn't start: its data was saved by a newer version. Update Velora, then try again.";

/** @param {string} address */
export function running(address) {
  return [
    `Velora is running. Your browser opens it at ${address}.`,
    'Keep this window open while you use Velora.',
    'To stop Velora, close this window or press Ctrl+C.',
  ].join('\n');
}

/** @param {string} address */
export function addressTaken(address) {
  return `Velora couldn't start: another program is using its address (${address}). Close that program, then double-click Start Velora again.`;
}

/** @param {string} folder */
export function cannotSaveFiles(folder) {
  return `Velora couldn't start: it can't save files in its data folder (${folder}). Check that the folder exists and isn't read-only, then double-click Start Velora again.`;
}
