// Rides saved before shapes existed get one, once, when Velora starts.
import { checkFile } from './file-reasons.ts';
import { readRide } from './read-fit-file.ts';
import { rideShape } from './ride-shape.ts';
import type { RecordedReading, RideShape } from './ride.ts';

export interface ShapelessRide {
  id: number;
  distanceKm: number;
  originalFile: string;
}

export type SavedElevation = Pick<RecordedReading, 'secondsFromStart' | 'altitudeM'>;

/** What making the missing shapes needs from storage. */
export interface ShapelessRides {
  ridesWithoutShape(): ShapelessRide[];
  /** The kept original file; rejects when it is missing or cannot be read. */
  originalOf(ride: ShapelessRide): Promise<Buffer>;
  savedElevation(rideId: number): SavedElevation[];
  saveShape(rideId: number, shape: RideShape | null): void;
}

export type Warn = (error: unknown, message: string) => void;

export async function makeMissingShapes(rides: ShapelessRides, warn: Warn): Promise<void> {
  for (const ride of rides.ridesWithoutShape()) {
    rides.saveShape(ride.id, await shapeFor(rides, ride, warn));
  }
}

/** From the original, as a new import would make it. */
async function shapeFor(
  rides: ShapelessRides,
  ride: ShapelessRide,
  warn: Warn,
): Promise<RideShape | null> {
  try {
    const original = await rides.originalOf(ride);
    // A file cut short since its import must not give a shape of half a ride.
    checkFile(ride.originalFile, original);
    return (await readRide(original)).shape;
  } catch (error) {
    warn(
      error,
      `The original ${ride.originalFile} could not be read. ` +
        'The shape of that ride is made from its saved readings, with any pauses left in.',
    );
    return shapeFromSaved(rides.savedElevation(ride.id), ride.distanceKm);
  }
}

/** Neither distance nor pauses are saved, so the readings are spread over time. */
function shapeFromSaved(saved: SavedElevation[], distanceKm: number): RideShape | null {
  const readings = saved.map((reading) => ({ ...reading, distanceKm: null }));
  return rideShape({ readings, pauses: [] }, distanceKm);
}
