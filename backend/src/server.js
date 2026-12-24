import http from 'node:http';
import { createDatabase } from './db.js';
import { createApp } from './app.js';
import { RealtimeHub } from './realtime.js';
import { releaseExpiredReservations } from './ticketEngine.js';

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';
const db = createDatabase();
const realtime = new RealtimeHub();
const app = createApp(db, realtime);

const server = http.createServer(app);
realtime.attachWebSocketServer(server);

// Sweep expired unpaid reservations every 60 seconds and notify live subscribers
const expiryTimer = setInterval(() => {
  try {
    const sweep = releaseExpiredReservations(db);
    for (const snap of sweep.updatedSnapshots) {
      realtime.broadcastCounter(snap);
    }
  } catch {
    // keep sweeper resilient
  }
}, 60_000);
if (expiryTimer.unref) expiryTimer.unref();

function shutdown() {
  clearInterval(expiryTimer);
  realtime.close();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  console.log(`LUCKORA backend running on http://${HOST}:${PORT}`);
  console.log(`SSE stream: http://${HOST}:${PORT}/api/stream/counter`);
  console.log(`WebSocket:  ws://${HOST}:${PORT}/ws`);
});
