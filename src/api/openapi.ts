import type { RideStore } from '../logic/import-session.ts';
import { buildServer } from './server.ts';

// Describing the contract never reaches a ride.
const NO_RIDES: RideStore = {
  countRides: () => 0,
  hasRideStartingAt: () => false,
  saveRide: () => undefined,
};

/** The API contract, as the running server describes it. */
export async function createOpenApiDocument(): Promise<unknown> {
  // The frontend files are not part of the contract, so no folder is needed.
  const server = await buildServer({
    frontendDir: import.meta.dirname,
    logger: false,
    port: 80,
    rideStore: NO_RIDES,
  });
  await server.ready();
  const document: unknown = JSON.parse(JSON.stringify(server.swagger()));
  await server.close();
  return document;
}
