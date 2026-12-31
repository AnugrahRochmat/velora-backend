// Plain JavaScript, so that it also runs on the Node versions it has to refuse.

/** The same as "engines" in package.json and the Node the automated checks use. */
export const MINIMUM_NODE_MAJOR = 26;

/**
 * @param {string} version such as "26.15.1"
 * @returns {boolean}
 */
export function isSupportedNode(version) {
  return Number(version.split('.')[0]) >= MINIMUM_NODE_MAJOR;
}
