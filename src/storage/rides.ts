import type { RideStore } from '../logic/import-session.ts';
import type { ListedRides, RideTotals } from '../logic/ride-list.ts';
import type { Ride } from '../logic/ride.ts';
import type { VeloraDatabase } from './database.ts';
import { cleanUpAfter, removeOriginal, saveOriginal } from './original-files.ts';

const INSERT_RIDE = `INSERT INTO rides (
  started_at, distance_km, riding_seconds, total_seconds, avg_speed_kmh,
  avg_heart_rate_bpm, avg_cadence_rpm, climbing_m, source_file_name, original_file, imported_at
) VALUES (
  @startedAt, @distanceKm, @ridingSeconds, @totalSeconds, @averageSpeedKmh,
  @averageHeartRateBpm, @averageCadenceRpm, @climbingM, @sourceFileName, @originalFile, @importedAt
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
  avg_cadence_rpm AS averageCadenceRpm, climbing_m AS climbingM
FROM rides ORDER BY started_at DESC`;

export function createRideStore(
  database: VeloraDatabase,
  dataDir: string,
): RideStore & ListedRides {
  const count = database.prepare('SELECT COUNT(*) FROM rides').pluck();
  const findByStart = database.prepare('SELECT 1 FROM rides WHERE started_at = ?');
  const newestFirst = database.prepare<[], RideTotals>(SELECT_RIDES_NEWEST_FIRST);
  const insertRide = database.prepare(INSERT_RIDE);
  const insertReading = database.prepare(INSERT_READING);
  const insert = database.transaction(
    (ride: Ride, sourceFileName: string, originalFile: string) => {
      const { readings, ...totals } = ride;
      const importedAt = new Date().toISOString();
      const added = insertRide.run({ ...totals, sourceFileName, originalFile, importedAt });
      for (const reading of readings) {
        insertReading.run({ rideId: added.lastInsertRowid, ...reading });
      }
    },
  );
  return {
    countRides: () => Number(count.get()),
    ridesNewestFirst: () => newestFirst.all(),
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
