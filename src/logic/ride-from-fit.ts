// The ride rules: what is taken from the file, what is calculated, what is not recorded.
import { averageCadence, averageHeartRate, withoutEmptySensors } from './averages.ts';
import { climbing } from './climbing.ts';
import type { Recording, Ride } from './ride.ts';
import { averageSpeed, distanceKm, ridingSeconds, totalSeconds } from './totals.ts';

export function rideFromRecording(recording: Recording): Ride {
  const riding = recording.totals.ridingSeconds ?? ridingSeconds(recording);
  const distance = recording.totals.distanceKm ?? distanceKm(recording.readings);
  return {
    startedAt: toWholeSecond(recording.startedAt),
    distanceKm: distance,
    ridingSeconds: riding,
    totalSeconds: recording.totals.totalSeconds ?? totalSeconds(recording),
    averageSpeedKmh: averageSpeed(recording, distance, riding),
    averageHeartRateBpm: averageHeartRate(recording),
    averageCadenceRpm: averageCadence(recording.readings),
    climbingM: climbing(recording),
    readings: withoutEmptySensors(recording.readings),
  };
}

function toWholeSecond(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}
