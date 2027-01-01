// Distance, time and speed, and how they are calculated when the file lacks them.
import type { Pause, RecordedReading, Recording } from './ride.ts';

const EARTH_RADIUS_KM = 6371;
const SECONDS_PER_HOUR = 3600;

/** The seconds between two moments, without the paused ones. */
export function ridingSecondsBetween(from: number, to: number, pauses: Pause[]): number {
  const paused = pauses.reduce(
    (sum, pause) => sum + Math.max(0, Math.min(to, pause.to) - Math.max(from, pause.from)),
    0,
  );
  return to - from - paused;
}

/** When a ride has distance, a 0 in the file for its speed or a time counts as missing. */
export function fileTotal(total: number | undefined, distance: number): number | undefined {
  return total === 0 && distance > 0 ? undefined : total;
}

export function totalSeconds({ readings }: Recording): number {
  return readings.at(-1)?.secondsFromStart ?? 0;
}

export function ridingSeconds(recording: Recording): number {
  return ridingSecondsBetween(0, totalSeconds(recording), recording.pauses);
}

/** The distance of the last reading that has one, else the way along the positions. */
export function distanceKm(readings: RecordedReading[]): number {
  const measured = readings.findLast((reading) => reading.distanceKm !== null)?.distanceKm;
  return measured ?? distanceAlongPositions(readings);
}

function distanceAlongPositions(readings: RecordedReading[]): number {
  const positions = readings.flatMap(({ latitude, longitude }) =>
    latitude === null || longitude === null ? [] : [{ latitude, longitude }],
  );
  return positions.reduce((sum, position, index) => {
    const previous = positions[index - 1];
    return previous ? sum + kmBetween(previous, position) : sum;
  }, 0);
}

interface Position {
  latitude: number;
  longitude: number;
}

/** The haversine formula. */
function kmBetween(from: Position, to: Position): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const halfChord =
    Math.sin(radians(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(radians(to.longitude - from.longitude) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(halfChord));
}

export function averageSpeed(
  { totals, readings }: Recording,
  distance: number,
  riding: number,
): number | null {
  const hasSpeed = readings.some((reading) => reading.speedKmh !== null);
  const total = fileTotal(totals.speedKmh, distance);
  // AC-10: a total of 0 without any speed reading says nothing was measured.
  if (total !== undefined && (total > 0 || hasSpeed)) {
    return total;
  }
  return distance > 0 && riding > 0 ? distance / (riding / SECONDS_PER_HOUR) : null;
}
