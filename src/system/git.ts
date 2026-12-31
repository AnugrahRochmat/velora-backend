import { execFileSync } from 'node:child_process';

/** Throws when git cannot tell, for example outside a repository. */
export function readCheckout(folder: string): { branch: string; hasChanges: boolean } {
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', folder, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  return {
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    // New files count too; ignored ones do not.
    hasChanges: git('status', '--porcelain', '--untracked-files=normal') !== '',
  };
}
