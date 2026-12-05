import http from 'node:http';
import { createDatabase } from './db.js';
import { createApp } from './app.js';
import { RealtimeHub } from './realtime.js';

const PORT = Number(process.env.PORT || 4000);
const db = createDatabase();
const realtime = new RealtimeHub();
const app = createApp(db, realtime);

const server = http.createServer(app);
realtime.attachWebSocketServer(server);

const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`LUCKORA backend running on http://${HOST}:${PORT}`);
  console.log(`SSE stream: http://${HOST}:${PORT}/api/stream/counter`);
  console.log(`WebSocket:  ws://${HOST}:${PORT}/ws`);
});
