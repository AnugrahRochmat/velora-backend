import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';

import { rideList, type ListedRides } from '../logic/ride-list.ts';
import { listRidesSchema } from './ride-schemas.ts';

export const rideRoutes: FastifyPluginCallbackTypebox<{ rides: ListedRides }> = (
  server,
  { rides },
  registered,
) => {
  server.get('/api/rides', { schema: listRidesSchema }, (_request, reply) => {
    void reply.send({ rides: rideList(rides) });
  });
  registered();
};
