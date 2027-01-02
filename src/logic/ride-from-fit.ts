// The ride rules: what is taken from the file, what is calculated, what is not recorded.
import { averageCadence, averageHeartRate, withoutEmptySensors } from './averages.ts';
import { climbing } from './climbing.ts';
import { rideShape } from './ride-shape.ts';
import type { Recording, Ride } from './ride.ts';
import { averageSpeed, distanceKm, fileTotal, ridingSeconds, totalSeconds } from './totals.ts';

export function rideFromRecording(recording: Recording): Ride {
  const distance = rideDistanceKm(recording);
  const riding = fileTotal(recording.totals.ridingSeconds, distance) ?? ridingSeconds(recording);
  return {
    startedAt: toWholeSecond(recording.startedAt),
    distanceKm: distance,
    ridingSeconds: riding,
    totalSeconds: fileTotal(recording.totals.totalSeconds, distance) ?? totalSeconds(recording),
    averageSpeedKmh: averageSpeed(recording, distance, riding),
    averageHeartRateBpm: averageHeartRate(recording),
    averageCadenceRpm: averageCadence(recording.readings),
    climbingM: climbing(recording),
    shape: rideShape(recording, distance),
    readings: withoutEmptySensors(recording.readings),
  };
}

/** A total distance of 0 counts as missing. */
function rideDistanceKm({ totals, readings }: Recording): number {
  const total = totals.distanceKm;
  return total !== undefined && total > 0 ? total : distanceKm(readings);
}

function toWholeSecond(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}
