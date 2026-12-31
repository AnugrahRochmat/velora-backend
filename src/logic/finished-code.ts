/** What is checked out in one repository. */
export interface Checkout {
  branch: string;
  hasChanges: boolean;
}

const FINISHED_BRANCHES = ['develop', 'main'];

/** Real rides are only opened when every repository holds finished code. */
export function isFinishedCode(checkouts: Checkout[]): boolean {
  return checkouts.every(
    ({ branch, hasChanges }) => FINISHED_BRANCHES.includes(branch) && !hasChanges,
  );
}
