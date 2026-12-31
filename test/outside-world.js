// Loaded into a started Velora (node --import), to stand in for what a test cannot do:
// opening a browser, pressing Ctrl+C, closing the window and running an old Node.
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';

Object.assign(childProcess, {
  /** @param {string} command @param {string[]} args */
  spawn(command, args) {
    process.send?.({ opened: [command, ...args] });
    return new EventEmitter();
  },
});
syncBuiltinESMExports();

process.on('message', (message) => {
  if (message === 'crash') {
    setImmediate(() => {
      throw new Error('Invented crash');
    });
  } else {
    // Windows cannot send a signal to another process, so it is raised from inside.
    process.emit(/** @type {string} */ (message));
  }
});
// Waiting for messages must not keep Velora alive.
process.channel?.unref();

if (process.env['TEST_NODE_VERSION']) {
  Object.defineProperty(process, 'versions', {
    value: { ...process.versions, node: process.env['TEST_NODE_VERSION'] },
  });
}
