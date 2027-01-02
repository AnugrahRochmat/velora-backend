import { describe, expect, it } from 'vitest';

import { rideShape, type ShapeReading } from '../src/logic/ride-shape.ts';
import type { Pause } from '../src/logic/ride.ts';

/** A reading as [seconds from the start, height in metres, distance in km]. */
type Spec = [number, number | null, (number | null)?];

const readingsOf = (specs: Spec[]): ShapeReading[] =>
  specs.map(([secondsFromStart, altitudeM, distanceKm = null]) => ({
    secondsFromStart,
    altitudeM,
    distanceKm,
  }));

const shapeOf = (specs: Spec[], rideKm = 10, pauses: Pause[] = []) =>
  rideShape({ readings: readingsOf(specs), pauses }, rideKm);

/** The points as [share, height above the lowest]. */
const pointsOf = (...args: Parameters<typeof shapeOf>) =>
  shapeOf(...args)?.points.map((point) => [point.distanceShare, point.aboveLowestM]);

/** Heights one second and one kilometre apart. */
const inARow = (...heights: (number | null)[]): Spec[] =>
  heights.map((height, index) => [index, height, index]);

const heightsAfterLeavingOut = (...heights: (number | null)[]) =>
  pointsOf(inARow(...heights), heights.length - 1)?.map(([, height]) => height);

describe('a ride shape', () => {
  it('is none without any elevation reading', () => {
    expect(shapeOf([])).toBeNull();
    expect(
      shapeOf([
        [0, null, 0],
        [60, null, 10],
      ]),
    ).toBeNull();
  });

  it('is flat from end to end for one reading', () => {
    expect(shapeOf([[30, 250, 5]])).toStrictEqual({
      reliefM: 0,
      points: [
        { distanceShare: 0, aboveLowestM: 0 },
        { distanceShare: 0.5, aboveLowestM: 0 },
        { distanceShare: 1, aboveLowestM: 0 },
      ],
    });
  });

  it('has relief 0 and every height 0 for a flat ride', () => {
    expect(shapeOf(inARow(80, 80, 80), 2)).toMatchObject({ reliefM: 0 });
    expect(heightsAfterLeavingOut(80, 80, 80)).toStrictEqual([0, 0, 0]);
  });

  it('has heights above the lowest point, and the largest as its relief', () => {
    expect(shapeOf(inARow(104, 120, 100), 2)).toStrictEqual({
      reliefM: 20,
      points: [
        { distanceShare: 0, aboveLowestM: 4 },
        { distanceShare: 0.5, aboveLowestM: 20 },
        { distanceShare: 1, aboveLowestM: 0 },
      ],
    });
  });

  it('sends metres with one decimal and shares with three, halves up', () => {
    const specs: Spec[] = [
      [0, 100, 0],
      [1, 112.35, 1.2345],
      [2, 100, 10],
    ];

    expect(shapeOf(specs)).toMatchObject({ reliefM: 12.4 });
    expect(pointsOf(specs)?.[1]).toStrictEqual([0.123, 12.4]);
    expect(
      pointsOf([
        [0, 1, 0],
        [1, 2, 0.005],
        [2, 1, 10],
      ])?.[1],
    ).toStrictEqual([0.001, 1]);
  });
});

describe('where a reading sits along the ride', () => {
  it('is at its own distance', () => {
    expect(
      pointsOf([
        [0, 10, 0],
        [10, 11, 8],
        [100, 12, 10],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.8, 1],
      [1, 2],
    ]);
  });

  it('is by riding time, without pauses, when the file gives no distance', () => {
    const specs: Spec[] = [
      [0, 10],
      [100, 11],
      [1100, 12],
      [1200, 13],
    ];

    expect(pointsOf(specs, 10, [{ from: 100, to: 1100 }])).toStrictEqual([
      [0, 0],
      [0.5, 1],
      [0.5, 2],
      [1, 3],
    ]);
  });

  it('is by riding time when the distance counter stays at 0', () => {
    expect(
      pointsOf([
        [0, 10, 0],
        [25, 11, 0],
        [100, 12, 0],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.25, 1],
      [1, 2],
    ]);
  });

  it('is between its neighbours by time when only some readings have a distance', () => {
    expect(
      pointsOf([
        [0, 10, 0],
        [10, 11, 2],
        [20, 12],
        [50, 13, 6],
        [100, 14, 10],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.2, 1],
      [0.3, 2],
      [0.6, 3],
      [1, 4],
    ]);
  });

  it('counts from the start of the ride before the first distance', () => {
    expect(
      pointsOf([
        [0, 10],
        [10, 11],
        [20, 12, 4],
        [40, 13, 10],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.2, 1],
      [0.4, 2],
      [1, 3],
    ]);
  });

  it('counts to the end of the ride after the last distance', () => {
    expect(
      pointsOf([
        [0, 10, 0],
        [20, 11, 4],
        [60, 12],
        [100, 13],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.4, 1],
      [0.7, 2],
      [1, 3],
    ]);
  });

  it('uses the distance of a reading that has no elevation', () => {
    expect(
      pointsOf([
        [0, 10, 0],
        [10, null, 8],
        [15, 11],
        [20, 12, 10],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.9, 1],
      [1, 2],
    ]);
  });

  it('never goes back, and never past the end', () => {
    expect(
      pointsOf([
        [0, 10, 0],
        [1, 11, 6],
        [2, 12, 4],
        [3, 13, 12],
      ]),
    ).toStrictEqual([
      [0, 0],
      [0.6, 1],
      [0.6, 2],
      [1, 3],
    ]);
  });

  it('is at the start for a recording with no length in time or distance', () => {
    expect(pointsOf([[0, 10]], 0)).toStrictEqual([
      [0, 0],
      [1, 0],
    ]);
  });
});

describe('missing elevation', () => {
  it('in the middle is a straight line between both sides', () => {
    expect(pointsOf(inARow(10, null, 14), 2)).toStrictEqual([
      [0, 0],
      [1, 4],
    ]);
  });

  it('at the start and the end keeps the nearest reading level to that end', () => {
    expect(pointsOf(inARow(null, 10, 14, null, null), 4)).toStrictEqual([
      [0, 0],
      [0.25, 0],
      [0.5, 4],
      [1, 4],
    ]);
  });
});

describe('a lone wrong elevation reading', () => {
  it('more than 20 m above both neighbours is left out', () => {
    expect(heightsAfterLeavingOut(100, 600, 104)).toStrictEqual([0, 4]);
  });

  it('more than 20 m below both neighbours is left out', () => {
    expect(heightsAfterLeavingOut(100, 20, 104)).toStrictEqual([0, 4]);
  });

  it('exactly 20 m from a neighbour is kept, whatever the computer makes of it', () => {
    // 120.4 - 100.4 is a hair more than 20 for a computer.
    expect(heightsAfterLeavingOut(100.4, 120.4, 100.4)).toStrictEqual([0, 20, 0]);
    expect(heightsAfterLeavingOut(120.4, 100.4, 120.4)).toStrictEqual([20, 0, 20]);
  });

  it('is found next to a gap, by the readings on both sides of it', () => {
    expect(heightsAfterLeavingOut(100, null, 600, null, 104)).toStrictEqual([0, 4]);
  });

  it('is never the first or the last reading', () => {
    expect(heightsAfterLeavingOut(600, 100, 100, 600)).toStrictEqual([500, 0, 0, 500]);
    expect(heightsAfterLeavingOut(600, 100)).toStrictEqual([500, 0]);
  });

  it('leaves a real climb', () => {
    expect(heightsAfterLeavingOut(100, 130, 160, 190)).toStrictEqual([0, 30, 60, 90]);
  });

  it('is not caught when two come in a row', () => {
    expect(heightsAfterLeavingOut(100, 600, 600, 100)).toStrictEqual([0, 500, 500, 0]);
  });
});
