// Invented ride files, generated while the tests run. No .fit file is committed.
import { FitBaseType, FitEncoder, type FitEncoderField } from 'fit-file-parser/encoder';

/** An invented start, seconds are counted from here. */
export const START = new Date('2020-01-01T06:00:00Z');

export interface InventedReading {
  at: number;
  heartRate?: number;
  cadence?: number;
  altitudeM?: number;
  distanceKm?: number;
  speedKmh?: number;
  latitude?: number;
  longitude?: number;
}

export interface InventedTotals {
  distanceKm?: number;
  ridingSeconds?: number;
  totalSeconds?: number;
  speedKmh?: number;
  heartRate?: number;
  cadence?: number;
  climbingM?: number;
}

export interface InventedRide {
  start?: Date;
  readings?: InventedReading[];
  /** Stops the bike computer paused, as [from, to] in seconds from the start. */
  pauses?: [number, number][];
  /** Leave out for the totals of an empty session; null for a file without one. */
  totals?: InventedTotals | null;
  /** The FIT numbers of sport and sub sport; null for a session without a sport. */
  sport?: number | null;
  subSport?: number;
  /** The FIT number of the kind of file: 4 is an activity. */
  fileType?: number;
}

const DEGREES_TO_SEMICIRCLES = 2 ** 31 / 180;
const CYCLING = 2;
const ACTIVITY = 4;
const TIMER_START = 0;
const TIMER_STOP = 1;

type FieldSpec = [number: number, size: number, baseType: number, value: number | undefined];

function write(encoder: FitEncoder, message: number, local: number, specs: FieldSpec[]): void {
  const fields: FitEncoderField[] = specs.flatMap(([number, size, baseType, value]) =>
    value === undefined ? [] : [{ number, size, baseType, value: Math.round(value) }],
  );
  encoder.writeMessage(message, fields, local);
}

const scaled = (value: number | undefined, scale: number, offset = 0) =>
  value === undefined ? undefined : (value + offset) * scale;

const timeField = (start: Date, at: number): FieldSpec => [
  253,
  4,
  FitBaseType.Uint32,
  FitEncoder.toFitTimestamp(new Date(start.getTime() + at * 1000)),
];

function writeReading(encoder: FitEncoder, start: Date, reading: InventedReading): void {
  write(encoder, 20, 1, [
    timeField(start, reading.at),
    [0, 4, FitBaseType.Sint32, scaled(reading.latitude, DEGREES_TO_SEMICIRCLES)],
    [1, 4, FitBaseType.Sint32, scaled(reading.longitude, DEGREES_TO_SEMICIRCLES)],
    [2, 2, FitBaseType.Uint16, scaled(reading.altitudeM, 5, 500)],
    [3, 1, FitBaseType.Uint8, reading.heartRate],
    [4, 1, FitBaseType.Uint8, reading.cadence],
    [5, 4, FitBaseType.Uint32, scaled(reading.distanceKm, 100_000)],
    [6, 2, FitBaseType.Uint16, scaled(reading.speedKmh, 1000 / 3.6)],
  ]);
}

function writeTimer(encoder: FitEncoder, start: Date, at: number, type: number): void {
  write(encoder, 21, 2, [
    timeField(start, at),
    [0, 1, FitBaseType.Enum, 0],
    [1, 1, FitBaseType.Enum, type],
  ]);
}

interface InventedSession {
  sport: number | null;
  subSport?: number | undefined;
  totals: InventedTotals;
}

function writeSession(encoder: FitEncoder, start: Date, session: InventedSession): void {
  const { totals, sport, subSport } = session;
  write(encoder, 18, 3, [
    timeField(start, totals.totalSeconds ?? 0),
    [2, 4, FitBaseType.Uint32, FitEncoder.toFitTimestamp(start)],
    [5, 1, FitBaseType.Enum, sport ?? undefined],
    [6, 1, FitBaseType.Enum, subSport],
    [7, 4, FitBaseType.Uint32, scaled(totals.totalSeconds, 1000)],
    [8, 4, FitBaseType.Uint32, scaled(totals.ridingSeconds, 1000)],
    [9, 4, FitBaseType.Uint32, scaled(totals.distanceKm, 100_000)],
    [14, 2, FitBaseType.Uint16, scaled(totals.speedKmh, 1000 / 3.6)],
    [16, 1, FitBaseType.Uint8, totals.heartRate],
    [18, 1, FitBaseType.Uint8, totals.cadence],
    [22, 2, FitBaseType.Uint16, totals.climbingM],
  ]);
}

/** The bytes of an invented activity file. */
export function makeFitFile(ride: InventedRide = {}): Buffer {
  const { start = START, readings = [], pauses = [], fileType = ACTIVITY } = ride;
  const encoder = new FitEncoder();
  write(encoder, 0, 0, [[0, 1, FitBaseType.Enum, fileType]]);
  writeTimer(encoder, start, 0, TIMER_START);
  for (const [from, to] of pauses) {
    writeTimer(encoder, start, from, TIMER_STOP);
    writeTimer(encoder, start, to, TIMER_START);
  }
  for (const reading of readings) {
    writeReading(encoder, start, reading);
  }
  writeSessionOf(encoder, start, ride);
  return Buffer.from(encoder.close());
}

function writeSessionOf(encoder: FitEncoder, start: Date, ride: InventedRide): void {
  const { totals = {}, sport = CYCLING, subSport } = ride;
  if (totals !== null) {
    writeSession(encoder, start, { sport, subSport, totals });
  }
}

/** One reading a second, all alike. */
export function everySecond(
  seconds: number,
  values: Omit<InventedReading, 'at'> = {},
): InventedReading[] {
  return Array.from({ length: seconds }, (_, at) => ({ at, ...values }));
}
