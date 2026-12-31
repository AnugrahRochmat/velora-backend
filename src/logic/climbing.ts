import type { Recording } from './ride.ts';

/** Smaller rises are sensor noise. */
const SMALLEST_RISE_M = 2;

export function climbing({ readings, totals }: Recording): number | null {
  const heights = readings.flatMap(({ altitudeM }) => (altitudeM === null ? [] : [altitudeM]));
  if (heights.length === 0) {
    // AC-10: a total of 0 without any elevation reading says nothing was measured.
    return totals.climbingM || null;
  }
  return totals.climbingM ?? sumOfRises(heights);
}

function sumOfRises(heights: number[]): number {
  let total = 0;
  let low = heights[0] ?? 0;
  for (const height of heights) {
    if (height - low >= SMALLEST_RISE_M) {
      total += height - low;
      low = height;
    } else if (height < low) {
      low = height;
    }
  }
  return total;
}
