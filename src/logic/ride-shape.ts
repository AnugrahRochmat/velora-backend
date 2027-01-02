// A ride's shape: its elevation along its distance, small enough to draw in one row.
import type { Pause, RecordedReading, RideShape } from './ride.ts';
import { shownOneDecimal, shownThreeDecimals, withoutComputerError } from './shown-values.ts';
import { ridingSecondsBetween } from './totals.ts';

/** AC-4: a reading further than this from both neighbours, on one side, is wrong. */
const LONE_WRONG_STEP_M = 20;
/** Each keeps its lowest and highest reading: enough for a drawing 124 px wide. */
const STRETCHES = 62;

export type ShapeReading = Pick<RecordedReading, 'secondsFromStart' | 'altitudeM' | 'distanceKm'>;

export interface ShapeSource {
  readings: ShapeReading[];
  pauses: Pause[];
}

interface Place {
  distanceShare: number;
  altitudeM: number;
}

/** Null when the ride has no elevation readings. */
export function rideShape(source: ShapeSource, rideKm: number): RideShape | null {
  const places = placesAlongRide(source, rideKm);
  if (places.length === 0) {
    return null;
  }
  const kept = thinned(levelToBothEnds(withoutLoneWrongReadings(places)));
  const heights = kept.map((place) => place.altitudeM);
  const lowest = Math.min(...heights);
  return {
    reliefM: shownOneDecimal(Math.max(...heights) - lowest),
    points: kept.map(({ distanceShare, altitudeM }) => ({
      distanceShare,
      aboveLowestM: shownOneDecimal(altitudeM - lowest),
    })),
  };
}

/** AC-4: the neighbours are the elevation readings recorded before and after. */
export function withoutLoneWrongReadings<T extends { altitudeM: number }>(readings: T[]): T[] {
  return readings.filter((reading, index) => {
    const before = readings[index - 1];
    const after = readings[index + 1];
    if (!before || !after) {
      return true;
    }
    const aboveBefore = withoutComputerError(reading.altitudeM - before.altitudeM);
    const aboveAfter = withoutComputerError(reading.altitudeM - after.altitudeM);
    const isFarAbove = Math.min(aboveBefore, aboveAfter) > LONE_WRONG_STEP_M;
    const isFarBelow = Math.max(aboveBefore, aboveAfter) < -LONE_WRONG_STEP_M;
    return !isFarAbove && !isFarBelow;
  });
}

/** The readings that have an elevation, each at its share of the ride. */
function placesAlongRide(source: ShapeSource, rideKm: number): Place[] {
  const shares = sharesOfRide(source, rideKm);
  let furthest = 0;
  return source.readings.flatMap(({ altitudeM }, index) => {
    // A counter that jumps back must not draw the line backwards.
    furthest = Math.max(furthest, Math.min(1, shares[index] ?? 0));
    return altitudeM === null ? [] : [{ distanceShare: shownThreeDecimals(furthest), altitudeM }];
  });
}

/** How far along the ride each reading is, from 0 to 1 or just past it. */
function sharesOfRide({ readings, pauses }: ShapeSource, rideKm: number): number[] {
  const ridingAt = (seconds: number) => ridingSecondsBetween(0, seconds, pauses);
  const end = ridingAt(readings.at(-1)?.secondsFromStart ?? 0);
  // A counter that stays at 0 says nothing about distance.
  const hasDistance = rideKm > 0 && readings.some((reading) => (reading.distanceKm ?? 0) > 0);
  if (!hasDistance) {
    return readings.map((reading) => (end > 0 ? ridingAt(reading.secondsFromStart) / end : 0));
  }
  const timed = readings.map(({ secondsFromStart, distanceKm }) => ({
    at: ridingAt(secondsFromStart),
    km: distanceKm,
  }));
  return kmAlongRide(timed, { at: end, km: rideKm }).map((km) => km / rideKm);
}

interface Anchor {
  at: number;
  km: number;
}

/** A reading without a distance sits between those that have one, by riding time. */
function kmAlongRide(readings: { at: number; km: number | null }[], end: Anchor): number[] {
  const known = readings.flatMap(({ at, km }) => (km === null ? [] : [{ at, km }]));
  const anchors = [{ at: 0, km: 0 }, ...known, end];
  let next = 1;
  return readings.map(({ at, km }) => {
    if (km !== null) {
      return km;
    }
    while (next < anchors.length - 1 && (anchors[next]?.at ?? 0) < at) {
      next += 1;
    }
    return kmBetween(anchors[next - 1] ?? end, anchors[next] ?? end, at);
  });
}

function kmBetween(from: Anchor, to: Anchor, at: number): number {
  const span = to.at - from.at;
  return span > 0 ? from.km + ((to.km - from.km) * (at - from.at)) / span : from.km;
}

/** Missing elevation at the start or end: the nearest reading stays level to it. */
function levelToBothEnds(places: Place[]): Place[] {
  const first = places[0];
  const last = places.at(-1);
  if (!first || !last) {
    return places;
  }
  const start = first.distanceShare > 0 ? [{ ...first, distanceShare: 0 }] : [];
  const end = last.distanceShare < 1 ? [{ ...last, distanceShare: 1 }] : [];
  // So a single reading also becomes a line: there are always two points or more.
  return [...start, ...places, ...end];
}

/** Both ends, and the lowest and highest reading of each stretch, in order. */
function thinned(places: Place[]): Place[] {
  const extremes = new Map<number, { lowest: Place; highest: Place }>();
  for (const place of places) {
    const stretch = Math.min(STRETCHES - 1, Math.floor(place.distanceShare * STRETCHES));
    const { lowest, highest } = extremes.get(stretch) ?? { lowest: place, highest: place };
    extremes.set(stretch, {
      lowest: place.altitudeM < lowest.altitudeM ? place : lowest,
      highest: place.altitudeM > highest.altitudeM ? place : highest,
    });
  }
  const chosen = new Set([...extremes.values()].flatMap((each) => [each.lowest, each.highest]));
  return places.filter(
    (place, index) => index === 0 || index === places.length - 1 || chosen.has(place),
  );
}
