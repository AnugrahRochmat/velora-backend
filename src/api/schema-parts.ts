// What the descriptions of several routes are built from.
import { Type } from 'typebox';

export const orNull = <T extends Type.TSchema>(schema: T) => Type.Union([schema, Type.Null()]);

export const closed = <T extends Type.TProperties>(properties: T) =>
  Type.Object(properties, { additionalProperties: false });

export const errorSchema = Type.Object(
  { message: Type.String() },
  { $id: 'Error', additionalProperties: false },
);

export const errorAnswer = (description: string) =>
  Type.Unsafe<{ message: string }>({ $ref: 'Error#', description });
