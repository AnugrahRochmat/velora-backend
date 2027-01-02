import { describe, expect, it } from 'vitest';

import { readRide } from '../src/logic/read-fit-file.ts';
import { makeFitFile } from './fit-files.ts';

describe('the shape of an imported ride', () => {
  it('places elevation by the distance in the file', async () => {
    const file = makeFitFile({
      readings: [
        { at: 0, distanceKm: 0, altitudeM: 100 },
        { at: 10, distanceKm: 3, altitudeM: 110 },
        { at: 100, distanceKm: 4, altitudeM: 100 },
      ],
      totals: { distanceKm: 4 },
    });

    const { shape } = await readRide(file);

    expect(shape).toStrictEqual({
      reliefM: 10,
      points: [
        { distanceShare: 0, aboveLowestM: 0 },
        { distanceShare: 0.75, aboveLowestM: 10 },
        { distanceShare: 1, aboveLowestM: 0 },
      ],
    });
  });

  it('leaves out a lone wrong reading, and keeps the saved readings and climbing', async () => {
    const file = makeFitFile({
      readings: [
        { at: 0, distanceKm: 0, altitudeM: 100 },
        { at: 1, distanceKm: 1, altitudeM: 600 },
        { at: 2, distanceKm: 2, altitudeM: 104 },
      ],
    });

    const ride = await readRide(file);

    expect(ride.shape?.reliefM).toBe(4);
    expect(ride.readings.map((reading) => reading.altitudeM)).toStrictEqual([100, 600, 104]);
    expect(ride.climbingM).toBe(500);
  });
});
