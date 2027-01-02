import type { RideStore } from '../logic/import-session.ts';
import type { ListedRides, RideTotals } from '../logic/ride-list.ts';
import type { SavedElevation, ShapelessRide, ShapelessRides } from '../logic/missing-shapes.ts';
import type { Ride, RideShape } from '../logic/ride.ts';
import type { VeloraDatabase } from './database.ts';
import { cleanUpAfter, readOriginal, removeOriginal, saveOriginal } from './original-files.ts';

const INSERT_RIDE = `INSERT INTO rides (
  started_at, distance_km, riding_seconds, total_seconds, avg_speed_kmh,
  avg_heart_rate_bpm, avg_cadence_rpm, climbing_m, shape, source_file_name, original_file,
  imported_at
) VALUES (
  @startedAt, @distanceKm, @ridingSeconds, @totalSeconds, @averageSpeedKmh,
  @averageHeartRateBpm, @averageCadenceRpm, @climbingM, @shape, @sourceFileName, @originalFile,
  @importedAt
)`;

const INSERT_READING = `INSERT INTO readings (
  ride_id, seconds_from_start, latitude, longitude, altitude_m,
  speed_kmh, heart_rate_bpm, cadence_rpm
) VALUES (
  @rideId, @secondsFromStart, @latitude, @longitude, @altitudeM,
  @speedKmh, @heartRateBpm, @cadenceRpm
)`;

// Starts are UTC texts of one shape, so their text order is their time order.
const SELECT_RIDES_NEWEST_FIRST = `SELECT
  id, started_at AS startedAt, distance_km AS distanceKm, riding_seconds AS ridingSeconds,
  avg_speed_kmh AS averageSpeedKmh, avg_heart_rate_bpm AS averageHeartRateBpm,
  avg_cadence_rpm AS averageCadenceRpm, climbing_m AS climbingM, shape
FROM rides ORDER BY started_at DESC`;

const SELECT_RIDES_WITHOUT_SHAPE = `SELECT
  id, distance_km AS distanceKm, original_file AS originalFile
FROM rides WHERE shape IS NULL`;

const SELECT_SAVED_ELEVATION = `SELECT
  seconds_from_start AS secondsFromStart, altitude_m AS altitudeM
FROM readings WHERE ride_id = ? ORDER BY rowid`;

type ListedRow = Omit<RideTotals, 'shape'> & { shape: string | null };

function withShape({ shape, ...totals }: ListedRow): RideTotals {
  return { ...totals, shape: shape === null ? null : (JSON.parse(shape) as RideShape | null) };
}

/** The ride and its readings, all or nothing. */
function rideInsert(database: VeloraDatabase) {
  const insertRide = database.prepare(INSERT_RIDE);
  const insertReading = database.prepare(INSERT_READING);
  return database.transaction((ride: Ride, sourceFileName: string, originalFile: string) => {
    const { readings, shape, ...totals } = ride;
    const added = insertRide.run({
      ...totals,
      shape: JSON.stringify(shape),
      sourceFileName,
      originalFile,
      importedAt: new Date().toISOString(),
    });
    for (const reading of readings) {
      insertReading.run({ rideId: added.lastInsertRowid, ...reading });
    }
  });
}

function shapelessRides(database: VeloraDatabase, dataDir: string): ShapelessRides {
  const withoutShape = database.prepare<[], ShapelessRide>(SELECT_RIDES_WITHOUT_SHAPE);
  const elevation = database.prepare<[number], SavedElevation>(SELECT_SAVED_ELEVATION);
  const setShape = database.prepare('UPDATE rides SET shape = ? WHERE id = ?');
  return {
    ridesWithoutShape: () => withoutShape.all(),
    originalOf: (ride) => readOriginal(dataDir, ride.originalFile),
    savedElevation: (rideId) => elevation.all(rideId),
    saveShape(rideId, shape) {
      setShape.run(JSON.stringify(shape), rideId);
    },
  };
}

export function createRideStore(
  database: VeloraDatabase,
  dataDir: string,
): RideStore & ListedRides & ShapelessRides {
  const count = database.prepare('SELECT COUNT(*) FROM rides').pluck();
  const findByStart = database.prepare('SELECT 1 FROM rides WHERE started_at = ?');
  const newestFirst = database.prepare<[], ListedRow>(SELECT_RIDES_NEWEST_FIRST);
  const insert = rideInsert(database);
  return {
    ...shapelessRides(database, dataDir),
    countRides: () => Number(count.get()),
    ridesNewestFirst: () => newestFirst.all().map(withShape),
    hasRideStartingAt: (startedAt) => findByStart.get(startedAt) !== undefined,
    saveRide(ride, original, sourceFileName) {
      // The file first: a saved ride always has its original.
      const originalFile = saveOriginal(dataDir, ride.startedAt, original);
      try {
        insert(ride, sourceFileName, originalFile);
      } catch (error) {
        cleanUpAfter(error, () => {
          // The name comes from the start: a saved ride with it uses this file.
          if (findByStart.get(ride.startedAt) === undefined) {
            removeOriginal(dataDir, originalFile);
          }
        });
        throw error;
      }
    },
  };
}
