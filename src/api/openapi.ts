import { ABANDONED_IMPORT_MS } from '../config.ts';
import type { RideStore } from '../logic/import-session.ts';
import type { ResultStore } from '../logic/latest-import.ts';
import type { ListedRides } from '../logic/ride-list.ts';
import { buildServer } from './server.ts';

// Describing the contract never reaches a ride.
const NO_RIDES: RideStore & ListedRides = {
  ridesNewestFirst: () => [],
  countRides: () => 0,
  hasRideStartingAt: () => false,
  saveRide: () => undefined,
};
const NO_RESULTS: ResultStore = {
  savedResult: () => undefined,
  saveResult: () => undefined,
  deleteResult: () => undefined,
};

/** The API contract, as the running server describes it. */
export async function createOpenApiDocument(): Promise<unknown> {
  // The frontend files are not part of the contract, so no folder is needed.
  const server = await buildServer({
    frontendDir: import.meta.dirname,
    logger: false,
    port: 80,
    rideStore: NO_RIDES,
    resultStore: NO_RESULTS,
    abandonAfterMs: ABANDONED_IMPORT_MS,
  });
  await server.ready();
  const document: unknown = JSON.parse(JSON.stringify(server.swagger()));
  await server.close();
  return document;
}
