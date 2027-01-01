// When a ride has distance, a 0 for average speed, riding time or total time counts as missing.
import { describe, expect, it } from 'vitest';

import { readRide } from '../src/logic/read-fit-file.ts';
import { makeFitFile, type InventedRide, type InventedTotals } from './fit-files.ts';

const rideFrom = (ride: InventedRide) => readRide(makeFitFile(ride));

/** 10 km in 1800 seconds, 300 of them paused, so 1500 seconds of riding. */
const RIDE: InventedRide = {
  readings: [
    { at: 0, distanceKm: 0, speedKmh: 20 },
    { at: 600, distanceKm: 4, speedKmh: 20 },
    { at: 900, distanceKm: 4, speedKmh: 0 },
    { at: 1800, distanceKm: 10, speedKmh: 20 },
  ],
  pauses: [[600, 900]],
};

/** Unlike what the readings give, so that it shows which one was taken. */
const TOTALS: InventedTotals = {
  distanceKm: 10,
  ridingSeconds: 1600,
  totalSeconds: 2000,
  speedKmh: 21,
};

describe('a total of 0 in a ride with distance', () => {
  it.each([
    // The speed is the distance over the ride's riding time: 10 km in 1600 s is 22.5 km/h.
    ['only average speed', { speedKmh: 0 }, [22.5, 1600, 2000]],
    ['only riding time', { ridingSeconds: 0 }, [21, 1500, 2000]],
    ['only total time', { totalSeconds: 0 }, [21, 1600, 1800]],
    // 10 km in 1500 s is 24 km/h.
    ['all three', { speedKmh: 0, ridingSeconds: 0, totalSeconds: 0 }, [24, 1500, 1800]],
  ])('is calculated from the readings: %s', async (_name, zeros, [speed, riding, total]) => {
    const ride = await rideFrom({ ...RIDE, totals: { ...TOTALS, ...zeros } });

    expect(ride.averageSpeedKmh).toBeCloseTo(speed ?? NaN, 2);
    expect(ride.ridingSeconds).toBe(riding);
    expect(ride.totalSeconds).toBe(total);
  });

  it('is calculated also when the distance comes from the readings', async () => {
    const totals = { distanceKm: 0, speedKmh: 0, ridingSeconds: 0, totalSeconds: 0 };

    const ride = await rideFrom({ ...RIDE, totals });

    expect(ride).toMatchObject({ distanceKm: 10, ridingSeconds: 1500, totalSeconds: 1800 });
    expect(ride.averageSpeedKmh).toBeCloseTo(24, 2);
  });

  it('leaves times at 0 and speed not recorded when the readings give nothing either', async () => {
    const ride = await rideFrom({
      readings: [{ at: 0, speedKmh: 20 }],
      totals: { distanceKm: 10, speedKmh: 0, ridingSeconds: 0, totalSeconds: 0 },
    });

    expect(ride).toMatchObject({ ridingSeconds: 0, totalSeconds: 0, averageSpeedKmh: null });
  });
});

describe('what a total of 0 does not change', () => {
  it('keeps the zeros of a ride without distance', async () => {
    const ride = await rideFrom({
      readings: [
        { at: 0, speedKmh: 0 },
        { at: 1800, speedKmh: 0 },
      ],
      totals: { distanceKm: 0, speedKmh: 0, ridingSeconds: 0, totalSeconds: 0 },
    });

    expect(ride).toMatchObject({
      distanceKm: 0,
      ridingSeconds: 0,
      totalSeconds: 0,
      averageSpeedKmh: 0,
    });
  });

  it('keeps distance, climbing, heart rate and cadence as they were', async () => {
    const readings = [
      { at: 0, altitudeM: 100, heartRate: 120, cadence: 80 },
      { at: 1800, altitudeM: 150, heartRate: 120, cadence: 80 },
    ];
    const totals = {
      distanceKm: 10,
      speedKmh: 0,
      ridingSeconds: 0,
      totalSeconds: 0,
      climbingM: 0,
      heartRate: 125,
    };

    const ride = await rideFrom({ readings, totals });

    expect(ride).toMatchObject({
      distanceKm: 10,
      climbingM: 0,
      averageHeartRateBpm: 125,
      averageCadenceRpm: 80,
    });
  });
});
