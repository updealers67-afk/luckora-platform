import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';
import { RealtimeHub } from '../src/realtime.js';

function startTestServer() {
  const db = createDatabase(':memory:');
  const realtime = new RealtimeHub();
  const app = createApp(db, realtime);
  const server = http.createServer(app);
  realtime.attachWebSocketServer(server);
  return new Promise((resolve) => {
    server.listen(0, () => {
      const addr = server.address();
      resolve({ db, server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('LUCKORA backend exact counter, atomic reservation, RBAC, and legal safeguards', async (t) => {
  const { db, server, baseUrl } = await startTestServer();
  t.after(() => server.close());

  // 1. Exact demo counter check
  const todayRes = await fetch(`${baseUrl}/api/draws/today`);
  assert.equal(todayRes.status, 200);
  const todayData = await todayRes.json();
  assert.equal(todayData.counter.totalCapacity, 500000);
  assert.equal(todayData.counter.ticketsSold, 127458);
  assert.equal(todayData.counter.ticketsRemaining, 372542);
  assert.equal(todayData.counter.percentageSoldFormatted, '25.4916%');
  assert.equal(todayData.counter.unpaidReservations, 314);
  assert.equal(todayData.prizes.length, 3);

  // 2. Customer login
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@luckora.lk', password: 'Luckora@2026' })
  });
  assert.equal(loginRes.status, 200);
  const { token: customerToken } = await loginRes.json();
  assert.ok(customerToken);

  // 3. Atomic reservation keeps confirmed sales unchanged while adding unpaid reservations
  const reserveRes = await fetch(`${baseUrl}/api/tickets/reserve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ quantity: 2 })
  });
  assert.equal(reserveRes.status, 201);
  const reserved = await reserveRes.json();
  assert.equal(reserved.tickets.length, 2);
  for (const ticket of reserved.tickets) {
    assert.match(ticket.ticketCode, /^[A-Z0-9]{6}$/);
    assert.equal(ticket.status, 'RESERVED');
    assert.equal(ticket.isDemo, true);
  }
  assert.equal(reserved.counter.ticketsSold, 127458);
  assert.equal(reserved.counter.ticketsRemaining, 372542);
  assert.equal(reserved.counter.unpaidReservations, 316);

  // 4. Confirm simulated reservation increments exact confirmed count
  const confirmRes = await fetch(`${baseUrl}/api/tickets/confirm-simulated`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ reservationId: reserved.reservation.id, simulatedAcknowledgement: true })
  });
  assert.equal(confirmRes.status, 200);
  const confirmed = await confirmRes.json();
  assert.equal(confirmed.counter.ticketsSold, 127460);
  assert.equal(confirmed.counter.ticketsRemaining, 372540);
  assert.equal(confirmed.counter.unpaidReservations, 314);
  assert.equal(confirmed.counter.percentageSoldFormatted, '25.4920%');

  // 5. Real-money safeguards blocked
  const livePayRes = await fetch(`${baseUrl}/api/payments/live-checkout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(livePayRes.status, 403);

  const claimRes = await fetch(`${baseUrl}/api/prizes/claim`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(claimRes.status, 403);

  // 6. RBAC enforcement
  const custAdminRes = await fetch(`${baseUrl}/api/admin/analytics`, {
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(custAdminRes.status, 403);

  const auditorLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'auditor@luckora.lk', password: 'Auditor@2026' })
  });
  const { token: auditorToken } = await auditorLogin.json();

  const auditorAuditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${auditorToken}` }
  });
  assert.equal(auditorAuditRes.status, 200);

  const auditorCreateDrawRes = await fetch(`${baseUrl}/api/admin/draws`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auditorToken}` },
    body: JSON.stringify({ drawCode: 'LK-TEST', title: 'Test', drawDate: '2026-12-06', drawTime: '20:30' })
  });
  assert.equal(auditorCreateDrawRes.status, 403);

  // 7. Database-level audit log immutability
  assert.throws(() => {
    db.prepare('DELETE FROM audit_logs').run();
  }, /immutable/);
});
