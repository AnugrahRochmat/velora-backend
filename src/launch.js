// The first file that runs. It is plain JavaScript without any package on purpose:
// it must still work, and say so plainly, on an old Node or before `npm ci`.
import { isSupportedNode } from './logic/node-version.js';
import { NOT_SET_UP, STARTING, UNEXPECTED_PROBLEM } from './logic/window-texts.js';

const MISSING_PACKAGE_CODES = ['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'];

if (isSupportedNode(process.versions.node)) {
  console.log(STARTING);
  // Only failures of the start arrive here. A crash after it is left to Node, which shows it.
  import('./start.ts').then(({ startVelora }) => startVelora()).catch(reportFailure);
} else {
  console.log(NOT_SET_UP);
  process.exitCode = 1;
}

/** @param {unknown} error */
function reportFailure(error) {
  process.exitCode = 1;
  if (error instanceof Error && 'code' in error && isMissingPackage(error.code)) {
    console.log(NOT_SET_UP);
    return;
  }
  console.log(UNEXPECTED_PROBLEM);
  console.error(error);
}

/** @param {unknown} code */
function isMissingPackage(code) {
  return typeof code === 'string' && MISSING_PACKAGE_CODES.includes(code);
}
