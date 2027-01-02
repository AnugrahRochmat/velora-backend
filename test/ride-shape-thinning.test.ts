import { describe, expect, it } from 'vitest';

import { rideShape } from '../src/logic/ride-shape.ts';

describe('the shape of a long ride', () => {
  const heightAt = (second: number) => (second === 3333 ? 1 : second === 7777 ? 99 : 50);
  const readings = Array.from({ length: 10_001 }, (_, at) => ({
    secondsFromStart: at,
    // Both kept as real: each is reached in two steps of 20 m or less.
    altitudeM: at === 7776 || at === 7778 ? 80 : at === 3332 || at === 3334 ? 20 : heightAt(at),
    distanceKm: at / 1000,
  }));
  const longShape = () => rideShape({ readings, pauses: [] }, 10);

  it('is thinned to at most 126 points, from share 0 to share 1, in order', () => {
    const shares = longShape()?.points.map((point) => point.distanceShare) ?? [];

    expect(shares.length).toBeGreaterThan(60);
    expect(shares.length).toBeLessThanOrEqual(126);
    expect([shares[0], shares.at(-1)]).toStrictEqual([0, 1]);
    expect(shares).toStrictEqual([...shares].sort((first, second) => first - second));
  });

  it('keeps its highest and lowest points', () => {
    const shape = longShape();

    expect(shape?.reliefM).toBe(98);
    expect(shape?.points.map((point) => point.aboveLowestM)).toContain(98);
    expect(shape?.points.map((point) => point.aboveLowestM)).toContain(0);
  });
});
