import { WebSocketServer } from 'ws';

export class RealtimeHub {
  constructor() {
    this.sseClients = new Set();
    this.wss = null;
  }

  attachWebSocketServer(httpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.wss.on('connection', (ws) => {
      ws.send(JSON.stringify({ type: 'CONNECTED', mode: 'DEMO_PROTOTYPE', timestamp: new Date().toISOString() }));
    });
  }

  addSseClient(res, initialPayload) {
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
      }
    }, 20000);

    res.on('close', () => {
      clearInterval(heartbeat);
      this.sseClients.delete(res);
    });
  }

  broadcastCounter(counterSnapshot) {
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
          ws.send(wsMessage);
        }
      }
    }
  }
}
