import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { hashPassword, verifyPassword } from './db.js';
import { signToken, requireAuth, requirePermission, recordAuditLog } from './auth.js';
import {
  buildDrawCounterSnapshot,
  getActiveDraw,
  createAtomicReservation,
  confirmSimulatedReservation,
  releaseReservation
} from './ticketEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return {
    id: safe.id,
    fullName: safe.full_name,
    email: safe.email,
    phone: safe.phone,
    role: safe.role,
    kycStatus: safe.kyc_status,
    nicOrPassportMasked: safe.nic_or_passport_masked,
    language: safe.language,
    privacyMarketing: Boolean(safe.privacy_marketing),
    privacyAnalytics: Boolean(safe.privacy_analytics),
    isActive: Boolean(safe.is_active),
    createdAt: safe.created_at
  };
}

export function createApp(db, realtime) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const auth = requireAuth(db);

  // Health & Legal Prototype Safeguards
  app.get('/api/health', (_req, res) => {
    const activeDraw = getActiveDraw(db);
    res.json({
      status: 'OK',
      brand: 'LUCKORA',
      mode: 'LEGAL_REVIEW_PROTOTYPE',
      safeguards: {
        realMoneyPaymentsEnabled: false,
        liveTicketIssuanceEnabled: false,
        realPrizeClaimsEnabled: false,
        disclaimer:
          'Simulated prototype for Sri Lankan legal and regulatory review. No real-money purchases, live ticket issuance, or genuine lottery results.'
      },
      activeDraw: activeDraw ? buildDrawCounterSnapshot(activeDraw) : null,
      timestamp: new Date().toISOString()
    });
  });

  // Public Draw & Exact Counter Endpoints
  app.get('/api/draws/today', (_req, res) => {
    const activeDraw = getActiveDraw(db);
    if (!activeDraw) {
      return res.status(404).json({ error: 'No active draw available' });
    }
    const prizes = db
      .prepare("SELECT * FROM prizes WHERE draw_id = ? ORDER BY CASE tier WHEN 'FIRST' THEN 1 WHEN 'SECOND' THEN 2 ELSE 3 END")
      .all(activeDraw.id);
    res.json({
      counter: buildDrawCounterSnapshot(activeDraw),
      prizes: prizes.map((p) => ({
        id: p.id,
        drawId: p.draw_id,
        tier: p.tier,
        tierLabel: p.tier_label,
        title: p.title,
        subtitle: p.subtitle,
        description: p.description,
        displayValue: p.display_value,
        approvalStatus: p.approval_status,
        updatedAt: p.updated_at
      })),
      prototypeDisclaimer:
        'DEMO ONLY — Simulated inventory, simulated ticket records, and unapproved concept prizes pending Sri Lankan legal authorization.'
    });
  });

  app.get('/api/draws', (_req, res) => {
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC, created_at DESC').all();
    res.json({
      draws: draws.map(buildDrawCounterSnapshot)
    });
  });

  app.get('/api/stream/counter', (req, res) => {
    const activeDraw = getActiveDraw(db);
    const snapshot = activeDraw ? buildDrawCounterSnapshot(activeDraw) : null;
    realtime.addSseClient(res, snapshot);
  });

  // Public Verified Results (only VERIFIED_DEMO results)
  app.get('/api/results', (_req, res) => {
    const rows = db
      .prepare(`
        SELECT r.*, d.draw_code, d.title AS draw_title, d.draw_date, d.draw_time, d.total_capacity, d.confirmed_issued_count
        FROM draw_results r
        JOIN draws d ON d.id = r.draw_id
        WHERE r.verification_status = 'VERIFIED_DEMO'
        ORDER BY d.draw_date DESC, r.published_at DESC
      `)
      .all();

    res.json({
      results: rows.map((row) => ({
        id: row.id,
        drawId: row.draw_id,
        drawCode: row.draw_code,
        drawTitle: row.draw_title,
        drawDate: row.draw_date,
        drawTime: row.draw_time,
        firstWinningTicket: row.first_ticket_code,
        secondWinningTicket: row.second_ticket_code,
        thirdWinningTicket: row.third_ticket_code,
        verificationStatus: row.verification_status,
        publishedAt: row.published_at,
        verifiedBy: row.verified_by,
        isDemo: Boolean(row.is_demo)
      })),
      disclaimer: 'All displayed results are simulated demonstration records and do not represent official lottery outcomes.'
    });
  });

  // QR & 6-Char Ticket Verification
  app.get('/api/tickets/verify/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const drawId = req.query.drawId ? String(req.query.drawId) : null;

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      return res.status(400).json({ valid: false, error: 'Ticket code must be exactly 6 alphanumeric characters.' });
    }

    const ticket = drawId
      ? db
          .prepare(`
            SELECT t.*, d.draw_code, d.draw_date, d.draw_time, d.status AS draw_status
            FROM tickets t
            JOIN draws d ON d.id = t.draw_id
            WHERE t.ticket_code = ? AND t.draw_id = ?
          `)
          .get(code, drawId)
      : db
          .prepare(`
            SELECT t.*, d.draw_code, d.draw_date, d.draw_time, d.status AS draw_status
            FROM tickets t
            JOIN draws d ON d.id = t.draw_id
            WHERE t.ticket_code = ?
            ORDER BY t.created_at DESC
            LIMIT 1
          `)
          .get(code);

    if (!ticket) {
      return res.json({
        valid: false,
        ticketCode: code,
        message: 'No simulated ticket record found matching this 6-character code.'
      });
    }

    const result = db
      .prepare("SELECT * FROM draw_results WHERE draw_id = ? AND verification_status = 'VERIFIED_DEMO'")
      .get(ticket.draw_id);

    let prizeMatch = null;
    if (result) {
      if (result.first_ticket_code === ticket.ticket_code) prizeMatch = 'FIRST PRIZE (SIMULATED)';
      else if (result.second_ticket_code === ticket.ticket_code) prizeMatch = 'SECOND PRIZE (SIMULATED)';
      else if (result.third_ticket_code === ticket.ticket_code) prizeMatch = 'THIRD PRIZE (SIMULATED)';
    }

    res.json({
      valid: true,
      mode: 'DEMO_ONLY',
      ticket: {
        id: ticket.id,
        drawId: ticket.draw_id,
        drawCode: ticket.draw_code,
        drawDate: ticket.draw_date,
        drawTime: ticket.draw_time,
        drawStatus: ticket.draw_status,
        ticketCode: ticket.ticket_code,
        status: ticket.status,
        price: ticket.price,
        verificationHash: ticket.verification_hash,
        issuedAt: ticket.issued_at,
        isDemo: true
      },
      prizeMatch
    });
  });

  app.get('/api/tickets/:id/qr.svg', async (req, res) => {
    const ticket = db.prepare('SELECT qr_payload FROM tickets WHERE id = ?').get(req.params.id);
    if (!ticket) {
      return res.status(404).send('Ticket not found');
    }
    try {
      const svg = await QRCode.toString(ticket.qr_payload, {
        type: 'svg',
        margin: 1,
        color: { dark: '#D8B66D', light: '#0B0C10' }
      });
      res.setHeader('Content-Type', 'image/svg+xml');
      res.send(svg);
    } catch {
      res.status(500).send('QR generation failed');
    }
  });

  // Authentication
  app.post('/api/auth/register', (req, res) => {
    const { fullName, email, phone, password } = req.body || {};
    if (!fullName || !email || !phone || !password || String(password).length < 6) {
      return res.status(400).json({ error: 'Full name, email, phone, and password (min 6 chars) are required.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, full_name, email, phone, password_hash, role, kyc_status, language, created_at)
      VALUES (?, ?, ?, ?, ?, 'CUSTOMER', 'UNVERIFIED', 'en', ?)
    `).run(userId, String(fullName).trim(), normalizedEmail, String(phone).trim(), hashPassword(String(password)), now);

    db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, category, is_read, created_at)
      VALUES (?, ?, 'Welcome to LUCKORA Prototype', 'Your demo customer account is ready. Real-money purchases remain disabled pending regulatory approval.', 'SYSTEM', 0, ?)
    `).run(`ntf_${crypto.randomUUID().slice(0, 12)}`, userId, now);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const token = signToken({ sub: user.id, role: user.role, email: user.email });
    res.status(201).json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Account is suspended.' });
    }
    const token = signToken({ sub: user.id, role: user.role, email: user.email });
    res.json({ token, user: sanitizeUser(user) });
  });

  // Customer Account Routes
  app.get('/api/account/me', auth, (req, res) => {
    res.json({ user: sanitizeUser(req.user) });
  });

  app.patch('/api/account/me', auth, (req, res) => {
    const { fullName, phone, language, privacyMarketing, privacyAnalytics } = req.body || {};
    const nextLang = ['en', 'si', 'ta'].includes(language) ? language : req.user.language;
    db.prepare(`
      UPDATE users
      SET full_name = COALESCE(?, full_name),
          phone = COALESCE(?, phone),
          language = ?,
          privacy_marketing = COALESCE(?, privacy_marketing),
          privacy_analytics = COALESCE(?, privacy_analytics)
      WHERE id = ?
    `).run(
      fullName ? String(fullName).trim() : null,
      phone ? String(phone).trim() : null,
      nextLang,
      typeof privacyMarketing === 'boolean' ? (privacyMarketing ? 1 : 0) : null,
      typeof privacyAnalytics === 'boolean' ? (privacyAnalytics ? 1 : 0) : null,
      req.user.id
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: sanitizeUser(updated) });
  });

  app.post('/api/account/kyc', auth, (req, res) => {
    const { documentNumber } = req.body || {};
    const raw = String(documentNumber || '').trim();
    if (raw.length < 6) {
      return res.status(400).json({ error: 'Enter a valid NIC or Passport reference for simulated KYC review.' });
    }
    const masked = `${raw.slice(0, 4)}****${raw.slice(-3)}`;
    db.prepare(`
      UPDATE users SET kyc_status = 'PENDING_REVIEW', nic_or_passport_masked = ? WHERE id = ?
    `).run(masked, req.user.id);
    recordAuditLog(db, {
      actor: req.user,
      action: 'KYC_SUBMITTED_DEMO',
      entityType: 'USER',
      entityId: req.user.id,
      details: { maskedDocument: masked },
      ipAddress: req.ip
    });
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: sanitizeUser(updated), message: 'Simulated KYC verification submitted for compliance review.' });
  });

  app.get('/api/account/tickets', auth, (req, res) => {
    const tickets = db
      .prepare(`
        SELECT t.*, d.draw_code, d.draw_date, d.draw_time, d.title AS draw_title, d.status AS draw_status
        FROM tickets t
        JOIN draws d ON d.id = t.draw_id
        WHERE t.user_id = ?
        ORDER BY t.created_at DESC
      `)
      .all(req.user.id);

    res.json({
      tickets: tickets.map((t) => ({
        id: t.id,
        drawId: t.draw_id,
        drawCode: t.draw_code,
        drawTitle: t.draw_title,
        drawDate: t.draw_date,
        drawTime: t.draw_time,
        drawStatus: t.draw_status,
        reservationId: t.reservation_id,
        ticketCode: t.ticket_code,
        status: t.status,
        price: t.price,
        qrPayload: t.qr_payload,
        verificationHash: t.verification_hash,
        isDemo: Boolean(t.is_demo),
        issuedAt: t.issued_at,
        createdAt: t.created_at
      }))
    });
  });

  app.get('/api/account/transactions', auth, (req, res) => {
    const rows = db
      .prepare(`
        SELECT tx.*, d.draw_code
        FROM transactions tx
        JOIN draws d ON d.id = tx.draw_id
        WHERE tx.user_id = ?
        ORDER BY tx.created_at DESC
      `)
      .all(req.user.id);

    res.json({
      transactions: rows.map((tx) => ({
        id: tx.id,
        drawId: tx.draw_id,
        drawCode: tx.draw_code,
        reservationId: tx.reservation_id,
        amount: tx.amount,
        currency: tx.currency,
        paymentMode: tx.payment_mode,
        status: tx.status,
        referenceCode: tx.reference_code,
        note: tx.note,
        createdAt: tx.created_at
      }))
    });
  });

  app.get('/api/account/notifications', auth, (req, res) => {
    const rows = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(req.user.id);
    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        category: n.category,
        isRead: Boolean(n.is_read),
        createdAt: n.created_at
      }))
    });
  });

  app.post('/api/account/notifications/read-all', auth, (req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
    res.json({ ok: true });
  });

  app.get('/api/account/support', auth, (req, res) => {
    const rows = db
      .prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user.id);
    res.json({ tickets: rows });
  });

  app.post('/api/account/support', auth, (req, res) => {
    const { subject, message } = req.body || {};
    if (!subject || !message) {
      return res.status(400).json({ error: 'Subject and message are required.' });
    }
    const id = `sup_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO support_tickets (id, user_id, subject, message, status, created_at)
      VALUES (?, ?, ?, ?, 'OPEN', ?)
    `).run(id, req.user.id, String(subject).trim(), String(message).trim(), now);
    res.status(201).json({ id, subject, message, status: 'OPEN', createdAt: now });
  });

  // Ticket Reservation & Simulated Issuance (Prototype Only)
  app.post('/api/tickets/reserve', auth, (req, res) => {
    const { drawId, quantity } = req.body || {};
    const targetDraw = drawId
      ? db.prepare('SELECT id FROM draws WHERE id = ?').get(drawId)
      : getActiveDraw(db);
    if (!targetDraw) {
      return res.status(404).json({ error: 'Active draw not found.' });
    }
    try {
      const result = createAtomicReservation(db, {
        user: req.user,
        drawId: targetDraw.id,
        quantity: Number(quantity || 1),
        ipAddress: req.ip
      });
      realtime.broadcastCounter(result.counter);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/tickets/confirm-simulated', auth, (req, res) => {
    const { reservationId, simulatedAcknowledgement } = req.body || {};
    if (simulatedAcknowledgement !== true) {
      return res.status(400).json({
        error: 'Explicit prototype acknowledgement is required. Real-money payments are disabled.'
      });
    }
    try {
      const result = confirmSimulatedReservation(db, {
        user: req.user,
        reservationId,
        ipAddress: req.ip
      });
      realtime.broadcastCounter(result.counter);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/tickets/release', auth, (req, res) => {
    const { reservationId } = req.body || {};
    try {
      const result = releaseReservation(db, {
        user: req.user,
        reservationId,
        ipAddress: req.ip
      });
      realtime.broadcastCounter(result.counter);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Hard-disabled Real-Money Safeguard Endpoints
  app.post('/api/payments/live-checkout', auth, (_req, res) => {
    res.status(403).json({
      code: 'PROTOTYPE_LEGAL_SAFEGUARD',
      error:
        'Real-money payments and live ticket issuance are disabled until applicable Sri Lankan legal authorizations and payment-provider approvals are obtained.'
    });
  });

  app.post('/api/prizes/claim', auth, (_req, res) => {
    res.status(403).json({
      code: 'PROTOTYPE_LEGAL_SAFEGUARD',
      error: 'Real-money prize claims are disabled in legal-review prototype mode.'
    });
  });

  // Admin Dashboard Endpoints (Strict RBAC + Immutable Audit Trail)
  app.get('/api/admin/analytics', auth, requirePermission(db, 'VIEW_ANALYTICS'), (_req, res) => {
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC').all();
    const activeDraw = getActiveDraw(db);
    const totalUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'CUSTOMER'").get().cnt;
    const pendingKyc = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE kyc_status = 'PENDING_REVIEW'").get().cnt;
    const simulatedVolume = db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE status = 'SIMULATED_SUCCESS'")
      .get().total;
    const activeReservations = db
      .prepare("SELECT COUNT(*) AS cnt FROM reservations WHERE status = 'PENDING_SIMULATED'")
      .get().cnt;
    const auditCount = db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt;

    res.json({
      activeDraw: activeDraw ? buildDrawCounterSnapshot(activeDraw) : null,
      draws: draws.map(buildDrawCounterSnapshot),
      metrics: {
        totalCustomers: totalUsers,
        pendingKycCount: pendingKyc,
        simulatedSalesValueLkr: simulatedVolume,
        activeUnpaidReservationsCount: activeReservations,
        immutableAuditCount: auditCount
      }
    });
  });

  app.get('/api/admin/draws', auth, requirePermission(db, 'MANAGE_DRAWS'), (_req, res) => {
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC, created_at DESC').all();
    res.json({ draws: draws.map(buildDrawCounterSnapshot) });
  });

  app.post('/api/admin/draws', auth, requirePermission(db, 'MANAGE_DRAWS'), (req, res) => {
    const { drawCode, title, drawDate, drawTime, ticketPrice = 40, totalCapacity = 500000, status = 'UPCOMING' } = req.body || {};
    if (!drawCode || !title || !drawDate || !drawTime) {
      return res.status(400).json({ error: 'drawCode, title, drawDate, and drawTime are required.' });
    }
    const validStatuses = ['UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid draw status label.' });
    }
    const id = `draw_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    try {
      db.prepare(`
        INSERT INTO draws (id, draw_code, title, draw_date, draw_time, ticket_price, total_capacity, confirmed_issued_count, reserved_count, status, is_demo, last_updated_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1, ?, ?)
      `).run(id, String(drawCode).trim(), String(title).trim(), drawDate, drawTime, Number(ticketPrice), Number(totalCapacity), status, now, now);

      recordAuditLog(db, {
        actor: req.user,
        action: 'DRAW_CREATED',
        entityType: 'DRAW',
        entityId: id,
        details: { drawCode, totalCapacity, status },
        ipAddress: req.ip
      });

      const created = db.prepare('SELECT * FROM draws WHERE id = ?').get(id);
      res.status(201).json({ draw: buildDrawCounterSnapshot(created) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/api/admin/draws/:id/status', auth, requirePermission(db, 'MANAGE_DRAWS'), (req, res) => {
    const { status } = req.body || {};
    const validStatuses = ['UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Status must be one of: UPCOMING, OPEN, LIMITED, SOLD OUT, CLOSED, COMPLETED.' });
    }
    const draw = db.prepare('SELECT * FROM draws WHERE id = ?').get(req.params.id);
    if (!draw) return res.status(404).json({ error: 'Draw not found.' });

    const now = new Date().toISOString();
    db.prepare('UPDATE draws SET status = ?, last_updated_at = ? WHERE id = ?').run(status, now, draw.id);
    recordAuditLog(db, {
      actor: req.user,
      action: 'DRAW_STATUS_CHANGED',
      entityType: 'DRAW',
      entityId: draw.id,
      details: { drawCode: draw.draw_code, previousStatus: draw.status, newStatus: status },
      ipAddress: req.ip
    });

    const updated = db.prepare('SELECT * FROM draws WHERE id = ?').get(draw.id);
    const snapshot = buildDrawCounterSnapshot(updated);
    realtime.broadcastCounter(snapshot);
    res.json({ draw: snapshot });
  });

  app.get('/api/admin/tickets', auth, requirePermission(db, 'MANAGE_TICKETS'), (req, res) => {
    const search = String(req.query.q || '').trim().toUpperCase();
    const status = String(req.query.status || '').trim();
    const rows = db
      .prepare(`
        SELECT t.*, d.draw_code, u.email AS user_email, u.full_name AS user_name
        FROM tickets t
        JOIN draws d ON d.id = t.draw_id
        JOIN users u ON u.id = t.user_id
        WHERE (? = '' OR t.ticket_code LIKE ? OR t.id LIKE ? OR u.email LIKE ?)
          AND (? = '' OR t.status = ?)
        ORDER BY t.created_at DESC
        LIMIT 100
      `)
      .all(search, `%${search}%`, `%${search}%`, `%${search.toLowerCase()}%`, status, status);

    const reservations = db
      .prepare(`
        SELECT r.*, d.draw_code, u.email AS user_email
        FROM reservations r
        JOIN draws d ON d.id = r.draw_id
        JOIN users u ON u.id = r.user_id
        ORDER BY r.created_at DESC
        LIMIT 50
      `)
      .all();

    res.json({ tickets: rows, reservations });
  });

  app.get('/api/admin/users', auth, requirePermission(db, 'MANAGE_USERS'), (_req, res) => {
    const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
    res.json({ users: users.map(sanitizeUser) });
  });

  app.patch('/api/admin/users/:id/kyc', auth, requirePermission(db, 'MANAGE_USERS'), (req, res) => {
    const { kycStatus } = req.body || {};
    if (!['UNVERIFIED', 'PENDING_REVIEW', 'VERIFIED_DEMO'].includes(kycStatus)) {
      return res.status(400).json({ error: 'Invalid KYC status.' });
    }
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    db.prepare('UPDATE users SET kyc_status = ? WHERE id = ?').run(kycStatus, target.id);
    recordAuditLog(db, {
      actor: req.user,
      action: 'USER_KYC_UPDATED',
      entityType: 'USER',
      entityId: target.id,
      details: { previous: target.kyc_status, next: kycStatus },
      ipAddress: req.ip
    });
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(target.id);
    res.json({ user: sanitizeUser(updated) });
  });

  app.get('/api/admin/payments', auth, requirePermission(db, 'MONITOR_PAYMENTS'), (_req, res) => {
    const txs = db
      .prepare(`
        SELECT tx.*, d.draw_code, u.email AS user_email
        FROM transactions tx
        JOIN draws d ON d.id = tx.draw_id
        JOIN users u ON u.id = tx.user_id
        ORDER BY tx.created_at DESC
        LIMIT 100
      `)
      .all();
    res.json({
      gatewayStatus: 'DISABLED_PENDING_REGULATORY_APPROVAL',
      transactions: txs
    });
  });

  app.get('/api/admin/prizes', auth, requirePermission(db, 'MANAGE_PRIZES'), (_req, res) => {
    const prizes = db
      .prepare(`
        SELECT p.*, d.draw_code
        FROM prizes p
        JOIN draws d ON d.id = p.draw_id
        ORDER BY d.draw_date DESC, CASE p.tier WHEN 'FIRST' THEN 1 WHEN 'SECOND' THEN 2 ELSE 3 END
      `)
      .all();
    res.json({ prizes });
  });

  app.patch('/api/admin/prizes/:id', auth, requirePermission(db, 'MANAGE_PRIZES'), (req, res) => {
    const { title, subtitle, description, displayValue, approvalStatus } = req.body || {};
    const prize = db.prepare('SELECT * FROM prizes WHERE id = ?').get(req.params.id);
    if (!prize) return res.status(404).json({ error: 'Prize not found.' });

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE prizes
      SET title = COALESCE(?, title),
          subtitle = COALESCE(?, subtitle),
          description = COALESCE(?, description),
          display_value = COALESCE(?, display_value),
          approval_status = COALESCE(?, approval_status),
          updated_at = ?
      WHERE id = ?
    `).run(title || null, subtitle || null, description || null, displayValue || null, approvalStatus || null, now, prize.id);

    recordAuditLog(db, {
      actor: req.user,
      action: 'PRIZE_METADATA_UPDATED',
      entityType: 'PRIZE',
      entityId: prize.id,
      details: { tier: prize.tier, title: title || prize.title, approvalStatus: approvalStatus || prize.approval_status },
      ipAddress: req.ip
    });

    const updated = db.prepare('SELECT * FROM prizes WHERE id = ?').get(prize.id);
    res.json({ prize: updated });
  });

  app.post('/api/admin/results', auth, requirePermission(db, 'PUBLISH_RESULTS'), (req, res) => {
    const { drawId, firstTicketCode, secondTicketCode, thirdTicketCode } = req.body || {};
    const codes = [firstTicketCode, secondTicketCode, thirdTicketCode].map((c) => String(c || '').trim().toUpperCase());
    if (codes.some((c) => !/^[A-Z0-9]{6}$/.test(c))) {
      return res.status(400).json({ error: 'All three winning ticket codes must be exactly 6 alphanumeric characters.' });
    }
    if (new Set(codes).size !== 3) {
      return res.status(400).json({ error: 'Winning ticket codes for 1st, 2nd, and 3rd prize must be distinct.' });
    }
    const draw = db.prepare('SELECT * FROM draws WHERE id = ?').get(drawId);
    if (!draw) return res.status(404).json({ error: 'Draw not found.' });
    if (!['CLOSED', 'COMPLETED'].includes(draw.status)) {
      return res.status(400).json({ error: 'Results can only be published after draw status is CLOSED or COMPLETED.' });
    }

    const now = new Date().toISOString();
    const id = `res_${crypto.randomUUID().slice(0, 10)}`;
    db.prepare(`
      INSERT INTO draw_results (id, draw_id, first_ticket_code, second_ticket_code, third_ticket_code, verification_status, published_at, verified_by, is_demo)
      VALUES (?, ?, ?, ?, ?, 'VERIFIED_DEMO', ?, ?, 1)
      ON CONFLICT(draw_id) DO UPDATE SET
        first_ticket_code = excluded.first_ticket_code,
        second_ticket_code = excluded.second_ticket_code,
        third_ticket_code = excluded.third_ticket_code,
        published_at = excluded.published_at,
        verified_by = excluded.verified_by
    `).run(id, draw.id, codes[0], codes[1], codes[2], now, `${req.user.full_name} (${req.user.role})`, );

    db.prepare("UPDATE draws SET status = 'COMPLETED', last_updated_at = ? WHERE id = ?").run(now, draw.id);

    recordAuditLog(db, {
      actor: req.user,
      action: 'DRAW_RESULTS_PUBLISHED_DEMO',
      entityType: 'DRAW_RESULT',
      entityId: draw.id,
      details: { drawCode: draw.draw_code, winners: codes, verificationStatus: 'VERIFIED_DEMO' },
      ipAddress: req.ip
    });

    res.status(201).json({ ok: true, drawId: draw.id, winners: codes, verificationStatus: 'VERIFIED_DEMO', publishedAt: now });
  });

  app.get('/api/admin/reports/inventory', auth, requirePermission(db, 'VIEW_REPORTS'), (req, res) => {
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC').all().map(buildDrawCounterSnapshot);
    if (req.query.format === 'csv') {
      const header = 'DrawCode,DrawDate,Status,TotalCapacity,ConfirmedIssued,TicketsRemaining,UnpaidReservations,PercentageSold,LastUpdatedAt\n';
      const lines = draws
        .map(
          (d) =>
            `${d.drawCode},${d.drawDate},${d.status},${d.totalCapacity},${d.ticketsSold},${d.ticketsRemaining},${d.unpaidReservations},${d.percentageSoldFormatted},${d.lastUpdatedAt}`
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="luckora-inventory-report.csv"');
      return res.send(header + lines);
    }
    res.json({ generatedAt: new Date().toISOString(), draws });
  });

  app.get('/api/admin/audit-logs', auth, requirePermission(db, 'VIEW_AUDIT_LOGS'), (_req, res) => {
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all();
    res.json({
      immutableEnforced: true,
      logs: logs.map((l) => ({
        ...l,
        details: JSON.parse(l.details_json || '{}')
      }))
    });
  });

  app.get('/api/admin/security', auth, requirePermission(db, 'MANAGE_SECURITY'), (_req, res) => {
    const settings = db.prepare('SELECT * FROM security_settings ORDER BY key ASC').all();
    res.json({ settings });
  });

  app.patch('/api/admin/security/:key', auth, requirePermission(db, 'MANAGE_SECURITY'), (req, res) => {
    const setting = db.prepare('SELECT * FROM security_settings WHERE key = ?').get(req.params.key);
    if (!setting) return res.status(404).json({ error: 'Setting not found.' });
    if (setting.locked_by_prototype_policy) {
      return res.status(403).json({
        error: 'This safeguard is locked ON until Sri Lankan statutory licensing and acquirer approvals are verified.'
      });
    }
    const { value } = req.body || {};
    const now = new Date().toISOString();
    db.prepare('UPDATE security_settings SET value = ?, updated_at = ? WHERE key = ?').run(String(value), now, setting.key);
    recordAuditLog(db, {
      actor: req.user,
      action: 'SECURITY_SETTING_UPDATED',
      entityType: 'SECURITY',
      entityId: setting.key,
      details: { previous: setting.value, next: String(value) },
      ipAddress: req.ip
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/roles', auth, requirePermission(db, 'MANAGE_ROLES'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM role_permissions ORDER BY role, permission').all();
    res.json({ permissions: rows });
  });

  app.patch('/api/admin/roles', auth, requirePermission(db, 'MANAGE_ROLES'), (req, res) => {
    const { role, permission, allowed } = req.body || {};
    if (role === 'SUPER_ADMIN') {
      return res.status(400).json({ error: 'SUPER_ADMIN permissions cannot be revoked.' });
    }
    db.prepare('UPDATE role_permissions SET allowed = ? WHERE role = ? AND permission = ?').run(allowed ? 1 : 0, role, permission);
    recordAuditLog(db, {
      actor: req.user,
      action: 'RBAC_PERMISSION_UPDATED',
      entityType: 'RBAC',
      entityId: `${role}:${permission}`,
      details: { role, permission, allowed: Boolean(allowed) },
      ipAddress: req.ip
    });
    res.json({ ok: true });
  });

  // Serve built frontend in production / unified mode
  const webDistDir = path.join(__dirname, '..', '..', 'web', 'dist');
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  return app;
}
