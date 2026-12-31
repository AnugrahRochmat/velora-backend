import type { Pause, Reading, RecordedReading, Recording } from './ride.ts';
import { ridingSecondsBetween } from './totals.ts';

/** How long the last reading of a recording counts. */
const LAST_READING_SECONDS = 1;

const isAboveZero = (value: number | null): value is number => value !== null && value > 0;

/** AC-9, AC-11: the file's own average, unless a reading is 0 or missing. */
export function averageHeartRate({ readings, pauses, totals }: Recording): number | null {
  if (!readings.some((reading) => isAboveZero(reading.heartRateBpm))) {
    return null;
  }
  const isComplete = readings.every((reading) => isAboveZero(reading.heartRateBpm));
  return (isComplete ? totals.heartRateBpm : undefined) ?? weightedHeartRate(readings, pauses);
}

/** Each reading counts for the riding time until the next one. */
function weightedHeartRate(readings: Reading[], pauses: Pause[]): number | null {
  let sum = 0;
  let seconds = 0;
  for (const [index, reading] of readings.entries()) {
    if (!isAboveZero(reading.heartRateBpm)) {
      continue;
    }
    const next = readings[index + 1];
    const covered = next
      ? ridingSecondsBetween(reading.secondsFromStart, next.secondsFromStart, pauses)
      : LAST_READING_SECONDS;
    sum += reading.heartRateBpm * covered;
    seconds += covered;
  }
  return seconds > 0 ? sum / seconds : null;
}

/** AC-9: zeros are left out; the file's own average is not used. */
export function averageCadence(readings: Reading[]): number | null {
  const pedalling = readings.map((reading) => reading.cadenceRpm).filter(isAboveZero);
  if (pedalling.length === 0) {
    return null;
  }
  return pedalling.reduce((sum, value) => sum + value, 0) / pedalling.length;
}

/**
 * AC-10, AC-11: a heart rate of 0 is not a reading. A cadence of 0 is (coasting),
 * unless the ride has none above 0, which means there was no sensor.
 */
export function withoutEmptySensors(readings: RecordedReading[]): Reading[] {
  const hasCadence = readings.some((reading) => isAboveZero(reading.cadenceRpm));
  return readings.map((reading) => ({
    secondsFromStart: reading.secondsFromStart,
    latitude: reading.latitude,
    longitude: reading.longitude,
    altitudeM: reading.altitudeM,
    speedKmh: reading.speedKmh,
    heartRateBpm: isAboveZero(reading.heartRateBpm) ? reading.heartRateBpm : null,
    cadenceRpm: hasCadence ? reading.cadenceRpm : null,
  }));
}
