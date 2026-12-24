import { WebSocketServer } from 'ws';

export class RealtimeHub {
  constructor() {
    this.sseClients = new Set();
    this.wss = null;
    this.wsHeartbeatTimer = null;
  }

  attachWebSocketServer(httpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 1024 * 16 });
    this.wss.on('connection', (ws) => {
      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });
      ws.on('error', () => {
        // Prevent unhandled error crashes from mobile client disconnects
      });
      ws.send(JSON.stringify({ type: 'CONNECTED', mode: 'DEMO_PROTOTYPE', timestamp: new Date().toISOString() }));
    });

    this.wsHeartbeatTimer = setInterval(() => {
      if (!this.wss) return;
      for (const ws of this.wss.clients) {
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        try {
          ws.ping();
        } catch {
          ws.terminate();
        }
      }
    }, 30000);
    if (this.wsHeartbeatTimer.unref) this.wsHeartbeatTimer.unref();
  }

  addSseClient(res, initialPayload) {
    if (this.sseClients.size >= 500) {
      res.status(503).json({ error: 'Stream capacity reached, please retry shortly.' });
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(`event: counter\ndata: ${JSON.stringify(initialPayload)}\n\n`);
    this.sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${JSON.stringify({ ts: new Date().toISOString() })}\n\n`);
      } catch {
        clearInterval(heartbeat);
        this.sseClients.delete(res);
      }
    }, 20000);
    if (heartbeat.unref) heartbeat.unref();

    res.on('close', () => {
      clearInterval(heartbeat);
      this.sseClients.delete(res);
    });
  }

  broadcastCounter(counterSnapshot) {
    if (!counterSnapshot) return;
    const sseFrame = `event: counter\ndata: ${JSON.stringify(counterSnapshot)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(sseFrame);
      } catch {
        this.sseClients.delete(client);
      }
    }

    if (this.wss) {
      const wsMessage = JSON.stringify({ type: 'COUNTER_UPDATE', data: counterSnapshot });
      for (const ws of this.wss.clients) {
        if (ws.readyState === 1) {
          try {
            ws.send(wsMessage);
          } catch {
            // ignore transient closed socket
          }
        }
      }
    }
  }

  close() {
    if (this.wsHeartbeatTimer) clearInterval(this.wsHeartbeatTimer);
    for (const client of this.sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    this.sseClients.clear();
    if (this.wss) {
      this.wss.close();
    }
  }
}
