import { describe, expect, it } from 'vitest';

import { shownOneDecimal, shownWhole } from '../src/logic/shown-values.ts';

describe('a value with one decimal, as shown (distance, speed)', () => {
  it.each([
    [22.45, 22.5],
    // Computers store these a little below the half.
    [1.005 * 100, 100.5],
    [40.05, 40.1],
    [24.95, 25],
    [0.05, 0.1],
  ])('rounds the exact half %s up to %s', (saved, shown) => {
    expect(shownOneDecimal(saved)).toBe(shown);
  });

  it.each([
    [22.449999, 22.4],
    [22.450001, 22.5],
    [25.4, 25.4],
    [0, 0],
  ])('rounds %s to the nearest, %s', (saved, shown) => {
    expect(shownOneDecimal(saved)).toBe(shown);
  });
});

describe('a whole value, as shown (riding time, heart rate, cadence, climbing)', () => {
  it.each([
    [3191.5, 3192],
    [144.5, 145],
    [80.5, 81],
    [0.5, 1],
    // A sum of fractions that should be exactly a half.
    [(0.1 + 0.2) * 5, 2],
  ])('rounds the exact half %s up to %s', (saved, shown) => {
    expect(shownWhole(saved)).toBe(shown);
  });

  it.each([
    [144.4999, 144],
    [109.6, 110],
    [0, 0],
  ])('rounds %s to the nearest, %s', (saved, shown) => {
    expect(shownWhole(saved)).toBe(shown);
  });
});
