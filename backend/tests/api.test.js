import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createDatabase, createDatabaseBackup, pruneExpiredIdempotencyKeys } from '../src/db.js';
import { createApp } from '../src/app.js';
import { RealtimeHub } from '../src/realtime.js';
import { releaseExpiredReservations } from '../src/ticketEngine.js';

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

test('LUCKORA backend exact counter, idempotency, pagination, RBAC, expiry & backup', async (t) => {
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

  // 2. Security headers & health endpoint
  assert.equal(todayRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(todayRes.headers.get('x-frame-options'), 'DENY');
  assert.ok(todayRes.headers.get('content-security-policy')?.includes("default-src 'self'"));
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const healthBody = await healthRes.json();
  assert.equal(healthBody.database, 'CONNECTED');

  // 3. Registration validation & duplicate email protection
  const badReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: 'A', email: 'not-email', phone: '123', password: 'short' })
  });
  assert.equal(badReg.status, 400);

  const newReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Amaya Silva',
      email: 'amaya@example.lk',
      phone: '+94 71 555 1234',
      password: 'Password@2026'
    })
  });
  assert.equal(newReg.status, 201);
  const regBody = await newReg.json();
  assert.equal(regBody.user.role, 'CUSTOMER');

  // 4. Customer login
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@luckora.lk', password: 'Luckora@2026' })
  });
  assert.equal(loginRes.status, 200);
  const { token: customerToken } = await loginRes.json();
  assert.ok(customerToken);

  // 5. Idempotent reservation prevents duplicate purchase on double-tap/retry
  const idemKey = 'idem-reserve-test-001';
  const reserveRes1 = await fetch(`${baseUrl}/api/tickets/reserve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
      'Idempotency-Key': idemKey
    },
    body: JSON.stringify({ quantity: 2 })
  });
  assert.equal(reserveRes1.status, 201);
  const reserved1 = await reserveRes1.json();

  const reserveRes2 = await fetch(`${baseUrl}/api/tickets/reserve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
      'Idempotency-Key': idemKey
    },
    body: JSON.stringify({ quantity: 2 })
  });
  assert.equal(reserveRes2.status, 201);
  const reserved2 = await reserveRes2.json();
  assert.equal(reserved2.idempotentReplay, true);
  assert.equal(reserved2.reservation.id, reserved1.reservation.id);
  assert.equal(reserved2.counter.unpaidReservations, 316);

  for (const ticket of reserved1.tickets) {
    assert.match(ticket.ticketCode, /^[A-Z0-9]{6}$/);
    assert.equal(ticket.status, 'RESERVED');
    assert.equal(ticket.isDemo, true);
  }

  // 6. Idempotent simulated confirmation increments exact confirmed count once
  const confirmKey = 'idem-confirm-test-001';
  const confirmRes1 = await fetch(`${baseUrl}/api/tickets/confirm-simulated`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
      'Idempotency-Key': confirmKey
    },
    body: JSON.stringify({ reservationId: reserved1.reservation.id, simulatedAcknowledgement: true })
  });
  assert.equal(confirmRes1.status, 200);
  const confirmed1 = await confirmRes1.json();
  assert.equal(confirmed1.counter.ticketsSold, 127460);
  assert.equal(confirmed1.counter.ticketsRemaining, 372540);
  assert.equal(confirmed1.counter.unpaidReservations, 314);
  assert.equal(confirmed1.counter.percentageSoldFormatted, '25.4920%');

  const confirmRes2 = await fetch(`${baseUrl}/api/tickets/confirm-simulated`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
      'Idempotency-Key': confirmKey
    },
    body: JSON.stringify({ reservationId: reserved1.reservation.id, simulatedAcknowledgement: true })
  });
  assert.equal(confirmRes2.status, 200);
  const confirmed2 = await confirmRes2.json();
  assert.equal(confirmed2.idempotentReplay, true);
  assert.equal(confirmed2.counter.ticketsSold, 127460);

  // 7. Pagination check on account tickets
  const pagedTicketsRes = await fetch(`${baseUrl}/api/account/tickets?page=1&limit=2`, {
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(pagedTicketsRes.status, 200);
  const pagedTickets = await pagedTicketsRes.json();
  assert.equal(pagedTickets.tickets.length, 2);
  assert.ok(pagedTickets.pagination.total >= 5);
  assert.ok(pagedTickets.pagination.totalPages >= 3);

  // 8. Real-money safeguards blocked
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

  // 9. Expired reservation automatic sweep
  const pastRes = await fetch(`${baseUrl}/api/tickets/reserve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ quantity: 1 })
  });
  const pastData = await pastRes.json();
  db.prepare(`UPDATE reservations SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`).run(pastData.reservation.id);
  const sweep = releaseExpiredReservations(db);
  assert.equal(sweep.expiredCount, 1);
  const afterSweep = db.prepare('SELECT reserved_count FROM draws WHERE id = ?').get('draw_2026_12_05');
  assert.equal(afterSweep.reserved_count, 314);

  // 10. RBAC enforcement & Admin draw auto-prizes
  const custAdminRes = await fetch(`${baseUrl}/api/admin/analytics`, {
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(custAdminRes.status, 403);

  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@luckora.lk', password: 'Admin@Luckora2026' })
  });
  const { token: adminToken } = await adminLogin.json();

  const newDrawRes = await fetch(`${baseUrl}/api/admin/draws`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      drawCode: 'LK-2026-1299',
      title: 'Test Scheduled Draw',
      drawDate: '2026-12-30',
      drawTime: '20:30 SLST',
      ticketPrice: 40,
      totalCapacity: 500000
    })
  });
  assert.equal(newDrawRes.status, 201);
  const createdDraw = await newDrawRes.json();
  const seededPrizes = db.prepare('SELECT COUNT(*) AS cnt FROM prizes WHERE draw_id = ?').get(createdDraw.draw.drawId).cnt;
  assert.equal(seededPrizes, 3);

  // 11. Database-level audit log immutability & online backup
  assert.throws(() => {
    db.prepare('DELETE FROM audit_logs').run();
  }, /immutable/);

  const tmpBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'luckora-bak-'));
  t.after(() => fs.rmSync(tmpBackupDir, { recursive: true, force: true }));
  const backupFile = createDatabaseBackup(db, tmpBackupDir);
  assert.ok(fs.existsSync(backupFile));
});

test('LUCKORA simultaneous multi-user concurrency and zero duplicate 6-char codes', async (t) => {
  const { server, baseUrl } = await startTestServer();
  t.after(() => server.close());

  // Register 8 simultaneous users
  const userTokens = await Promise.all(
    Array.from({ length: 8 }, async (_, idx) => {
      const reg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: `Concurrent User ${idx}`,
          email: `concurrent${idx}@luckora.lk`,
          phone: `+94 77 100 000${idx}`,
          password: 'Concurrent@2026'
        })
      });
      assert.equal(reg.status, 201);
      const data = await reg.json();
      return data.token;
    })
  );

  // All 8 users simultaneously reserve 3 tickets each (24 tickets total)
  const reservations = await Promise.all(
    userTokens.map(async (token, idx) => {
      const res = await fetch(`${baseUrl}/api/tickets/reserve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': `conc-res-${idx}`
        },
        body: JSON.stringify({ quantity: 3 })
      });
      assert.equal(res.status, 201);
      return { token, body: await res.json(), idx };
    })
  );

  const allCodes = reservations.flatMap((r) => r.body.tickets.map((tk) => tk.ticketCode));
  assert.equal(allCodes.length, 24);
  assert.equal(new Set(allCodes).size, 24, 'All simultaneously allocated 6-char ticket codes must be unique');

  // All 8 users simultaneously confirm simulated issuance
  await Promise.all(
    reservations.map(async ({ token, body, idx }) => {
      const res = await fetch(`${baseUrl}/api/tickets/confirm-simulated`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': `conc-conf-${idx}`
        },
        body: JSON.stringify({ reservationId: body.reservation.id, simulatedAcknowledgement: true })
      });
      assert.equal(res.status, 200);
    })
  );

  // Exact inventory conservation check: 127458 + 24 = 127482
  const finalToday = await fetch(`${baseUrl}/api/draws/today`).then((r) => r.json());
  assert.equal(finalToday.counter.ticketsSold, 127482);
  assert.equal(finalToday.counter.ticketsRemaining, 500000 - 127482);
  assert.equal(finalToday.counter.unpaidReservations, 314);
});

test('LUCKORA rate limiter and strict CORS behavior', async (t) => {
  const prevOrigins = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = 'https://luckora.lk';
  t.after(() => {
    if (prevOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = prevOrigins;
  });

  const { server, baseUrl } = await startTestServer();
  t.after(() => server.close());

  const allowedRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://luckora.lk' }
  });
  assert.equal(allowedRes.status, 200);
  assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'https://luckora.lk');

  const blockedCorsRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://evil.example.com' }
  });
  assert.equal(blockedCorsRes.status, 403);

  // Trigger auth rate limit (max 30 per 15m)
  let hit429 = false;
  for (let i = 0; i < 32; i += 1) {
    const r = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@luckora.lk', password: 'wrong' })
    });
    if (r.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, 'Auth endpoint should enforce rate limit with HTTP 429');
});

test('LUCKORA wallet earnings, bank account options, idempotent withdrawal & safeguards', async (t) => {
  const { server, baseUrl } = await startTestServer();
  t.after(() => server.close());

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@luckora.lk', password: 'Luckora@2026' })
  });
  const { token: customerToken } = await loginRes.json();

  // 1. Check initial wallet & earnings summary
  const walletRes = await fetch(`${baseUrl}/api/account/wallet`, {
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(walletRes.status, 200);
  const wallet = await walletRes.json();
  assert.equal(wallet.summary.totalEarningsLkr, 12500);
  assert.equal(wallet.summary.withdrawnLkr, 2500);
  assert.equal(wallet.summary.availableBalanceLkr, 10000);
  assert.equal(wallet.bankAccounts.length, 2);

  // 2. Add new bank account & verify masked storage
  const addBankRes = await fetch(`${baseUrl}/api/account/bank-accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      bankName: 'Hatton National Bank PLC',
      accountHolderName: 'Kasun Perera',
      accountNumber: '004123459876',
      branchName: 'Colombo Fort',
      isDefault: true
    })
  });
  assert.equal(addBankRes.status, 201);
  const afterAdd = await addBankRes.json();
  assert.equal(afterAdd.bankAccounts.length, 3);
  const newBank = afterAdd.bankAccounts.find((b) => b.accountNumberLast4 === '9876');
  assert.ok(newBank);
  assert.equal(newBank.accountNumberMasked, '**** **** 9876');
  assert.equal(newBank.isDefault, true);

  // 3. Idempotent simulated withdrawal (Rs. 2,000)
  const wdrKey = 'idem-wdr-001';
  const wdr1 = await fetch(`${baseUrl}/api/account/withdrawals`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
      'Idempotency-Key': wdrKey
    },
    body: JSON.stringify({ bankAccountId: newBank.id, amount: 2000, simulatedAcknowledgement: true })
  });
  assert.equal(wdr1.status, 201);
  const wdr1Data = await wdr1.json();
  assert.equal(wdr1Data.summary.availableBalanceLkr, 8000);
  assert.equal(wdr1Data.summary.pendingWithdrawalLkr, 2000);

  // Duplicate retry with same Idempotency-Key does not double-deduct
  const wdr2 = await fetch(`${baseUrl}/api/account/withdrawals`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
      'Idempotency-Key': wdrKey
    },
    body: JSON.stringify({ bankAccountId: newBank.id, amount: 2000, simulatedAcknowledgement: true })
  });
  assert.equal(wdr2.status, 201);
  const wdr2Data = await wdr2.json();
  assert.equal(wdr2Data.idempotentReplay, true);
  assert.equal(wdr2Data.summary.availableBalanceLkr, 8000);

  // 4. Overdraft blocked & live payout safeguard 403
  const overdraftRes = await fetch(`${baseUrl}/api/account/withdrawals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ bankAccountId: newBank.id, amount: 50000, simulatedAcknowledgement: true })
  });
  assert.equal(overdraftRes.status, 400);

  const livePayoutRes = await fetch(`${baseUrl}/api/account/withdrawals/live-payout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` }
  });
  assert.equal(livePayoutRes.status, 403);
});

test('LUCKORA idempotency key retention pruning', () => {
  const db = createDatabase(':memory:');
  db.prepare(`
    INSERT INTO idempotency_keys (key, user_id, endpoint, status_code, response_json, created_at)
    VALUES ('stale-key', 'usr_customer_demo', 'RESERVE', 201, '{}', '2020-01-01T00:00:00.000Z')
  `).run();
  db.prepare(`
    INSERT INTO idempotency_keys (key, user_id, endpoint, status_code, response_json, created_at)
    VALUES ('fresh-key', 'usr_customer_demo', 'RESERVE', 201, '{}', ?)
  `).run(new Date().toISOString());

  const pruned = pruneExpiredIdempotencyKeys(db, 48);
  assert.equal(pruned, 1);
  const remaining = db.prepare('SELECT key FROM idempotency_keys').all().map((r) => r.key);
  assert.deepEqual(remaining, ['fresh-key']);
});
