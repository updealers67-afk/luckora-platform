import crypto from 'node:crypto';
import { recordAuditLog } from './auth.js';

const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function generateSixCharCode() {
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return out;
}

export function buildDrawCounterSnapshot(draw) {
  const totalCapacity = Number(draw.total_capacity);
  const confirmedIssued = Number(draw.confirmed_issued_count);
  const unpaidReservations = Number(draw.reserved_count);
  const remaining = totalCapacity - confirmedIssued;
  const percentageRaw = totalCapacity > 0 ? (confirmedIssued / totalCapacity) * 100 : 0;

  return {
    drawId: draw.id,
    drawCode: draw.draw_code,
    title: draw.title,
    drawDate: draw.draw_date,
    drawTime: draw.draw_time,
    ticketPrice: Number(draw.ticket_price),
    status: draw.status,
    isDemo: Boolean(draw.is_demo),
    totalCapacity,
    ticketsSold: confirmedIssued,
    ticketsRemaining: remaining,
    unpaidReservations,
    availableToReserve: Math.max(0, remaining - unpaidReservations),
    percentageSold: Number(percentageRaw.toFixed(6)),
    percentageSoldFormatted: `${percentageRaw.toFixed(4)}%`,
    lastUpdatedAt: draw.last_updated_at
  };
}

export function getActiveDraw(db) {
  return (
    db.prepare(`
      SELECT * FROM draws
      WHERE status IN ('OPEN', 'LIMITED', 'UPCOMING')
      ORDER BY draw_date DESC, created_at DESC
      LIMIT 1
    `).get() ||
    db.prepare('SELECT * FROM draws ORDER BY draw_date DESC, created_at DESC LIMIT 1').get()
  );
}

function getReservationTtlMinutes(db) {
  const row = db.prepare("SELECT value FROM security_settings WHERE key = 'reservation_ttl_minutes'").get();
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 120 ? parsed : 15;
}

export function releaseExpiredReservations(db) {
  const nowIso = new Date().toISOString();
  const expiredRows = db
    .prepare(
      `SELECT id, draw_id, quantity, user_id FROM reservations WHERE status = 'PENDING_SIMULATED' AND expires_at < ?`
    )
    .all(nowIso);

  if (expiredRows.length === 0) {
    return { expiredCount: 0, updatedSnapshots: [] };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const affectedDraws = new Set();
    let expiredCount = 0;

    for (const r of expiredRows) {
      const updated = db
        .prepare(`UPDATE reservations SET status = 'EXPIRED' WHERE id = ? AND status = 'PENDING_SIMULATED'`)
        .run(r.id);
      if (updated.changes === 0) continue;

      expiredCount += 1;
      affectedDraws.add(r.draw_id);
      db.prepare(`UPDATE tickets SET status = 'EXPIRED' WHERE reservation_id = ? AND status = 'RESERVED'`).run(r.id);
      db.prepare(`
        UPDATE draws
        SET reserved_count = MAX(0, reserved_count - ?),
            last_updated_at = ?
        WHERE id = ?
      `).run(r.quantity, nowIso, r.draw_id);
      db.prepare(`
        UPDATE transactions
        SET status = 'RELEASED_DEMO',
            note = 'Simulated reservation expired after TTL window; hold released'
        WHERE reservation_id = ? AND status = 'SIMULATED_PENDING'
      `).run(r.id);

      recordAuditLog(db, {
        actor: null,
        action: 'TICKET_RESERVATION_EXPIRED',
        entityType: 'RESERVATION',
        entityId: r.id,
        details: { drawId: r.draw_id, quantity: r.quantity }
      });
    }

    const updatedSnapshots = [];
    for (const drawId of affectedDraws) {
      const d = db.prepare('SELECT * FROM draws WHERE id = ?').get(drawId);
      if (d) updatedSnapshots.push(buildDrawCounterSnapshot(d));
    }

    db.exec('COMMIT');
    return { expiredCount, updatedSnapshots };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function createAtomicReservation(db, { user, drawId, quantity, ipAddress, idempotencyKey }) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new Error('Quantity must be an integer between 1 and 20.');
  }

  // Sweep expired holds before reserving
  releaseExpiredReservations(db);

  db.exec('BEGIN IMMEDIATE');
  try {
    if (idempotencyKey) {
      const prior = db
        .prepare('SELECT status_code, response_json FROM idempotency_keys WHERE key = ? AND user_id = ? AND endpoint = ?')
        .get(idempotencyKey, user.id, 'RESERVE');
      if (prior) {
        db.exec('COMMIT');
        return { ...JSON.parse(prior.response_json), idempotentReplay: true };
      }
    }

    const draw = db.prepare('SELECT * FROM draws WHERE id = ?').get(drawId);
    if (!draw) {
      throw new Error('Draw not found.');
    }
    if (!['OPEN', 'LIMITED'].includes(draw.status)) {
      throw new Error(`Draw ${draw.draw_code} is currently ${draw.status} and not accepting reservations.`);
    }

    const availableForHold = draw.total_capacity - draw.confirmed_issued_count - draw.reserved_count;
    if (quantity > availableForHold) {
      throw new Error(`Insufficient unreserved inventory. Available to hold: ${availableForHold}`);
    }

    const ttlMinutes = getReservationTtlMinutes(db);
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000).toISOString();
    const reservationId = `res_${crypto.randomUUID().slice(0, 12)}`;
    const totalAmount = quantity * draw.ticket_price;

    db.prepare(`
      INSERT INTO reservations (id, draw_id, user_id, quantity, total_amount, status, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'PENDING_SIMULATED', ?, ?)
    `).run(reservationId, draw.id, user.id, quantity, totalAmount, expiresAt, createdAt);

    const insertTicket = db.prepare(`
      INSERT INTO tickets (id, draw_id, user_id, reservation_id, ticket_code, status, price, qr_payload, verification_hash, is_demo, issued_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'RESERVED', ?, ?, ?, 1, NULL, ?)
    `);

    const allocatedTickets = [];
    for (let i = 0; i < quantity; i += 1) {
      let inserted = false;
      for (let attempt = 0; attempt < 25; attempt += 1) {
        const code = generateSixCharCode();
        const ticketId = `tkt_${crypto.randomUUID().slice(0, 12)}`;
        const verificationHash = crypto
          .createHash('sha256')
          .update(`${ticketId}:${draw.id}:${code}:DEMO_ONLY`)
          .digest('hex')
          .slice(0, 16)
          .toUpperCase();
        const qrPayload = JSON.stringify({
          brand: 'LUCKORA',
          mode: 'DEMO_ONLY',
          ticketId,
          drawId: draw.id,
          code,
          hash: verificationHash
        });
        try {
          insertTicket.run(ticketId, draw.id, user.id, reservationId, code, draw.ticket_price, qrPayload, verificationHash, createdAt);
          allocatedTickets.push({
            id: ticketId,
            drawId: draw.id,
            drawCode: draw.draw_code,
            reservationId,
            ticketCode: code,
            status: 'RESERVED',
            price: draw.ticket_price,
            qrPayload,
            verificationHash,
            isDemo: true,
            issuedAt: null,
            createdAt
          });
          inserted = true;
          break;
        } catch (err) {
          if (String(err.message).includes('UNIQUE')) {
            continue;
          }
          throw err;
        }
      }
      if (!inserted) {
        throw new Error('Failed to allocate unique 6-character ticket code.');
      }
    }

    db.prepare(`
      UPDATE draws
      SET reserved_count = reserved_count + ?,
          last_updated_at = ?
      WHERE id = ?
    `).run(quantity, createdAt, draw.id);

    const txId = `tx_${crypto.randomUUID().slice(0, 12)}`;
    const refCode = `LK-SIM-${crypto.randomInt(100000, 999999)}`;
    db.prepare(`
      INSERT INTO transactions (id, user_id, draw_id, reservation_id, amount, currency, payment_mode, status, reference_code, note, created_at)
      VALUES (?, ?, ?, ?, ?, 'LKR', 'SIMULATED_PROTOTYPE', 'SIMULATED_PENDING', ?, ?, ?)
    `).run(
      txId,
      user.id,
      draw.id,
      reservationId,
      totalAmount,
      refCode,
      `Atomic hold for ${quantity} simulated ticket(s). Unpaid reservation excluded from confirmed sales.`,
      createdAt
    );

    recordAuditLog(db, {
      actor: user,
      action: 'TICKET_RESERVATION_CREATED',
      entityType: 'RESERVATION',
      entityId: reservationId,
      details: {
        drawId: draw.id,
        quantity,
        codes: allocatedTickets.map((t) => t.ticketCode),
        simulated: true
      },
      ipAddress
    });

    const updatedDraw = db.prepare('SELECT * FROM draws WHERE id = ?').get(draw.id);
    const payload = {
      reservation: {
        id: reservationId,
        drawId: draw.id,
        quantity,
        totalAmount,
        status: 'PENDING_SIMULATED',
        expiresAt,
        createdAt
      },
      tickets: allocatedTickets,
      transactionRef: refCode,
      counter: buildDrawCounterSnapshot(updatedDraw)
    };

    if (idempotencyKey) {
      db.prepare(`
        INSERT INTO idempotency_keys (key, user_id, endpoint, status_code, response_json, created_at)
        VALUES (?, ?, 'RESERVE', 201, ?, ?)
      `).run(idempotencyKey, user.id, JSON.stringify(payload), createdAt);
    }

    db.exec('COMMIT');
    return payload;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function confirmSimulatedReservation(db, { user, reservationId, ipAddress, idempotencyKey }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (idempotencyKey) {
      const prior = db
        .prepare('SELECT status_code, response_json FROM idempotency_keys WHERE key = ? AND user_id = ? AND endpoint = ?')
        .get(idempotencyKey, user.id, 'CONFIRM_SIMULATED');
      if (prior) {
        db.exec('COMMIT');
        return { ...JSON.parse(prior.response_json), idempotentReplay: true };
      }
    }

    const reservation = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationId);
    if (!reservation) {
      throw new Error('Reservation not found.');
    }
    if (reservation.user_id !== user.id && user.role === 'CUSTOMER') {
      throw new Error('You do not own this reservation.');
    }
    if (reservation.status !== 'PENDING_SIMULATED') {
      throw new Error(`Reservation cannot be confirmed because status is ${reservation.status}.`);
    }

    const draw = db.prepare('SELECT * FROM draws WHERE id = ?').get(reservation.draw_id);
    if (!draw) {
      throw new Error('Draw not found.');
    }
    if (draw.confirmed_issued_count + reservation.quantity > draw.total_capacity) {
      throw new Error('Cannot exceed maximum daily draw capacity.');
    }

    const now = new Date().toISOString();

    db.prepare(`
      UPDATE reservations
      SET status = 'CONFIRMED_DEMO', confirmed_at = ?
      WHERE id = ?
    `).run(now, reservation.id);

    db.prepare(`
      UPDATE tickets
      SET status = 'ISSUED_DEMO', issued_at = ?
      WHERE reservation_id = ? AND status = 'RESERVED'
    `).run(now, reservation.id);

    const newConfirmed = draw.confirmed_issued_count + reservation.quantity;
    const newReserved = Math.max(0, draw.reserved_count - reservation.quantity);
    let nextStatus = draw.status;
    if (newConfirmed >= draw.total_capacity) {
      nextStatus = 'SOLD OUT';
    } else if (draw.total_capacity - newConfirmed <= Math.floor(draw.total_capacity * 0.05) && draw.status === 'OPEN') {
      nextStatus = 'LIMITED';
    }

    db.prepare(`
      UPDATE draws
      SET confirmed_issued_count = ?,
          reserved_count = ?,
          status = ?,
          last_updated_at = ?
      WHERE id = ?
    `).run(newConfirmed, newReserved, nextStatus, now, draw.id);

    db.prepare(`
      UPDATE transactions
      SET status = 'SIMULATED_SUCCESS',
          note = 'Simulated confirmation completed (DEMO ONLY - no real-money payment processed)'
      WHERE reservation_id = ?
    `).run(reservation.id);

    const issuedTickets = db.prepare('SELECT * FROM tickets WHERE reservation_id = ?').all(reservation.id);

    db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, category, is_read, created_at)
      VALUES (?, ?, ?, ?, 'TICKET', 0, ?)
    `).run(
      `ntf_${crypto.randomUUID().slice(0, 12)}`,
      reservation.user_id,
      `Demo Tickets Confirmed (${draw.draw_code})`,
      `Confirmed simulated issuance for: ${issuedTickets.map((t) => t.ticket_code).join(', ')}. Marked DEMO ONLY.`,
      now
    );

    recordAuditLog(db, {
      actor: user,
      action: 'TICKET_ISSUANCE_CONFIRMED_DEMO',
      entityType: 'RESERVATION',
      entityId: reservation.id,
      details: {
        drawId: draw.id,
        quantity: reservation.quantity,
        confirmedCountAfter: newConfirmed,
        codes: issuedTickets.map((t) => t.ticket_code),
        realMoneyCharged: false
      },
      ipAddress
    });

    const updatedDraw = db.prepare('SELECT * FROM draws WHERE id = ?').get(draw.id);
    const payload = {
      reservationId: reservation.id,
      status: 'CONFIRMED_DEMO',
      tickets: issuedTickets,
      counter: buildDrawCounterSnapshot(updatedDraw)
    };

    if (idempotencyKey) {
      db.prepare(`
        INSERT INTO idempotency_keys (key, user_id, endpoint, status_code, response_json, created_at)
        VALUES (?, ?, 'CONFIRM_SIMULATED', 200, ?, ?)
      `).run(idempotencyKey, user.id, JSON.stringify(payload), now);
    }

    db.exec('COMMIT');
    return payload;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function releaseReservation(db, { user, reservationId, ipAddress }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const reservation = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationId);
    if (!reservation) {
      throw new Error('Reservation not found.');
    }
    if (reservation.user_id !== user.id && user.role === 'CUSTOMER') {
      throw new Error('Unauthorized to release this reservation.');
    }
    if (reservation.status !== 'PENDING_SIMULATED') {
      throw new Error(`Reservation is already ${reservation.status}.`);
    }

    const now = new Date().toISOString();
    db.prepare(`UPDATE reservations SET status = 'RELEASED' WHERE id = ?`).run(reservation.id);
    db.prepare(`UPDATE tickets SET status = 'CANCELLED' WHERE reservation_id = ? AND status = 'RESERVED'`).run(reservation.id);
    db.prepare(`
      UPDATE draws
      SET reserved_count = MAX(0, reserved_count - ?),
          last_updated_at = ?
      WHERE id = ?
    `).run(reservation.quantity, now, reservation.draw_id);
    db.prepare(`UPDATE transactions SET status = 'RELEASED_DEMO', note = 'Reservation released before confirmation' WHERE reservation_id = ?`).run(reservation.id);

    recordAuditLog(db, {
      actor: user,
      action: 'TICKET_RESERVATION_RELEASED',
      entityType: 'RESERVATION',
      entityId: reservation.id,
      details: { drawId: reservation.draw_id, quantity: reservation.quantity },
      ipAddress
    });

    const updatedDraw = db.prepare('SELECT * FROM draws WHERE id = ?').get(reservation.draw_id);
    db.exec('COMMIT');

    return {
      reservationId: reservation.id,
      status: 'RELEASED',
      counter: buildDrawCounterSnapshot(updatedDraw)
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
