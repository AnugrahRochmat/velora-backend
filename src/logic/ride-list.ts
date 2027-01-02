// The ride list: every saved ride, each number as shown.
import type { Ride } from './ride.ts';
import { shownOneDecimal, shownWhole } from './shown-values.ts';

/** A saved ride's totals. `id` identifies the ride, for its page address. */
export type RideTotals = { id: number } & Omit<Ride, 'totalSeconds' | 'readings'>;

/** What the list needs from storage. */
export interface ListedRides {
  ridesNewestFirst(): RideTotals[];
}

export function rideList(rides: ListedRides): RideTotals[] {
  return rides.ridesNewestFirst().map(asShown);
}

function asShown(ride: RideTotals): RideTotals {
  return {
    ...ride,
    distanceKm: shownOneDecimal(ride.distanceKm),
    ridingSeconds: shownWhole(ride.ridingSeconds),
    averageSpeedKmh: ifRecorded(ride.averageSpeedKmh, shownOneDecimal),
    averageHeartRateBpm: ifRecorded(ride.averageHeartRateBpm, shownWhole),
    averageCadenceRpm: ifRecorded(ride.averageCadenceRpm, shownWhole),
    climbingM: ifRecorded(ride.climbingM, shownWhole),
  };
}

/** AC-3: what was not recorded stays empty, never 0. */
function ifRecorded(value: number | null, shown: (value: number) => number): number | null {
  return value === null ? null : shown(value);
}
