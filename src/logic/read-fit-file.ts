// The only place that knows the names fit-file-parser uses.
import FitParser from 'fit-file-parser';

import { FileNotImported, isRideSport } from './file-reasons.ts';
import { rideFromRecording } from './ride-from-fit.ts';
import type { Pause, RecordedReading, Recording, Ride } from './ride.ts';

type FitData = Awaited<ReturnType<FitParser['parseAsync']>>;
type FitSession = NonNullable<FitData['sessions']>[number];
type FitRecord = NonNullable<FitData['records']>[number];
type FitEvent = NonNullable<FitData['events']>[number];

const METRES_PER_KM = 1000;

/**
 * The ride in a .fit file. Throws FileNotImported when it holds none, and any other
 * error when it cannot be read.
 */
export async function readRide(file: Buffer): Promise<Ride> {
  // force: false checks the file's checksum, so a damaged file is not taken.
  const parser = new FitParser({ force: false, lengthUnit: 'm', speedUnit: 'km/h' });
  // The parser rejects with a plain string for some damage.
  const data = await parser.parseAsync(new Uint8Array(file).buffer).catch((reason: unknown) => {
    throw reason instanceof Error ? reason : new Error(String(reason));
  });
  return rideFromRecording(toRecording(data));
}

function toRecording(data: FitData): Recording {
  const { records = [], events = [] } = data;
  const session = rideSession(data);
  const startedAt = startOf(session, records);
  const secondsFromStart = secondsSince(startedAt);
  const readings = records.map((record) => toReading(record, secondsFromStart(record.timestamp)));
  const end = readings.at(-1)?.secondsFromStart ?? 0;
  return {
    startedAt,
    totals: session ? toTotals(session) : {},
    readings,
    pauses: toPauses(events, secondsFromStart, end),
  };
}

/**
 * The session that gives the totals: the first cycling one, else the first of a ride.
 * Refuses another kind of file and another sport, before anything else is asked.
 */
function rideSession({ file_ids: ids = [], sessions = [] }: FitData): FitSession | undefined {
  checkIsActivity(ids[0]?.['type']);
  const isRide = (each: FitSession) => isRideSport(each.sport, each.sub_sport);
  const session = sessions.find((each) => each.sport === 'cycling') ?? sessions.find(isRide);
  if (!session && sessions.length > 0) {
    throw new FileNotImported('not_a_ride');
  }
  return session;
}

/** A route or a settings file has no recorded activity. */
function checkIsActivity(fileType: unknown): void {
  if (fileType !== undefined && fileType !== 'activity') {
    throw new FileNotImported('no_ride');
  }
}

function startOf(session: FitSession | undefined, records: FitRecord[]): Date {
  const startedAt = toDate(session?.start_time) ?? toDate(records[0]?.timestamp);
  if (!startedAt) {
    throw new FileNotImported('no_ride', 'The file has no ride in it.');
  }
  return startedAt;
}

/** A moment the file does not give counts as the start. */
function secondsSince(start: Date): (time: unknown) => number {
  return (time) => ((toDate(time) ?? start).getTime() - start.getTime()) / 1000;
}

function toDate(value: unknown): Date | undefined {
  const date = value instanceof Date ? value : new Date(typeof value === 'string' ? value : NaN);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function toTotals(session: FitSession): Recording['totals'] {
  return {
    distanceKm: toKm(session.total_distance),
    ridingSeconds: session.total_timer_time,
    totalSeconds: session.total_elapsed_time,
    speedKmh: session.enhanced_avg_speed ?? session.avg_speed,
    heartRateBpm: session.avg_heart_rate,
    climbingM: session.total_ascent,
  };
}

function toKm(metres: number | undefined): number | undefined {
  return metres === undefined ? undefined : metres / METRES_PER_KM;
}

function toReading(record: FitRecord, secondsFromStart: number): RecordedReading {
  return { secondsFromStart, ...toPlace(record), ...toSensors(record) };
}

function toPlace(record: FitRecord) {
  return {
    latitude: record.position_lat ?? null,
    longitude: record.position_long ?? null,
    altitudeM: record.enhanced_altitude ?? record.altitude ?? null,
    distanceKm: toKm(record.distance) ?? null,
  };
}

function toSensors(record: FitRecord) {
  return {
    speedKmh: record.enhanced_speed ?? record.speed ?? null,
    heartRateBpm: record.heart_rate ?? null,
    cadenceRpm: record.cadence ?? null,
  };
}

/** A pause runs from a timer stop to the next start, or to the end of the recording. */
function toPauses(
  events: FitEvent[],
  secondsFromStart: (time: unknown) => number,
  end: number,
): Pause[] {
  const pauses: Pause[] = [];
  let stoppedAt: number | undefined;
  for (const event of events.filter((each) => each.event === 'timer')) {
    if (event.event_type !== 'start') {
      stoppedAt ??= secondsFromStart(event.timestamp);
    } else if (stoppedAt !== undefined) {
      pauses.push({ from: stoppedAt, to: secondsFromStart(event.timestamp) });
      stoppedAt = undefined;
    }
  }
  if (stoppedAt !== undefined && stoppedAt < end) {
    pauses.push({ from: stoppedAt, to: end });
  }
  return pauses;
}
