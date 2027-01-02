// The numbers as the user sees them. One rounding rule, halves up, for the ride
// list and the import report, so that one ride never shows two distances.

/** Enough to keep every real value, few enough to drop the computer's tiny error. */
const SIGNIFICANT_DIGITS = 12;

function roundHalfUp(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  // 22.45 * 10 is 224.49999999999997, which would round down.
  return Math.round(Number((value * factor).toPrecision(SIGNIFICANT_DIGITS))) / factor;
}

export function shownWhole(value: number): number {
  return roundHalfUp(value, 0);
}

export function shownOneDecimal(value: number): number {
  return roundHalfUp(value, 1);
}
