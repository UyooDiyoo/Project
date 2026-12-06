import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { PORT } from './config.js';
import { runMaintenance } from './jobs/maintenance.js';

export function startServer(port = PORT) {
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port} - status: ok`);
  });
  server.maintenanceInterval = setInterval(() => {
    runMaintenance(server.maintenanceRepository, {
      clock: server.maintenanceClock,
      holdTimeMs: server.maintenanceHoldTimeMs,
      seatService: server.maintenanceSeatService,
    }).catch((error) => console.error(error));
  }, 30 * 1000);
  server.maintenanceInterval.unref?.();
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
