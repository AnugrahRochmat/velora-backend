import { Type } from 'typebox';

import type { RideTotals } from '../logic/ride-list.ts';
import { errorAnswer } from './schema-parts.ts';

const notRecordedAsNull = <T extends Type.TSchema>(schema: T, description: string) =>
  Type.Union([schema, Type.Null()], { description: `${description} null: not recorded.` });

const shapePoint = Type.Object(
  {
    distanceShare: Type.Number({
      description: 'How far along the ride, from 0 to 1. Three decimals.',
    }),
    aboveLowestM: Type.Number({ description: 'Height above the lowest point. One decimal.' }),
  },
  { additionalProperties: false },
);

const shape = Type.Object(
  {
    reliefM: Type.Number({ description: 'Highest minus lowest point. One decimal.' }),
    points: Type.Array(shapePoint, {
      description: 'In order along the ride, from share 0 to share 1.',
      minItems: 2,
    }),
  },
  { additionalProperties: false },
);

export const rideSchema = Type.Object(
  {
    id: Type.Integer({ description: 'Identifies the ride, for its page address.' }),
    startedAt: Type.String({ format: 'date-time' }),
    distanceKm: Type.Number({ description: 'One decimal.' }),
    ridingSeconds: Type.Integer({ description: 'Without paused stops.' }),
    averageSpeedKmh: notRecordedAsNull(Type.Number(), 'One decimal.'),
    averageHeartRateBpm: notRecordedAsNull(Type.Integer(), 'Average.'),
    averageCadenceRpm: notRecordedAsNull(Type.Integer(), 'Average.'),
    climbingM: notRecordedAsNull(Type.Integer(), 'Total ascent.'),
    shape: Type.Union([shape, Type.Null()], {
      description: 'Elevation along the distance. null: the ride has no elevation readings.',
    }),
  },
  { $id: 'Ride', additionalProperties: false },
);

export const listRidesSchema = {
  operationId: 'listRides',
  summary: 'Every saved ride, newest first',
  description: 'Numbers are as shown, halves rounded up.',
  response: {
    200: Type.Object(
      { rides: Type.Array(Type.Unsafe<RideTotals>({ $ref: 'Ride#' })) },
      { description: 'The rides; an empty list when there are none.', additionalProperties: false },
    ),
    500: errorAnswer('Something went wrong in Velora.'),
  },
};
