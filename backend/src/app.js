import express from 'express';
import cors from 'cors';
import compression from 'compression';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { hashPassword, verifyPassword, createDatabaseBackup } from './db.js';
import {
  signToken,
  requireAuth,
  requirePermission,
  recordAuditLog,
  createRateLimiter,
  isValidEmail,
  isValidPhone,
  isStrongPassword
} from './auth.js';
import {
  buildDrawCounterSnapshot,
  getActiveDraw,
  createAtomicReservation,
  confirmSimulatedReservation,
  releaseReservation,
  releaseExpiredReservations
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
    emailVerified: Boolean(safe.email_verified_at),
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

function parsePagination(query, defaultLimit = 20, maxLimit = 100) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(String(query.limit || String(defaultLimit)), 10) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function emailDeliveryIsConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.LUCKORA_EMAIL_FROM && process.env.LUCKORA_PUBLIC_URL);
}

function createAuthActionToken(db, userId, purpose, ttlMs) {
  const now = new Date();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  db.prepare(`
    UPDATE auth_action_tokens SET used_at = ?
    WHERE user_id = ? AND purpose = ? AND used_at IS NULL
  `).run(now.toISOString(), userId, purpose);
  db.prepare(`
    INSERT INTO auth_action_tokens (token_hash, user_id, purpose, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(tokenHash, userId, purpose, new Date(now.getTime() + ttlMs).toISOString(), now.toISOString());
  return rawToken;
}

async function sendAuthEmail({ to, subject, text, html }) {
  if (!emailDeliveryIsConfigured()) throw new Error('AUTH_EMAIL_NOT_CONFIGURED');
  let publicUrl;
  try {
    publicUrl = new URL(process.env.LUCKORA_PUBLIC_URL);
  } catch {
    throw new Error('AUTH_EMAIL_NOT_CONFIGURED');
  }
  if (process.env.NODE_ENV === 'production' && publicUrl.protocol !== 'https:') {
    throw new Error('AUTH_EMAIL_NOT_CONFIGURED');
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: process.env.LUCKORA_EMAIL_FROM,
      to: [to],
      subject,
      text,
      html
    })
  });
  if (!response.ok) throw new Error('AUTH_EMAIL_DELIVERY_FAILED');
}

function buildAuthActionUrl(queryKey, token) {
  const url = new URL('/profile', process.env.LUCKORA_PUBLIC_URL);
  url.searchParams.set(queryKey, token);
  return url.toString();
}

async function sendVerificationEmail(email, token) {
  const url = buildAuthActionUrl('verifyEmail', token);
  await sendAuthEmail({
    to: email,
    subject: 'Verify your LUCKORA email',
    text: `Verify your LUCKORA email within one hour: ${url}`,
    html: `<p>Verify your LUCKORA email within one hour:</p><p><a href="${url}">Verify email</a></p>`
  });
}

async function sendPasswordResetEmail(email, token) {
  const url = buildAuthActionUrl('resetPassword', token);
  await sendAuthEmail({
    to: email,
    subject: 'Reset your LUCKORA password',
    text: `Reset your LUCKORA password within 30 minutes: ${url}`,
    html: `<p>Reset your LUCKORA password within 30 minutes:</p><p><a href="${url}">Reset password</a></p>`
  });
}

function sendAuthSession(req, res, token, user, status = 200) {
  if (req.body?.webSession === true) {
    res.cookie('luckora_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 24 * 60 * 60_000
    });
    return res.status(status).json({ token: 'cookie-session', user: sanitizeUser(user) });
  }
  return res.status(status).json({ token, user: sanitizeUser(user) });
}

function buildCorsMiddleware() {
  const raw = process.env.ALLOWED_ORIGINS || '';
  const allowList = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return cors({
    origin(origin, callback) {
      // Allow non-browser / mobile native / same-origin requests without Origin header
      if (!origin) return callback(null, true);
      if (allowList.length > 0) {
        if (allowList.includes(origin)) return callback(null, true);
        return callback(new Error('Origin not permitted by CORS policy'));
      }
      // In non-production without explicit ALLOWED_ORIGINS, allow local dev origins cleanly
      if (process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      return callback(new Error('CORS origin allowlist is required in production'));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    maxAge: 600
  });
}

function isSameOriginRequest(req) {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;

  try {
    const originUrl = new URL(origin);
    return originUrl.protocol === `${req.protocol}:` && originUrl.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function createApp(db, realtime) {
  const app = express();
  const productionPrelaunch = process.env.NODE_ENV === 'production';
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers + CSP
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' ws: wss: https:; frame-ancestors 'none'; base-uri 'self'"
    );
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path.startsWith('/api/account') || req.path.startsWith('/api/admin') || req.path.startsWith('/api/auth')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  const corsMiddleware = buildCorsMiddleware();
  app.use((req, res, next) => {
    // Same-origin requests do not need CORS headers, and must keep working even
    // when a production cross-origin allowlist has not been configured yet.
    if (isSameOriginRequest(req)) return next();
    corsMiddleware(req, res, next);
  });
  app.use(
    compression({
      filter(req, res) {
        if (req.path === '/api/stream/counter') return false;
        return compression.filter(req, res);
      }
    })
  );
  app.use(express.json({ limit: '64kb' }));

  const auth = requireAuth(db);
  const authRateLimit = createRateLimiter({ windowMs: 15 * 60_000, max: 30, keyPrefix: 'auth' });
  const writeRateLimit = createRateLimiter({ windowMs: 60_000, max: 40, keyPrefix: 'write' });
  const verifyRateLimit = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'verify' });

  // Health & Legal Prototype Safeguards
  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1 AS ok').get();
      const activeDraw = productionPrelaunch ? null : getActiveDraw(db);
      res.json({
        status: 'OK',
        database: 'CONNECTED',
        uptimeSeconds: Math.floor(process.uptime()),
        brand: 'LUCKORA',
        mode: productionPrelaunch ? 'PRELAUNCH_ACCOUNT_SERVICES' : 'LEGAL_REVIEW_PROTOTYPE',
        safeguards: {
          drawsAvailable: !productionPrelaunch,
          realMoneyPaymentsEnabled: false,
          liveTicketIssuanceEnabled: false,
          realPrizeClaimsEnabled: false,
          disclaimer: productionPrelaunch
            ? 'Account services are available. Draws, ticket sales, ticket issuance, and prize claims are unavailable before licensing.'
            : 'Local development prototype. Draw, ticket, and result data are simulated.'
        },
        activeDraw: activeDraw ? buildDrawCounterSnapshot(activeDraw) : null,
        timestamp: new Date().toISOString()
      });
    } catch {
      res.status(503).json({ status: 'DEGRADED', database: 'UNAVAILABLE' });
    }
  });

  // Public Draw & Exact Counter Endpoints
  app.get('/api/draws/today', (_req, res) => {
    if (productionPrelaunch) {
      return res.json({
        drawAvailable: false,
        counter: null,
        prizes: [],
        message: 'Draws and prizes will be published after required approvals are in place.'
      });
    }
    const sweep = releaseExpiredReservations(db);
    for (const snap of sweep.updatedSnapshots) {
      realtime.broadcastCounter(snap);
    }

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
    if (productionPrelaunch) return res.json({ draws: [], drawAvailable: false });
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC, created_at DESC').all();
    res.json({
      draws: draws.map(buildDrawCounterSnapshot)
    });
  });

  app.get('/api/stream/counter', (_req, res) => {
    const activeDraw = productionPrelaunch ? null : getActiveDraw(db);
    const snapshot = activeDraw ? buildDrawCounterSnapshot(activeDraw) : null;
    realtime.addSseClient(res, snapshot);
  });

  // Public Verified Results (only VERIFIED_DEMO results, paginated)
  app.get('/api/results', (req, res) => {
    if (productionPrelaunch) {
      const { page, limit } = parsePagination(req.query, 20, 100);
      return res.json({
        results: [],
        pagination: { page, limit, total: 0, totalPages: 0 },
        disclaimer: 'Results will be published only after licensed draws take place.'
      });
    }
    const { page, limit, offset } = parsePagination(req.query, 20, 100);
    const total = db
      .prepare("SELECT COUNT(*) AS cnt FROM draw_results WHERE verification_status = 'VERIFIED_DEMO'")
      .get().cnt;

    const rows = db
      .prepare(`
        SELECT r.*, d.draw_code, d.title AS draw_title, d.draw_date, d.draw_time, d.total_capacity, d.confirmed_issued_count
        FROM draw_results r
        JOIN draws d ON d.id = r.draw_id
        WHERE r.verification_status = 'VERIFIED_DEMO'
        ORDER BY d.draw_date DESC, r.published_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(limit, offset);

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
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      disclaimer: 'All displayed results are simulated demonstration records and do not represent official lottery outcomes.'
    });
  });

  // QR & 6-Char Ticket Verification
  app.get('/api/tickets/verify/:code', verifyRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(404).json({ valid: false, message: 'Ticket verification will be available after licensed ticket issuance begins.' });
    }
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
    if (productionPrelaunch) return res.status(404).send('Ticket not found');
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
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(svg);
    } catch {
      res.status(500).send('QR generation failed');
    }
  });

  // Authentication
  app.post('/api/auth/register', authRateLimit, async (req, res) => {
    const { fullName, email, phone, password } = req.body || {};
    const cleanName = String(fullName || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    const rawPassword = String(password || '');
    const verificationRequired = process.env.NODE_ENV === 'production';

    if (verificationRequired && !emailDeliveryIsConfigured()) {
      return res.status(503).json({ error: 'Account email is not configured yet. Please try again later.' });
    }

    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    }
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!isValidPhone(cleanPhone)) {
      return res.status(400).json({ error: 'Please provide a valid phone number.' });
    }
    if (!isStrongPassword(rawPassword)) {
      return res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, full_name, email, phone, password_hash, email_verified_at, auth_version, role, kyc_status, language, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 'CUSTOMER', 'UNVERIFIED', 'en', ?)
    `).run(userId, cleanName, normalizedEmail, cleanPhone, hashPassword(rawPassword), verificationRequired ? null : now, now);

    db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, category, is_read, created_at)
      VALUES (?, ?, 'Welcome to LUCKORA', 'Your account is ready. Account features are available after your email is verified.', 'SYSTEM', 0, ?)
    `).run(`ntf_${crypto.randomUUID().slice(0, 12)}`, userId, now);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    recordAuditLog(db, {
      actor: user,
      action: 'CUSTOMER_REGISTERED',
      entityType: 'USER',
      entityId: userId,
      details: { email: normalizedEmail },
      ipAddress: req.ip
    });

    if (verificationRequired) {
      const rawToken = createAuthActionToken(db, userId, 'EMAIL_VERIFY', 60 * 60_000);
      try {
        await sendVerificationEmail(normalizedEmail, rawToken);
      } catch (err) {
        return res.status(503).json({
          error: err?.message === 'AUTH_EMAIL_NOT_CONFIGURED'
            ? 'Account email is not configured yet. Please try again later.'
            : 'We could not send the verification email. Please use the resend option and try again.'
        });
      }
      return res.status(201).json({
        requiresEmailVerification: true,
        message: 'Check your inbox for a verification link. It expires in one hour.'
      });
    }

    const token = signToken({ sub: user.id, role: user.role, email: user.email, ver: user.auth_version || 0 });
    return sendAuthSession(req, res, token, user, 201);
  });

  app.post('/api/auth/verify-email/resend', authRateLimit, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!emailDeliveryIsConfigured()) {
      return res.status(503).json({ error: 'Account email is not configured yet. Please try again later.' });
    }
    const user = isValidEmail(email)
      ? db.prepare('SELECT id, email, email_verified_at, is_active FROM users WHERE email = ?').get(email)
      : null;
    if (user && user.is_active && !user.email_verified_at) {
      const token = createAuthActionToken(db, user.id, 'EMAIL_VERIFY', 60 * 60_000);
      try {
        await sendVerificationEmail(user.email, token);
      } catch {
        return res.status(503).json({ error: 'We could not send the verification email. Please try again later.' });
      }
    }
    return res.status(202).json({ message: 'If that account needs verification, a new email is on its way.' });
  });

  app.post('/api/auth/verify-email', authRateLimit, (req, res) => {
    const rawToken = String(req.body?.token || '');
    if (rawToken.length < 32 || rawToken.length > 128) {
      return res.status(400).json({ error: 'This verification link is invalid or expired.' });
    }
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date().toISOString();
    const used = db.prepare(`
      UPDATE auth_action_tokens SET used_at = ?
      WHERE token_hash = ? AND purpose = 'EMAIL_VERIFY' AND used_at IS NULL AND expires_at > ?
    `).run(now, tokenHash, now);
    if (!used.changes) return res.status(400).json({ error: 'This verification link is invalid or expired.' });
    const action = db.prepare('SELECT user_id FROM auth_action_tokens WHERE token_hash = ?').get(tokenHash);
    const user = db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(action?.user_id);
    if (!user) return res.status(400).json({ error: 'This verification link is invalid or expired.' });
    db.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), auth_version = auth_version + 1 WHERE id = ?').run(now, user.id);
    const verifiedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    const token = signToken({ sub: verifiedUser.id, role: verifiedUser.role, email: verifiedUser.email, ver: verifiedUser.auth_version || 0 });
    return sendAuthSession(req, res, token, verifiedUser);
  });

  app.post('/api/auth/password-reset/request', authRateLimit, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!emailDeliveryIsConfigured()) {
      return res.status(503).json({ error: 'Account email is not configured yet. Please try again later.' });
    }
    const user = isValidEmail(email)
      ? db.prepare('SELECT id, email, email_verified_at, is_active FROM users WHERE email = ?').get(email)
      : null;
    if (user && user.is_active && user.email_verified_at) {
      const token = createAuthActionToken(db, user.id, 'PASSWORD_RESET', 30 * 60_000);
      try {
        await sendPasswordResetEmail(user.email, token);
      } catch {
        return res.status(503).json({ error: 'We could not send the password reset email. Please try again later.' });
      }
    }
    return res.status(202).json({ message: 'If that verified account exists, a reset link is on its way.' });
  });

  app.post('/api/auth/password-reset/confirm', authRateLimit, (req, res) => {
    const rawToken = String(req.body?.token || '');
    const password = String(req.body?.password || '');
    if (rawToken.length < 32 || rawToken.length > 128) {
      return res.status(400).json({ error: 'This reset link is invalid or expired.' });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    }
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date().toISOString();
    const used = db.prepare(`
      UPDATE auth_action_tokens SET used_at = ?
      WHERE token_hash = ? AND purpose = 'PASSWORD_RESET' AND used_at IS NULL AND expires_at > ?
    `).run(now, tokenHash, now);
    if (!used.changes) return res.status(400).json({ error: 'This reset link is invalid or expired.' });
    const action = db.prepare('SELECT user_id FROM auth_action_tokens WHERE token_hash = ?').get(tokenHash);
    const user = db.prepare('SELECT id FROM users WHERE id = ? AND is_active = 1').get(action?.user_id);
    if (!user) return res.status(400).json({ error: 'This reset link is invalid or expired.' });
    db.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1 WHERE id = ?')
      .run(hashPassword(password), user.id);
    db.prepare("UPDATE auth_action_tokens SET used_at = ? WHERE user_id = ? AND purpose = 'PASSWORD_RESET' AND used_at IS NULL")
      .run(now, user.id);
    return res.json({ message: 'Password updated. Please sign in with your new password.' });
  });

  app.post('/api/auth/login', authRateLimit, (req, res) => {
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
    if (process.env.NODE_ENV === 'production' && !user.email_verified_at) {
      return res.status(403).json({ error: 'Please verify your email before signing in.' });
    }
    const token = signToken({ sub: user.id, role: user.role, email: user.email, ver: user.auth_version || 0 });
    return sendAuthSession(req, res, token, user);
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie('luckora_session', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/'
    });
    return res.json({ ok: true });
  });

  // Customer Account Routes
  app.get('/api/account/me', auth, (req, res) => {
    res.json({ user: sanitizeUser(req.user) });
  });

  app.patch('/api/account/me', auth, (req, res) => {
    const { fullName, phone, language, privacyMarketing, privacyAnalytics } = req.body || {};
    const cleanName = fullName !== undefined ? String(fullName).trim() : null;
    const cleanPhone = phone !== undefined ? String(phone).trim() : null;
    if (cleanName !== null && (cleanName.length < 2 || cleanName.length > 80)) {
      return res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    }
    if (cleanPhone !== null && !isValidPhone(cleanPhone)) {
      return res.status(400).json({ error: 'Invalid phone format.' });
    }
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
      cleanName,
      cleanPhone,
      nextLang,
      typeof privacyMarketing === 'boolean' ? (privacyMarketing ? 1 : 0) : null,
      typeof privacyAnalytics === 'boolean' ? (privacyAnalytics ? 1 : 0) : null,
      req.user.id
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: sanitizeUser(updated) });
  });

  app.post('/api/account/kyc', auth, writeRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Identity verification will open only when an approved verification process is available.' });
    }
    const { documentNumber } = req.body || {};
    const raw = String(documentNumber || '').trim();
    if (raw.length < 6 || raw.length > 24 || !/^[A-Za-z0-9-]+$/.test(raw)) {
      return res.status(400).json({ error: 'Enter a valid NIC or Passport reference (6–24 alphanumeric chars).' });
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
    const { page, limit, offset } = parsePagination(req.query, 12, 50);
    const statusFilter = String(req.query.status || '').trim();
    const total = db
      .prepare(`SELECT COUNT(*) AS cnt FROM tickets WHERE user_id = ? AND (? = '' OR status = ?)`)
      .get(req.user.id, statusFilter, statusFilter).cnt;

    const tickets = db
      .prepare(`
        SELECT t.*, d.draw_code, d.draw_date, d.draw_time, d.title AS draw_title, d.status AS draw_status
        FROM tickets t
        JOIN draws d ON d.id = t.draw_id
        WHERE t.user_id = ? AND (? = '' OR t.status = ?)
        ORDER BY t.created_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(req.user.id, statusFilter, statusFilter, limit, offset);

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
      })),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  app.get('/api/account/transactions', auth, (req, res) => {
    const { page, limit, offset } = parsePagination(req.query, 15, 50);
    const total = db.prepare('SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ?').get(req.user.id).cnt;

    const rows = db
      .prepare(`
        SELECT tx.*, d.draw_code
        FROM transactions tx
        JOIN draws d ON d.id = tx.draw_id
        WHERE tx.user_id = ?
        ORDER BY tx.created_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(req.user.id, limit, offset);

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
      })),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  function buildWalletSnapshot(userId) {
    const totalEarnings = db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM earnings_ledger WHERE user_id = ? AND status = 'CREDITED_DEMO'")
      .get(userId).total;
    const settledWithdrawals = db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM withdrawals WHERE user_id = ? AND status = 'SIMULATED_SETTLED'")
      .get(userId).total;
    const pendingWithdrawals = db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM withdrawals WHERE user_id = ? AND status = 'SIMULATED_REQUESTED'")
      .get(userId).total;
    const availableBalance = Math.max(0, totalEarnings - settledWithdrawals - pendingWithdrawals);

    const earnings = db
      .prepare(`
        SELECT e.*, d.draw_code
        FROM earnings_ledger e
        LEFT JOIN draws d ON d.id = e.draw_id
        WHERE e.user_id = ?
        ORDER BY e.created_at DESC
        LIMIT 50
      `)
      .all(userId);

    const bankAccounts = db
      .prepare('SELECT * FROM bank_accounts WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
      .all(userId);

    const withdrawals = db
      .prepare(`
        SELECT w.*, b.bank_name, b.account_number_masked, b.branch_name
        FROM withdrawals w
        JOIN bank_accounts b ON b.id = w.bank_account_id
        WHERE w.user_id = ?
        ORDER BY w.created_at DESC
        LIMIT 50
      `)
      .all(userId);

    return {
      summary: {
        totalEarningsLkr: totalEarnings,
        withdrawnLkr: settledWithdrawals,
        pendingWithdrawalLkr: pendingWithdrawals,
        availableBalanceLkr: availableBalance,
        currency: 'LKR',
        isDemo: true,
        realPayoutsEnabled: false
      },
      earnings: earnings.map((e) => ({
        id: e.id,
        drawCode: e.draw_code || 'PROTOTYPE',
        ticketCode: e.ticket_code,
        tier: e.tier,
        amount: e.amount,
        currency: e.currency,
        status: e.status,
        description: e.description,
        createdAt: e.created_at
      })),
      bankAccounts: bankAccounts.map((b) => ({
        id: b.id,
        bankName: b.bank_name,
        accountHolderName: b.account_holder_name,
        accountNumberMasked: b.account_number_masked,
        accountNumberLast4: b.account_number_last4,
        branchName: b.branch_name,
        isDefault: Boolean(b.is_default),
        createdAt: b.created_at
      })),
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        bankAccountId: w.bank_account_id,
        bankName: w.bank_name,
        accountNumberMasked: w.account_number_masked,
        branchName: w.branch_name,
        amount: w.amount,
        currency: w.currency,
        withdrawalMode: w.withdrawal_mode,
        status: w.status,
        referenceCode: w.reference_code,
        note: w.note,
        isDemo: Boolean(w.is_demo),
        createdAt: w.created_at,
        processedAt: w.processed_at
      }))
    };
  }

  app.get('/api/account/wallet', auth, (req, res) => {
    res.json(buildWalletSnapshot(req.user.id));
  });

  app.post('/api/account/bank-accounts', auth, writeRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Bank details are not collected before an approved payout service is available.' });
    }
    const bankName = String(req.body?.bankName || '').trim();
    const accountHolderName = String(req.body?.accountHolderName || '').trim();
    const rawNumber = String(req.body?.accountNumber || '').replace(/[\s-]/g, '');
    const branchName = String(req.body?.branchName || '').trim();
    const isDefault = Boolean(req.body?.isDefault);

    if (bankName.length < 3 || bankName.length > 80) {
      return res.status(400).json({ error: 'Bank name must be between 3 and 80 characters.' });
    }
    if (accountHolderName.length < 2 || accountHolderName.length > 80) {
      return res.status(400).json({ error: 'Account holder name is required.' });
    }
    if (!/^\d{6,20}$/.test(rawNumber)) {
      return res.status(400).json({ error: 'Account number must be 6 to 20 digits.' });
    }
    if (branchName.length < 2 || branchName.length > 80) {
      return res.status(400).json({ error: 'Branch name is required.' });
    }

    const last4 = rawNumber.slice(-4);
    const masked = `**** **** ${last4}`;
    const id = `bnk_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const existingCount = db.prepare('SELECT COUNT(*) AS cnt FROM bank_accounts WHERE user_id = ?').get(req.user.id).cnt;
      const shouldBeDefault = isDefault || existingCount === 0 ? 1 : 0;
      if (shouldBeDefault) {
        db.prepare('UPDATE bank_accounts SET is_default = 0 WHERE user_id = ?').run(req.user.id);
      }
      db.prepare(`
        INSERT INTO bank_accounts (id, user_id, bank_name, account_holder_name, account_number_masked, account_number_last4, branch_name, is_default, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, req.user.id, bankName, accountHolderName, masked, last4, branchName, shouldBeDefault, now);

      recordAuditLog(db, {
        actor: req.user,
        action: 'BANK_ACCOUNT_ADDED_DEMO',
        entityType: 'BANK_ACCOUNT',
        entityId: id,
        details: { bankName, last4, branchName },
        ipAddress: req.ip
      });
      db.exec('COMMIT');
      res.status(201).json(buildWalletSnapshot(req.user.id));
    } catch {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Unable to save bank account.' });
    }
  });

  app.patch('/api/account/bank-accounts/:id/default', auth, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Bank account management is unavailable before an approved payout service is available.' });
    }
    const acct = db.prepare('SELECT * FROM bank_accounts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!acct) return res.status(404).json({ error: 'Bank account not found.' });

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE bank_accounts SET is_default = 0 WHERE user_id = ?').run(req.user.id);
      db.prepare('UPDATE bank_accounts SET is_default = 1 WHERE id = ?').run(acct.id);
      db.exec('COMMIT');
      res.json(buildWalletSnapshot(req.user.id));
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Unable to update default bank account.' });
    }
  });

  app.delete('/api/account/bank-accounts/:id', auth, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Bank account management is unavailable before an approved payout service is available.' });
    }
    const acct = db.prepare('SELECT * FROM bank_accounts WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!acct) return res.status(404).json({ error: 'Bank account not found.' });

    const linked = db.prepare('SELECT id FROM withdrawals WHERE bank_account_id = ? LIMIT 1').get(acct.id);
    if (linked) {
      return res.status(400).json({ error: 'Bank account has recorded withdrawal history and cannot be deleted for audit compliance.' });
    }
    db.prepare('DELETE FROM bank_accounts WHERE id = ?').run(acct.id);
    res.json(buildWalletSnapshot(req.user.id));
  });

  app.post('/api/account/withdrawals', auth, writeRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Withdrawals are unavailable before licensed prize claims and an approved payout service.' });
    }
    const { bankAccountId, amount, simulatedAcknowledgement } = req.body || {};
    const idempotencyKey = req.get('Idempotency-Key')?.trim() || null;
    const parsedAmount = Number(amount);

    if (simulatedAcknowledgement !== true) {
      return res.status(400).json({
        error: 'Explicit prototype acknowledgement is required. Real-money bank payouts are disabled.'
      });
    }
    if (!bankAccountId || typeof bankAccountId !== 'string') {
      return res.status(400).json({ error: 'Please select a destination bank account.' });
    }
    if (!Number.isInteger(parsedAmount) || parsedAmount < 500) {
      return res.status(400).json({ error: 'Minimum simulated withdrawal amount is Rs. 500 (whole rupees).' });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      if (idempotencyKey) {
        const prior = db
          .prepare('SELECT response_json FROM idempotency_keys WHERE key = ? AND user_id = ? AND endpoint = ?')
          .get(idempotencyKey, req.user.id, 'WITHDRAWAL');
        if (prior) {
          db.exec('COMMIT');
          return res.status(201).json({ ...JSON.parse(prior.response_json), idempotentReplay: true });
        }
      }

      const bank = db
        .prepare('SELECT * FROM bank_accounts WHERE id = ? AND user_id = ?')
        .get(bankAccountId, req.user.id);
      if (!bank) {
        throw new Error('Selected bank account not found.');
      }

      const totalEarnings = db
        .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM earnings_ledger WHERE user_id = ? AND status = 'CREDITED_DEMO'")
        .get(req.user.id).total;
      const usedWithdrawals = db
        .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM withdrawals WHERE user_id = ? AND status IN ('SIMULATED_REQUESTED', 'SIMULATED_SETTLED')")
        .get(req.user.id).total;
      const available = totalEarnings - usedWithdrawals;

      if (parsedAmount > available) {
        throw new Error(`Insufficient available simulated earnings. Available: Rs. ${available.toLocaleString()}`);
      }

      const id = `wdr_${crypto.randomUUID().slice(0, 10)}`;
      const refCode = `LK-WDR-${crypto.randomInt(100000, 999999)}`;
      const now = new Date().toISOString();
      const note = `Simulated withdrawal request to ${bank.bank_name} (${bank.account_number_masked}) — DEMO ONLY`;

      db.prepare(`
        INSERT INTO withdrawals (id, user_id, bank_account_id, amount, currency, withdrawal_mode, status, reference_code, note, is_demo, created_at)
        VALUES (?, ?, ?, ?, 'LKR', 'SIMULATED_BANK_TRANSFER', 'SIMULATED_REQUESTED', ?, ?, 1, ?)
      `).run(id, req.user.id, bank.id, parsedAmount, refCode, note, now);

      db.prepare(`
        INSERT INTO notifications (id, user_id, title, message, category, is_read, created_at)
        VALUES (?, ?, ?, ?, 'PAYOUT_DEMO', 0, ?)
      `).run(
        `ntf_${crypto.randomUUID().slice(0, 12)}`,
        req.user.id,
        `Simulated Withdrawal Requested (${refCode})`,
        `Rs. ${parsedAmount.toLocaleString()} queued for ${bank.bank_name} (${bank.account_number_masked}). Marked DEMO ONLY.`,
        now
      );

      recordAuditLog(db, {
        actor: req.user,
        action: 'WITHDRAWAL_REQUESTED_DEMO',
        entityType: 'WITHDRAWAL',
        entityId: id,
        details: { bankAccountId: bank.id, bankName: bank.bank_name, last4: bank.account_number_last4, amount: parsedAmount, refCode },
        ipAddress: req.ip
      });

      const snapshot = buildWalletSnapshot(req.user.id);
      const responsePayload = { ...snapshot, createdWithdrawalId: id, referenceCode: refCode };

      if (idempotencyKey) {
        db.prepare(`
          INSERT INTO idempotency_keys (key, user_id, endpoint, status_code, response_json, created_at)
          VALUES (?, ?, 'WITHDRAWAL', 201, ?, ?)
        `).run(idempotencyKey, req.user.id, JSON.stringify(responsePayload), now);
      }

      db.exec('COMMIT');
      res.status(201).json(responsePayload);
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/account/withdrawals/live-payout', auth, (_req, res) => {
    res.status(403).json({
      code: 'PROTOTYPE_LEGAL_SAFEGUARD',
      error: 'Real-money bank payouts are disabled until Sri Lankan regulatory and payment-acquirer approvals are obtained.'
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
      .prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(req.user.id);
    res.json({ tickets: rows });
  });

  app.post('/api/account/support', auth, writeRateLimit, (req, res) => {
    const cleanSubject = String(req.body?.subject || '').trim();
    const cleanMessage = String(req.body?.message || '').trim();
    if (cleanSubject.length < 3 || cleanSubject.length > 120) {
      return res.status(400).json({ error: 'Subject must be between 3 and 120 characters.' });
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
      return res.status(400).json({ error: 'Message must be between 10 and 2,000 characters.' });
    }
    const id = `sup_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO support_tickets (id, user_id, subject, message, status, created_at)
      VALUES (?, ?, ?, ?, 'OPEN', ?)
    `).run(id, req.user.id, cleanSubject, cleanMessage, now);
    res.status(201).json({ id, subject: cleanSubject, message: cleanMessage, status: 'OPEN', createdAt: now });
  });

  // Ticket Reservation & Simulated Issuance (Prototype Only + Idempotency Protected)
  app.post('/api/tickets/reserve', auth, writeRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Ticket reservations will open only after required approvals are in place.' });
    }
    const { drawId, quantity } = req.body || {};
    const idempotencyKey = req.get('Idempotency-Key')?.trim() || null;
    if (idempotencyKey && idempotencyKey.length > 100) {
      return res.status(400).json({ error: 'Invalid Idempotency-Key header.' });
    }

    const targetDraw = drawId
      ? db.prepare('SELECT id FROM draws WHERE id = ?').get(String(drawId))
      : getActiveDraw(db);
    if (!targetDraw) {
      return res.status(404).json({ error: 'Active draw not found.' });
    }
    try {
      const result = createAtomicReservation(db, {
        user: req.user,
        drawId: targetDraw.id,
        quantity: Number(quantity || 1),
        ipAddress: req.ip,
        idempotencyKey
      });
      if (!result.idempotentReplay) {
        realtime.broadcastCounter(result.counter);
      }
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/tickets/confirm-simulated', auth, writeRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Simulated ticket issuance is unavailable in production.' });
    }
    const { reservationId, simulatedAcknowledgement } = req.body || {};
    const idempotencyKey = req.get('Idempotency-Key')?.trim() || null;
    if (simulatedAcknowledgement !== true) {
      return res.status(400).json({
        error: 'Explicit prototype acknowledgement is required. Real-money payments are disabled.'
      });
    }
    if (!reservationId || typeof reservationId !== 'string') {
      return res.status(400).json({ error: 'Reservation ID is required.' });
    }
    try {
      const result = confirmSimulatedReservation(db, {
        user: req.user,
        reservationId,
        ipAddress: req.ip,
        idempotencyKey
      });
      if (!result.idempotentReplay) {
        realtime.broadcastCounter(result.counter);
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/tickets/release', auth, writeRateLimit, (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Ticket reservations are unavailable in production before licensing.' });
    }
    const { reservationId } = req.body || {};
    if (!reservationId || typeof reservationId !== 'string') {
      return res.status(400).json({ error: 'Reservation ID is required.' });
    }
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
    if (productionPrelaunch) {
      return res.json({
        activeDraw: null,
        draws: [],
        metrics: {
          totalCustomers: db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'CUSTOMER' AND is_active = 1").get().cnt,
          pendingKycCount: 0,
          simulatedSalesValueLkr: 0,
          activeUnpaidReservationsCount: 0,
          immutableAuditCount: db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt
        }
      });
    }
    const sweep = releaseExpiredReservations(db);
    for (const snap of sweep.updatedSnapshots) {
      realtime.broadcastCounter(snap);
    }

    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC, created_at DESC').all();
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
    if (productionPrelaunch) return res.json({ draws: [] });
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC, created_at DESC').all();
    res.json({ draws: draws.map(buildDrawCounterSnapshot) });
  });

  app.post('/api/admin/draws', auth, requirePermission(db, 'MANAGE_DRAWS'), (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Draw setup will open after required licences and approvals are in place.' });
    }
    const { drawCode, title, drawDate, drawTime, ticketPrice = 40, totalCapacity = 500000, status = 'UPCOMING' } = req.body || {};
    const cleanCode = String(drawCode || '').trim().toUpperCase();
    const cleanTitle = String(title || '').trim();
    const cleanDate = String(drawDate || '').trim();
    const cleanTime = String(drawTime || '').trim();
    const parsedPrice = Number(ticketPrice);
    const parsedCapacity = Number(totalCapacity);

    if (!cleanCode || !cleanTitle || !cleanDate || !cleanTime) {
      return res.status(400).json({ error: 'drawCode, title, drawDate, and drawTime are required.' });
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 10 || parsedPrice > 10000) {
      return res.status(400).json({ error: 'Ticket price must be an integer between Rs. 10 and Rs. 10,000.' });
    }
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 100 || parsedCapacity > 10_000_000) {
      return res.status(400).json({ error: 'Total capacity must be an integer between 100 and 10,000,000.' });
    }
    const validStatuses = ['UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid draw status label.' });
    }

    const existingCode = db.prepare('SELECT id FROM draws WHERE draw_code = ?').get(cleanCode);
    if (existingCode) {
      return res.status(409).json({ error: `Draw code ${cleanCode} already exists.` });
    }

    const id = `draw_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO draws (id, draw_code, title, draw_date, draw_time, ticket_price, total_capacity, confirmed_issued_count, reserved_count, status, is_demo, last_updated_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1, ?, ?)
      `).run(id, cleanCode, cleanTitle, cleanDate, cleanTime, parsedPrice, parsedCapacity, status, now, now);

      const insertPrize = db.prepare(`
        INSERT INTO prizes (id, draw_id, tier, tier_label, title, subtitle, description, display_value, approval_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_LEGAL_APPROVAL', ?)
      `);
      insertPrize.run(`prz_${crypto.randomUUID().slice(0, 8)}`, id, 'FIRST', 'FIRST PRIZE', 'Grand Prize', 'Primary Draw Match', 'Pending Sri Lankan statutory licensing & prize valuation approval.', 'Pending Legal Approval (Simulated Tier I)', now);
      insertPrize.run(`prz_${crypto.randomUUID().slice(0, 8)}`, id, 'SECOND', 'SECOND PRIZE', 'Special Prize', 'Secondary Draw Match', 'Pending regulatory sign-off before publication.', 'Pending Legal Approval (Simulated Tier II)', now);
      insertPrize.run(`prz_${crypto.randomUUID().slice(0, 8)}`, id, 'THIRD', 'THIRD PRIZE', 'Third Prize', 'Tertiary Draw Match', 'Pending regulatory sign-off before publication.', 'Pending Legal Approval (Simulated Tier III)', now);

      recordAuditLog(db, {
        actor: req.user,
        action: 'DRAW_CREATED',
        entityType: 'DRAW',
        entityId: id,
        details: { drawCode: cleanCode, totalCapacity: parsedCapacity, ticketPrice: parsedPrice, status },
        ipAddress: req.ip
      });
      db.exec('COMMIT');

      const created = db.prepare('SELECT * FROM draws WHERE id = ?').get(id);
      res.status(201).json({ draw: buildDrawCounterSnapshot(created) });
    } catch {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Unable to create draw with the supplied parameters.' });
    }
  });

  app.patch('/api/admin/draws/:id/status', auth, requirePermission(db, 'MANAGE_DRAWS'), (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Draw operations are unavailable before required licensing.' });
    }
    const { status } = req.body || {};
    const validStatuses = ['UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Status must be one of: UPCOMING, OPEN, LIMITED, SOLD OUT, CLOSED, COMPLETED.' });
    }
    const draw = db.prepare('SELECT * FROM draws WHERE id = ?').get(req.params.id);
    if (!draw) return res.status(404).json({ error: 'Draw not found.' });

    if (draw.status === 'COMPLETED' && status !== 'COMPLETED') {
      return res.status(400).json({ error: 'Completed draws cannot be reopened to protect result integrity.' });
    }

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
    const { page, limit, offset } = parsePagination(req.query, 25, 100);
    if (productionPrelaunch) {
      return res.json({
        tickets: [],
        reservations: [],
        pagination: { page, limit, total: 0, totalPages: 0 }
      });
    }
    const search = String(req.query.q || '').trim().toUpperCase();
    const status = String(req.query.status || '').trim();

    const total = db
      .prepare(`
        SELECT COUNT(*) AS cnt
        FROM tickets t
        JOIN users u ON u.id = t.user_id
        WHERE (? = '' OR t.ticket_code LIKE ? OR t.id LIKE ? OR u.email LIKE ?)
          AND (? = '' OR t.status = ?)
      `)
      .get(search, `%${search}%`, `%${search}%`, `%${search.toLowerCase()}%`, status, status).cnt;

    const rows = db
      .prepare(`
        SELECT t.*, d.draw_code, u.email AS user_email, u.full_name AS user_name
        FROM tickets t
        JOIN draws d ON d.id = t.draw_id
        JOIN users u ON u.id = t.user_id
        WHERE (? = '' OR t.ticket_code LIKE ? OR t.id LIKE ? OR u.email LIKE ?)
          AND (? = '' OR t.status = ?)
        ORDER BY t.created_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(search, `%${search}%`, `%${search}%`, `%${search.toLowerCase()}%`, status, status, limit, offset);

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

    res.json({
      tickets: rows,
      reservations,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  app.get('/api/admin/users', auth, requirePermission(db, 'MANAGE_USERS'), (_req, res) => {
    const users = productionPrelaunch
      ? db.prepare(`SELECT * FROM users WHERE is_active = 1 AND id NOT IN ('usr_customer_demo', 'usr_super_admin', 'usr_draw_operator', 'usr_finance_auditor') ORDER BY created_at DESC LIMIT 200`).all()
      : db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 200').all();
    res.json({ users: users.map(sanitizeUser) });
  });

  app.get('/api/admin/support', auth, requirePermission(db, 'MANAGE_SUPPORT'), (req, res) => {
    const { page, limit, offset } = parsePagination(req.query, 25, 100);
    const status = String(req.query.status || '').trim();
    const total = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM support_tickets s JOIN users u ON u.id = s.user_id
      WHERE u.is_active = 1 AND (? = '' OR s.status = ?)
    `).get(status, status).cnt;
    const tickets = db.prepare(`
      SELECT s.id, s.user_id, s.subject, s.message, s.status, s.created_at,
             u.email AS user_email, u.full_name AS user_name
      FROM support_tickets s JOIN users u ON u.id = s.user_id
      WHERE u.is_active = 1 AND (? = '' OR s.status = ?)
      ORDER BY CASE s.status WHEN 'OPEN' THEN 0 WHEN 'IN_REVIEW' THEN 1 ELSE 2 END,
               s.created_at DESC
      LIMIT ? OFFSET ?
    `).all(status, status, limit, offset);
    res.json({ tickets, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  });

  app.patch('/api/admin/support/:id', auth, requirePermission(db, 'MANAGE_SUPPORT'), writeRateLimit, (req, res) => {
    const status = String(req.body?.status || '').trim();
    if (!['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(status)) {
      return res.status(400).json({ error: 'Status must be OPEN, IN_REVIEW, or RESOLVED.' });
    }
    const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(req.params.id);
    if (!ticket) return res.status(404).json({ error: 'Support request not found.' });
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE support_tickets SET status = ? WHERE id = ?').run(status, ticket.id);
      recordAuditLog(db, {
        actor: req.user,
        action: 'SUPPORT_REQUEST_STATUS_UPDATED',
        entityType: 'SUPPORT_TICKET',
        entityId: ticket.id,
        details: { previous: ticket.status, next: status },
        ipAddress: req.ip
      });
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: 'Unable to update support request.' });
    }
    const updated = db.prepare(`
      SELECT s.id, s.user_id, s.subject, s.message, s.status, s.created_at,
             u.email AS user_email, u.full_name AS user_name
      FROM support_tickets s JOIN users u ON u.id = s.user_id WHERE s.id = ?
    `).get(ticket.id);
    res.json({ ticket: updated });
  });

  app.patch('/api/admin/users/:id/kyc', auth, requirePermission(db, 'MANAGE_USERS'), (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Identity checks will open with an approved verification process.' });
    }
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

  app.get('/api/admin/payments', auth, requirePermission(db, 'MONITOR_PAYMENTS'), (req, res) => {
    const { page, limit, offset } = parsePagination(req.query, 25, 100);
    if (productionPrelaunch) {
      return res.json({
        gatewayStatus: 'NOT_AVAILABLE_BEFORE_LICENSING',
        transactions: [],
        pagination: { page, limit, total: 0, totalPages: 0 }
      });
    }
    const total = db.prepare('SELECT COUNT(*) AS cnt FROM transactions').get().cnt;

    const txs = db
      .prepare(`
        SELECT tx.*, d.draw_code, u.email AS user_email
        FROM transactions tx
        JOIN draws d ON d.id = tx.draw_id
        JOIN users u ON u.id = tx.user_id
        ORDER BY tx.created_at DESC
        LIMIT ? OFFSET ?
      `)
      .all(limit, offset);
    res.json({
      gatewayStatus: 'DISABLED_PENDING_REGULATORY_APPROVAL',
      transactions: txs,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
  });

  app.get('/api/admin/withdrawals', auth, requirePermission(db, 'MONITOR_PAYMENTS'), (_req, res) => {
    if (productionPrelaunch) return res.json({ withdrawals: [] });
    const rows = db
      .prepare(`
        SELECT w.*, u.email AS user_email, u.full_name AS user_name, b.bank_name, b.account_number_masked, b.branch_name
        FROM withdrawals w
        JOIN users u ON u.id = w.user_id
        JOIN bank_accounts b ON b.id = w.bank_account_id
        ORDER BY w.created_at DESC
        LIMIT 100
      `)
      .all();
    res.json({ withdrawals: rows });
  });

  app.patch('/api/admin/withdrawals/:id', auth, requirePermission(db, 'MONITOR_PAYMENTS'), (req, res) => {
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Payout operations are unavailable before licensing and payment approval.' });
    }
    const { status } = req.body || {};
    if (!['SIMULATED_SETTLED', 'CANCELLED_DEMO'].includes(status)) {
      return res.status(400).json({ error: 'Status must be SIMULATED_SETTLED or CANCELLED_DEMO.' });
    }
    const row = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Withdrawal record not found.' });
    if (row.status !== 'SIMULATED_REQUESTED') {
      return res.status(400).json({ error: `Cannot update withdrawal from status ${row.status}.` });
    }
    const now = new Date().toISOString();
    db.prepare('UPDATE withdrawals SET status = ?, processed_at = ? WHERE id = ?').run(status, now, row.id);
    recordAuditLog(db, {
      actor: req.user,
      action: 'WITHDRAWAL_STATUS_UPDATED_DEMO',
      entityType: 'WITHDRAWAL',
      entityId: row.id,
      details: { referenceCode: row.reference_code, previous: row.status, next: status, amount: row.amount },
      ipAddress: req.ip
    });
    res.json({ ok: true, id: row.id, status, processedAt: now });
  });

  app.get('/api/admin/prizes', auth, requirePermission(db, 'MANAGE_PRIZES'), (_req, res) => {
    if (productionPrelaunch) return res.json({ prizes: [] });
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
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Prize setup will open after required licences and approvals are in place.' });
    }
    const { title, subtitle, description, displayValue, approvalStatus } = req.body || {};
    const validApproval = ['PENDING_LEGAL_APPROVAL', 'APPROVED_DEMO', 'DRAFT_CONCEPT'];
    if (approvalStatus !== undefined && !validApproval.includes(approvalStatus)) {
      return res.status(400).json({ error: 'Invalid prize approval status.' });
    }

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
    `).run(
      title ? String(title).trim() : null,
      subtitle ? String(subtitle).trim() : null,
      description ? String(description).trim() : null,
      displayValue ? String(displayValue).trim() : null,
      approvalStatus || null,
      now,
      prize.id
    );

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
    if (productionPrelaunch) {
      return res.status(403).json({ error: 'Results cannot be published before licensed draws take place.' });
    }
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
    `).run(id, draw.id, codes[0], codes[1], codes[2], now, `${req.user.full_name} (${req.user.role})`);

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
    if (productionPrelaunch) {
      if (req.query.format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="luckora-inventory-report.csv"');
        return res.send('DrawCode,DrawDate,Status,TotalCapacity,ConfirmedIssued,TicketsRemaining,UnpaidReservations,PercentageSold,LastUpdatedAt\n');
      }
      return res.json({ generatedAt: new Date().toISOString(), draws: [] });
    }
    const draws = db.prepare('SELECT * FROM draws ORDER BY draw_date DESC').all().map(buildDrawCounterSnapshot);
    if (req.query.format === 'csv') {
      const header = 'DrawCode,DrawDate,Status,TotalCapacity,ConfirmedIssued,TicketsRemaining,UnpaidReservations,PercentageSold,LastUpdatedAt\n';
      const lines = draws
        .map((d) =>
          [
            escapeCsvCell(d.drawCode),
            escapeCsvCell(d.drawDate),
            escapeCsvCell(d.status),
            d.totalCapacity,
            d.ticketsSold,
            d.ticketsRemaining,
            d.unpaidReservations,
            escapeCsvCell(d.percentageSoldFormatted),
            escapeCsvCell(d.lastUpdatedAt)
          ].join(',')
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="luckora-inventory-report.csv"');
      return res.send(header + lines);
    }
    res.json({ generatedAt: new Date().toISOString(), draws });
  });

  app.get('/api/admin/audit-logs', auth, requirePermission(db, 'VIEW_AUDIT_LOGS'), (req, res) => {
    const { page, limit, offset } = parsePagination(req.query, 30, 100);
    const where = productionPrelaunch
      ? "WHERE actor_id IS NULL OR actor_id NOT IN ('usr_customer_demo', 'usr_super_admin', 'usr_draw_operator', 'usr_finance_auditor')"
      : '';
    const total = db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${where}`).get().cnt;
    const logs = db
      .prepare(`SELECT * FROM audit_logs ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(limit, offset);
    res.json({
      immutableEnforced: true,
      logs: logs.map((l) => ({
        ...l,
        details: JSON.parse(l.details_json || '{}')
      })),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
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
    if (setting.key === 'reservation_ttl_minutes') {
      const ttl = Number(value);
      if (!Number.isInteger(ttl) || ttl < 1 || ttl > 120) {
        return res.status(400).json({ error: 'Reservation TTL must be between 1 and 120 minutes.' });
      }
    }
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

  app.post('/api/admin/backup', auth, requirePermission(db, 'MANAGE_SECURITY'), (req, res) => {
    try {
      const destFile = createDatabaseBackup(db);
      recordAuditLog(db, {
        actor: req.user,
        action: 'DATABASE_BACKUP_CREATED',
        entityType: 'DATABASE',
        entityId: path.basename(destFile),
        details: { file: path.basename(destFile) },
        ipAddress: req.ip
      });
      res.status(201).json({ ok: true, backupFile: path.basename(destFile), createdAt: new Date().toISOString() });
    } catch {
      res.status(500).json({ error: 'Database backup failed.' });
    }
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
    const existing = db.prepare('SELECT 1 FROM role_permissions WHERE role = ? AND permission = ?').get(role, permission);
    if (!existing) {
      return res.status(404).json({ error: 'Role or permission not found.' });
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
    app.use(
      express.static(webDistDir, {
        maxAge: '1h',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  // Global safe error handler
  app.use((err, _req, res, _next) => {
    if (err?.message === 'Origin not permitted by CORS policy') {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
