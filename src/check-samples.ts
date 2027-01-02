// A local check, never run on GitHub: imports the sample rides into a temporary
// folder and compares what was saved with what each file says (AC-9 to AC-11, and
// the single file of AC-14). It prints no values and no file names: rides are private.
import FitParser from 'fit-file-parser';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { ABANDONED_IMPORT_MS, BACKEND_DIR } from './config.ts';
import { createImportSession } from './logic/import-session.ts';
import { withoutLoneWrongReadings } from './logic/ride-shape.ts';
import type { RideShape } from './logic/ride.ts';
import { openDatabase, type VeloraDatabase } from './storage/database.ts';
import { createResultStore } from './storage/import-result.ts';
import { createRideStore } from './storage/rides.ts';

const SAMPLES_DIR = path.resolve(BACKEND_DIR, process.env['SAMPLES_DIR'] || '../../samples');
const ONE_FILE_LIMIT_MS = 10_000;

type Row = Record<string, number | string | null>;

interface Expected {
  value: number | null | undefined;
  tolerance: number;
}

const isNumber = (value: unknown): value is number => typeof value === 'number';

function mean(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, each) => sum + each, 0) / values.length;
}

/** What the file itself says, read without any of Velora's ride rules. */
async function readFileTotals(bytes: Buffer) {
  const parser = new FitParser({ force: false, lengthUnit: 'm', speedUnit: 'km/h' });
  const data = await parser.parseAsync(new Uint8Array(bytes).buffer);
  const session = data.sessions?.[0];
  if (!session) {
    throw new Error('A sample file has no session.');
  }
  return { session, records: data.records ?? [] };
}

type FileTotals = Awaited<ReturnType<typeof readFileTotals>>;

function expectedTotals({ session, records }: FileTotals): Record<string, Expected> {
  const heartRates = records.map((record) => record.heart_rate);
  const beating = heartRates.filter(isNumber).filter((value) => value > 0);
  const cadences = records.map((record) => record.cadence).filter(isNumber);
  const hasGap = beating.length < records.length;
  return {
    distance_km: { value: (session.total_distance ?? NaN) / 1000, tolerance: 0.1 },
    riding_seconds: { value: session.total_timer_time, tolerance: 1 },
    avg_speed_kmh: { value: session.enhanced_avg_speed ?? session.avg_speed, tolerance: 0.1 },
    avg_heart_rate_bpm: { value: hasGap ? mean(beating) : session.avg_heart_rate, tolerance: 1 },
    avg_cadence_rpm: { value: mean(cadences.filter((value) => value > 0)), tolerance: 1 },
    climbing_m: { value: session.total_ascent, tolerance: 1 },
  };
}

function isClose(saved: Row[string] | undefined, { value, tolerance }: Expected): boolean {
  if (value === null || value === undefined) {
    return saved === null;
  }
  return isNumber(saved) && Math.abs(saved - value) <= tolerance;
}

/** AC-10, AC-11: each reading the file has is saved, and nothing else. */
function wrongReadings({ records }: FileTotals, saved: Row): string[] {
  const hasCadence = records.some((record) => (record.cadence ?? 0) > 0);
  const counts: Record<string, number> = {
    readings: records.length,
    positions: records.filter((record) => isNumber(record.position_lat)).length,
    heights: records.filter((record) => isNumber(record.altitude)).length,
    heart_rates: records.filter((record) => (record.heart_rate ?? 0) > 0).length,
    cadences: hasCadence ? records.filter((record) => isNumber(record.cadence)).length : 0,
  };
  return Object.keys(counts).filter((name) => counts[name] !== saved[name]);
}

/** AC-4: a file with elevation has a shape of its whole height, with nothing left out. */
function wrongShape({ records }: FileTotals, saved: Row[string] | undefined): string[] {
  const heights = records
    .map((record) => record.enhanced_altitude ?? record.altitude)
    .filter(isNumber)
    .map((altitudeM) => ({ altitudeM }));
  const shape = JSON.parse(String(saved)) as RideShape | null;
  if (heights.length === 0 || !shape) {
    return heights.length === 0 && shape === null ? [] : ['shape'];
  }
  const values = heights.map((height) => height.altitudeM);
  const relief = Math.max(...values) - Math.min(...values);
  return [
    ...(withoutLoneWrongReadings(heights).length < heights.length ? ['reading left out'] : []),
    ...(isClose(shape.reliefM, { value: relief, tolerance: 0.1 }) ? [] : ['shape height']),
  ];
}

const COUNT_SAVED = `SELECT COUNT(*) AS readings, COUNT(latitude) AS positions,
  COUNT(altitude_m) AS heights, COUNT(heart_rate_bpm) AS heart_rates,
  COUNT(cadence_rpm) AS cadences FROM readings WHERE ride_id = ?`;

/** The names of what does not match; empty when the file passes. */
async function compare(database: VeloraDatabase, fileName: string, bytes: Buffer) {
  const file = await readFileTotals(bytes);
  const ride = database
    .prepare<[string], Row>('SELECT * FROM rides WHERE source_file_name = ?')
    .get(fileName);
  if (!ride) {
    return ['not saved'];
  }
  const start = new Date(String(ride['started_at'])).getTime();
  const wrong = Object.entries(expectedTotals(file))
    .filter(([column, expected]) => !isClose(ride[column], expected))
    .map(([column]) => column);
  if (Math.abs(start - new Date(file.session.start_time ?? 0).getTime()) >= 1000) {
    wrong.push('started_at');
  }
  const counted = database.prepare<[number], Row>(COUNT_SAVED).get(Number(ride['id']));
  return [...wrong, ...wrongReadings(file, counted ?? {}), ...wrongShape(file, ride['shape'])];
}

async function checkSamples(dataDir: string): Promise<boolean> {
  const names = readdirSync(SAMPLES_DIR).filter((name) => name.toLowerCase().endsWith('.fit'));
  if (names.length === 0) {
    console.log(`No sample files in ${SAMPLES_DIR}.`);
    return false;
  }
  const database = openDatabase(dataDir);
  const session = createImportSession({
    rides: createRideStore(database, dataDir),
    results: createResultStore(database),
    abandonAfterMs: ABANDONED_IMPORT_MS,
    onProblem: (error) => {
      console.log(error instanceof Error ? error.name : 'The result could not be saved.');
    },
  });
  const { id } = session.start();
  // This check stands in for the tab, so that the import is not taken for abandoned.
  session.connect(id, () => undefined);
  session.found(id, { totalFiles: names.length, folderCount: 0 });
  let failures = 0;
  for (const [index, name] of names.entries()) {
    const bytes = readFileSync(path.join(SAMPLES_DIR, name));
    const startedAt = performance.now();
    const nextName = names[index + 1];
    await session.importFile(id, { name, nextName, bytes }, () => undefined);
    const isSlow = performance.now() - startedAt > ONE_FILE_LIMIT_MS;
    const wrong = [...(await compare(database, name, bytes)), ...(isSlow ? ['too slow'] : [])];
    failures += wrong.length > 0 ? 1 : 0;
    const verdict = wrong.length > 0 ? `FAIL (${wrong.join(', ')})` : 'pass';
    console.log(`File ${String(index + 1)} of ${String(names.length)}: ${verdict}`);
  }
  database.close();
  return failures === 0;
}

const dataDir = mkdtempSync(path.join(tmpdir(), 'velora-samples-'));
try {
  process.exitCode = (await checkSamples(dataDir)) ? 0 : 1;
} finally {
  rmSync(dataDir, { recursive: true, force: true });
}
