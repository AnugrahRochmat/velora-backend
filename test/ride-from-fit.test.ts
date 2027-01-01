import { describe, expect, it } from 'vitest';

import { readRide } from '../src/logic/read-fit-file.ts';
import { everySecond, makeFitFile, START, type InventedRide } from './fit-files.ts';

const rideFrom = (ride: InventedRide) => readRide(makeFitFile(ride));

describe('totals of the file (AC-9)', () => {
  it('takes the start, distance, times, speed and climbing as the file has them', async () => {
    const ride = await rideFrom({
      readings: everySecond(3, { distanceKm: 1, speedKmh: 10, altitudeM: 100 }),
      totals: {
        distanceKm: 20.5,
        ridingSeconds: 3600,
        totalSeconds: 4000,
        speedKmh: 20.5,
        climbingM: 150,
      },
    });

    expect(ride.startedAt).toBe('2020-01-01T06:00:00Z');
    expect(ride.distanceKm).toBeCloseTo(20.5, 3);
    expect(ride.ridingSeconds).toBe(3600);
    expect(ride.totalSeconds).toBe(4000);
    expect(ride.averageSpeedKmh).toBeCloseTo(20.5, 1);
    expect(ride.climbingM).toBe(150);
  });

  it('keeps each reading with its second, position, height and speed', async () => {
    const ride = await rideFrom({
      readings: [{ at: 7, latitude: 10, longitude: 20, altitudeM: 12, speedKmh: 18 }],
    });

    expect(ride.readings).toHaveLength(1);
    const [reading] = ride.readings;
    expect(reading?.secondsFromStart).toBe(7);
    expect(reading?.latitude).toBeCloseTo(10, 5);
    expect(reading?.longitude).toBeCloseTo(20, 5);
    expect(reading?.altitudeM).toBeCloseTo(12, 5);
    expect(reading?.speedKmh).toBeCloseTo(18, 1);
  });

  it('cannot read a file with neither a session nor readings', async () => {
    await expect(rideFrom({ totals: null })).rejects.toThrow('no ride');
  });

  it('cannot read a file that is cut short', async () => {
    const file = makeFitFile({ readings: everySecond(10) });

    await expect(readRide(file.subarray(0, file.length - 8))).rejects.toThrow();
  });

  it('cannot read a file that is not a ride file', async () => {
    await expect(readRide(Buffer.from('invented text, not a ride'))).rejects.toThrow();
  });
});

describe('heart rate (AC-9, AC-10, AC-11)', () => {
  it('takes the average of the file when every reading has a heart rate', async () => {
    const ride = await rideFrom({
      readings: everySecond(4, { heartRate: 120 }),
      totals: { heartRate: 123 },
    });

    expect(ride.averageHeartRateBpm).toBe(123);
  });

  it('saves 0 and missing as not recorded, and averages only the rest', async () => {
    const ride = await rideFrom({
      readings: [
        { at: 0, heartRate: 100 },
        { at: 1, heartRate: 0 },
        { at: 2 },
        { at: 3, heartRate: 140 },
      ],
      totals: { heartRate: 60 },
    });

    expect(ride.readings.map((reading) => reading.heartRateBpm)).toStrictEqual([
      100,
      null,
      null,
      140,
    ]);
    expect(ride.averageHeartRateBpm).toBe(120);
  });

  it('weighs each reading by the time it covers', async () => {
    const ride = await rideFrom({
      readings: [
        { at: 0, heartRate: 100 },
        { at: 9, heartRate: 0 },
        { at: 10, heartRate: 200 },
      ],
    });

    // 9 seconds at 100 and the last second at 200.
    expect(ride.averageHeartRateBpm).toBeCloseTo(110, 5);
  });

  it('leaves the time of a pause out of the average', async () => {
    const ride = await rideFrom({
      readings: [
        { at: 0, heartRate: 100 },
        { at: 1, heartRate: 200 },
        { at: 61, heartRate: 0 },
      ],
      pauses: [[1, 60]],
    });

    // 1 second at 100, and 1 second at 200 around the 59 paused ones.
    expect(ride.averageHeartRateBpm).toBeCloseTo(150, 5);
  });

  it.each([
    ['no heart rate at all', {}],
    ['only zeros', { heartRate: 0 }],
  ])('is not recorded with %s, even if the file has a total', async (_name, values) => {
    const ride = await rideFrom({ readings: everySecond(3, values), totals: { heartRate: 90 } });

    expect(ride.averageHeartRateBpm).toBeNull();
    expect(ride.readings.map((reading) => reading.heartRateBpm)).toStrictEqual([null, null, null]);
  });
});

describe('cadence (AC-9, AC-10)', () => {
  it('averages the readings above 0, not the total of the file, and keeps zeros', async () => {
    const ride = await rideFrom({
      readings: [{ at: 0, cadence: 80 }, { at: 1, cadence: 0 }, { at: 2 }, { at: 3, cadence: 90 }],
      totals: { cadence: 40 },
    });

    expect(ride.averageCadenceRpm).toBe(85);
    expect(ride.readings.map((reading) => reading.cadenceRpm)).toStrictEqual([80, 0, null, 90]);
  });

  it('is not recorded, with all its readings, when none is above 0', async () => {
    const ride = await rideFrom({
      readings: everySecond(3, { cadence: 0 }),
      totals: { cadence: 0 },
    });

    expect(ride.averageCadenceRpm).toBeNull();
    expect(ride.readings.map((reading) => reading.cadenceRpm)).toStrictEqual([null, null, null]);
  });
});

describe('climbing without elevation readings (AC-10)', () => {
  it.each([
    ['a total of 0', { climbingM: 0 }, null],
    ['no total', {}, null],
    ['a total above 0', { climbingM: 40 }, 40],
  ])('with %s is %s', async (_name, totals, expected) => {
    const ride = await rideFrom({ readings: everySecond(3), totals });

    expect(ride.climbingM).toBe(expected);
  });

  it('stays 0 when there are elevation readings', async () => {
    const ride = await rideFrom({
      readings: everySecond(3, { altitudeM: 20 }),
      totals: { climbingM: 0 },
    });

    expect(ride.climbingM).toBe(0);
  });
});

describe('a ride without sensors (AC-10)', () => {
  it('saves what was never recorded as not recorded, never as 0', async () => {
    const ride = await rideFrom({
      readings: everySecond(3),
      totals: { speedKmh: 0, climbingM: 0, ridingSeconds: 3 },
    });

    expect(ride).toMatchObject({
      averageSpeedKmh: null,
      averageHeartRateBpm: null,
      averageCadenceRpm: null,
      climbingM: null,
    });
    expect(ride.readings[0]).toStrictEqual({
      secondsFromStart: 0,
      latitude: null,
      longitude: null,
      altitudeM: null,
      speedKmh: null,
      heartRateBpm: null,
      cadenceRpm: null,
    });
  });
});

describe('totals the file lacks', () => {
  it('counts riding time without the pauses, and total time with them', async () => {
    const ride = await rideFrom({
      readings: [{ at: 0 }, { at: 100 }, { at: 400 }, { at: 500 }],
      pauses: [[100, 400]],
      totals: null,
    });

    expect(ride.startedAt).toBe('2020-01-01T06:00:00Z');
    expect(ride.ridingSeconds).toBe(200);
    expect(ride.totalSeconds).toBe(500);
  });

  it('takes the distance of the last reading, and speed as distance over riding time', async () => {
    const ride = await rideFrom({
      readings: [
        { at: 0, distanceKm: 0 },
        { at: 1800, distanceKm: 10 },
      ],
      totals: null,
    });

    expect(ride.distanceKm).toBeCloseTo(10, 3);
    expect(ride.averageSpeedKmh).toBeCloseTo(20, 2);
  });

  it('measures the distance from the positions when no reading has one', async () => {
    const ride = await rideFrom({
      readings: [
        { at: 0, latitude: 0, longitude: 10 },
        { at: 60, latitude: 0.01, longitude: 10 },
      ],
    });

    // One hundredth of a degree of latitude is about 1.11 km.
    expect(ride.distanceKm).toBeCloseTo(1.112, 2);
  });

  it.each([
    [
      'the distance of the last reading',
      [{ at: 0 }, { at: 1800, distanceKm: 10, latitude: 0, longitude: 10 }],
      10,
    ],
    [
      'the way along the positions, without a reading that has a distance',
      [
        { at: 0, latitude: 0, longitude: 10 },
        { at: 1800, latitude: 0.09, longitude: 10 },
      ],
      10.0075,
    ],
    [
      '0, when the distance counter stays 0, whatever the positions say',
      [
        { at: 0, distanceKm: 0, latitude: 0, longitude: 10 },
        { at: 1800, distanceKm: 0, latitude: 0.09, longitude: 10 },
      ],
      0,
    ],
    ['0, with no distance anywhere', [{ at: 0 }, { at: 1800 }], 0],
  ])('reads a total distance of 0 as missing, and takes %s', async (_name, readings, km) => {
    const ride = await rideFrom({ readings, totals: { distanceKm: 0, ridingSeconds: 1800 } });

    expect(ride.distanceKm).toBeCloseTo(km, 2);
  });

  it('calculates a missing average speed from that same distance', async () => {
    const ride = await rideFrom({
      readings: [{ at: 0 }, { at: 1800, distanceKm: 10 }],
      totals: { distanceKm: 0, ridingSeconds: 1800 },
    });

    expect(ride.averageSpeedKmh).toBeCloseTo(20, 2);
  });

  it('counts only rises of at least 2 m as climbing', async () => {
    const heights = [100, 101, 100, 101, 102, 101, 110, 105, 108];
    const ride = await rideFrom({
      readings: heights.map((altitudeM, at) => ({ at, altitudeM })),
    });

    // 100 to 102, 101 to 110 and 105 to 108.
    expect(ride.climbingM).toBeCloseTo(14, 5);
  });

  it('starts at the start of the session, also when a reading is a second earlier', async () => {
    const ride = await rideFrom({ start: START, readings: [{ at: -1 }, { at: 5 }] });

    expect(ride.startedAt).toBe('2020-01-01T06:00:00Z');
    expect(ride.readings[0]?.secondsFromStart).toBe(-1);
  });
});
