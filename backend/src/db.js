import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createDatabase(dbPath) {
  const resolvedPath =
    dbPath ||
    process.env.LUCKORA_DB_PATH ||
    path.join(__dirname, '..', 'data', 'luckora.db');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      email_verified_at TEXT,
      auth_version INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'SUPER_ADMIN', 'DRAW_OPERATOR', 'FINANCE_AUDITOR', 'SUPPORT_AGENT')),
      kyc_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (kyc_status IN ('UNVERIFIED', 'PENDING_REVIEW', 'VERIFIED_DEMO')),
      nic_or_passport_masked TEXT DEFAULT '',
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'si', 'ta')),
      privacy_marketing INTEGER NOT NULL DEFAULT 0,
      privacy_analytics INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS draws (
      id TEXT PRIMARY KEY,
      draw_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      draw_date TEXT NOT NULL,
      draw_time TEXT NOT NULL,
      ticket_price INTEGER NOT NULL DEFAULT 40,
      total_capacity INTEGER NOT NULL DEFAULT 500000,
      confirmed_issued_count INTEGER NOT NULL DEFAULT 0,
      reserved_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED')),
      is_demo INTEGER NOT NULL DEFAULT 1,
      last_updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      draw_id TEXT NOT NULL REFERENCES draws(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 20),
      total_amount INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PENDING_SIMULATED', 'CONFIRMED_DEMO', 'RELEASED', 'EXPIRED')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      confirmed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      draw_id TEXT NOT NULL REFERENCES draws(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      reservation_id TEXT REFERENCES reservations(id),
      ticket_code TEXT NOT NULL CHECK (length(ticket_code) = 6),
      status TEXT NOT NULL CHECK (status IN ('RESERVED', 'ISSUED_DEMO', 'CANCELLED', 'EXPIRED')),
      price INTEGER NOT NULL DEFAULT 40,
      qr_payload TEXT NOT NULL,
      verification_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      issued_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (draw_id, ticket_code)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      draw_id TEXT NOT NULL REFERENCES draws(id),
      reservation_id TEXT REFERENCES reservations(id),
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'LKR',
      payment_mode TEXT NOT NULL DEFAULT 'SIMULATED_PROTOTYPE',
      status TEXT NOT NULL CHECK (status IN ('SIMULATED_PENDING', 'SIMULATED_SUCCESS', 'DISABLED_REAL_PAYMENT', 'RELEASED_DEMO')),
      reference_code TEXT NOT NULL UNIQUE,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prizes (
      id TEXT PRIMARY KEY,
      draw_id TEXT NOT NULL REFERENCES draws(id),
      tier TEXT NOT NULL CHECK (tier IN ('FIRST', 'SECOND', 'THIRD')),
      tier_label TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      display_value TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'PENDING_LEGAL_APPROVAL' CHECK (approval_status IN ('PENDING_LEGAL_APPROVAL', 'APPROVED_DEMO', 'DRAFT_CONCEPT')),
      updated_at TEXT NOT NULL,
      UNIQUE (draw_id, tier)
    );

    CREATE TABLE IF NOT EXISTS draw_results (
      id TEXT PRIMARY KEY,
      draw_id TEXT NOT NULL UNIQUE REFERENCES draws(id),
      first_ticket_code TEXT NOT NULL CHECK (length(first_ticket_code) = 6),
      second_ticket_code TEXT NOT NULL CHECK (length(second_ticket_code) = 6),
      third_ticket_code TEXT NOT NULL CHECK (length(third_ticket_code) = 6),
      verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED_DEMO', 'PENDING_VERIFICATION')),
      published_at TEXT NOT NULL,
      verified_by TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'SYSTEM',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      ip_address TEXT DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL
    );

    -- Enforce immutability of audit_logs at the database level
    CREATE TRIGGER IF NOT EXISTS prevent_audit_update
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Audit records are immutable and cannot be updated');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_audit_delete
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Audit records are immutable and cannot be deleted');
    END;

    CREATE TABLE IF NOT EXISTS security_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT NOT NULL,
      locked_by_prototype_policy INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role TEXT NOT NULL,
      permission TEXT NOT NULL,
      allowed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (role, permission)
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT NOT NULL,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (key, user_id, endpoint)
    );

    CREATE TABLE IF NOT EXISTS earnings_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      draw_id TEXT REFERENCES draws(id),
      ticket_code TEXT DEFAULT '',
      tier TEXT NOT NULL DEFAULT 'DEMO_PRIZE',
      amount INTEGER NOT NULL CHECK (amount > 0),
      currency TEXT NOT NULL DEFAULT 'LKR',
      status TEXT NOT NULL DEFAULT 'CREDITED_DEMO' CHECK (status IN ('CREDITED_DEMO', 'VOIDED')),
      description TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      bank_name TEXT NOT NULL,
      account_holder_name TEXT NOT NULL,
      account_number_masked TEXT NOT NULL,
      account_number_last4 TEXT NOT NULL,
      branch_name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id),
      amount INTEGER NOT NULL CHECK (amount > 0),
      currency TEXT NOT NULL DEFAULT 'LKR',
      withdrawal_mode TEXT NOT NULL DEFAULT 'SIMULATED_BANK_TRANSFER',
      status TEXT NOT NULL CHECK (status IN ('SIMULATED_REQUESTED', 'SIMULATED_SETTLED', 'CANCELLED_DEMO')),
      reference_code TEXT NOT NULL UNIQUE,
      note TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      processed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_user_created ON tickets(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tickets_draw ON tickets(draw_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_res ON tickets(reservation_id);
    CREATE INDEX IF NOT EXISTS idx_reservations_draw_status ON reservations(draw_id, status);
    CREATE INDEX IF NOT EXISTS idx_reservations_status_exp ON reservations(status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_tx_user_created ON transactions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notif_user_created ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_draws_date ON draws(draw_date DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_earnings_user ON earnings_ledger(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bank_accounts_user ON bank_accounts(user_id);
    CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(user_id, created_at DESC);
  `);

  const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
  if (!userColumns.has('email_verified_at')) db.exec('ALTER TABLE users ADD COLUMN email_verified_at TEXT');
  if (!userColumns.has('auth_version')) db.exec('ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_action_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('EMAIL_VERIFY', 'PASSWORD_RESET')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      used_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_auth_action_tokens_user_purpose
      ON auth_action_tokens(user_id, purpose, created_at DESC);
  `);

  if (process.env.NODE_ENV === 'production') {
    seedProductionControlPlane(db);
    disableSeededDemoAccounts(db);
    bootstrapInitialAdmin(db);
  } else {
    seedInitialData(db);
    seedWalletDemoData(db);
  }
  ensureSupportPermissions(db);
  return db;
}

function ensureSupportPermissions(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO role_permissions (role, permission, allowed) VALUES (?, ?, ?)');
  insert.run('SUPER_ADMIN', 'MANAGE_SUPPORT', 1);
  insert.run('DRAW_OPERATOR', 'MANAGE_SUPPORT', 0);
  insert.run('FINANCE_AUDITOR', 'MANAGE_SUPPORT', 0);
  insert.run('SUPPORT_AGENT', 'MANAGE_SUPPORT', 1);
}

function seedProductionControlPlane(db) {
  const now = new Date().toISOString();
  const settings = [
    ['real_money_payments_enabled', 'false', 'Real-money payment gateways require applicable licences and payment-provider approval.', 1],
    ['live_ticket_issuance_enabled', 'false', 'Statutory ticket issuance is unavailable before licensing.', 1],
    ['real_prize_claims_enabled', 'false', 'Prize claims are unavailable before licensing.', 1],
    ['unique_ticket_constraint', 'ENFORCED_DB_UNIQUE(draw_id, ticket_code)', 'Database-level uniqueness for ticket codes.', 1],
    ['reservation_ttl_minutes', '15', 'Reservation hold window.', 0]
  ];
  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO security_settings (key, value, description, locked_by_prototype_policy, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const [key, value, description, locked] of settings) {
    insertSetting.run(key, value, description, locked, now);
  }

  const permissions = [
    ['SUPER_ADMIN', 'VIEW_ANALYTICS', 1], ['SUPER_ADMIN', 'MANAGE_DRAWS', 1],
    ['SUPER_ADMIN', 'MANAGE_TICKETS', 1], ['SUPER_ADMIN', 'MANAGE_USERS', 1],
    ['SUPER_ADMIN', 'MONITOR_PAYMENTS', 1], ['SUPER_ADMIN', 'MANAGE_PRIZES', 1],
    ['SUPER_ADMIN', 'PUBLISH_RESULTS', 1], ['SUPER_ADMIN', 'VIEW_REPORTS', 1],
    ['SUPER_ADMIN', 'VIEW_AUDIT_LOGS', 1], ['SUPER_ADMIN', 'MANAGE_SECURITY', 1],
    ['SUPER_ADMIN', 'MANAGE_ROLES', 1],
    ['DRAW_OPERATOR', 'VIEW_ANALYTICS', 1], ['DRAW_OPERATOR', 'MANAGE_DRAWS', 1],
    ['DRAW_OPERATOR', 'MANAGE_TICKETS', 1], ['DRAW_OPERATOR', 'MANAGE_USERS', 0],
    ['DRAW_OPERATOR', 'MONITOR_PAYMENTS', 0], ['DRAW_OPERATOR', 'MANAGE_PRIZES', 1],
    ['DRAW_OPERATOR', 'PUBLISH_RESULTS', 1], ['DRAW_OPERATOR', 'VIEW_REPORTS', 1],
    ['DRAW_OPERATOR', 'VIEW_AUDIT_LOGS', 1], ['DRAW_OPERATOR', 'MANAGE_SECURITY', 0],
    ['DRAW_OPERATOR', 'MANAGE_ROLES', 0],
    ['FINANCE_AUDITOR', 'VIEW_ANALYTICS', 1], ['FINANCE_AUDITOR', 'MANAGE_DRAWS', 0],
    ['FINANCE_AUDITOR', 'MANAGE_TICKETS', 1], ['FINANCE_AUDITOR', 'MANAGE_USERS', 0],
    ['FINANCE_AUDITOR', 'MONITOR_PAYMENTS', 1], ['FINANCE_AUDITOR', 'MANAGE_PRIZES', 0],
    ['FINANCE_AUDITOR', 'PUBLISH_RESULTS', 0], ['FINANCE_AUDITOR', 'VIEW_REPORTS', 1],
    ['FINANCE_AUDITOR', 'VIEW_AUDIT_LOGS', 1], ['FINANCE_AUDITOR', 'MANAGE_SECURITY', 0],
    ['FINANCE_AUDITOR', 'MANAGE_ROLES', 0],
    ['SUPER_ADMIN', 'MANAGE_SUPPORT', 1], ['DRAW_OPERATOR', 'MANAGE_SUPPORT', 0],
    ['FINANCE_AUDITOR', 'MANAGE_SUPPORT', 0], ['SUPPORT_AGENT', 'MANAGE_SUPPORT', 1],
    ['SUPPORT_AGENT', 'VIEW_ANALYTICS', 1], ['SUPPORT_AGENT', 'MANAGE_DRAWS', 0],
    ['SUPPORT_AGENT', 'MANAGE_TICKETS', 1], ['SUPPORT_AGENT', 'MANAGE_USERS', 1],
    ['SUPPORT_AGENT', 'MONITOR_PAYMENTS', 0], ['SUPPORT_AGENT', 'MANAGE_PRIZES', 0],
    ['SUPPORT_AGENT', 'PUBLISH_RESULTS', 0], ['SUPPORT_AGENT', 'VIEW_REPORTS', 0],
    ['SUPPORT_AGENT', 'VIEW_AUDIT_LOGS', 0], ['SUPPORT_AGENT', 'MANAGE_SECURITY', 0],
    ['SUPPORT_AGENT', 'MANAGE_ROLES', 0]
  ];
  const insertPermission = db.prepare(`
    INSERT OR IGNORE INTO role_permissions (role, permission, allowed) VALUES (?, ?, ?)
  `);
  for (const [role, permission, allowed] of permissions) {
    insertPermission.run(role, permission, allowed);
  }
}

function disableSeededDemoAccounts(db) {
  db.prepare(`
    UPDATE users SET is_active = 0, auth_version = auth_version + 1
    WHERE id IN ('usr_customer_demo', 'usr_super_admin', 'usr_draw_operator', 'usr_finance_auditor')
  `).run();
}

function bootstrapInitialAdmin(db) {
  const activeAdmin = db.prepare("SELECT id FROM users WHERE role = 'SUPER_ADMIN' AND is_active = 1 LIMIT 1").get();
  if (activeAdmin) return;

  const email = String(process.env.LUCKORA_INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.LUCKORA_INITIAL_ADMIN_PASSWORD || '';
  if (!email && !password) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 16 || password.length > 128) {
    throw new Error('LUCKORA_INITIAL_ADMIN_EMAIL must be valid and LUCKORA_INITIAL_ADMIN_PASSWORD must be 16-128 characters.');
  }

  const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
  if (existing) {
    if (existing.id !== 'usr_super_admin' || existing.role !== 'SUPER_ADMIN') {
      throw new Error('LUCKORA_INITIAL_ADMIN_EMAIL already belongs to a non-demo account; choose a new email for initial admin bootstrap.');
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE users
      SET full_name = ?, password_hash = ?, email_verified_at = ?, is_active = 1, auth_version = auth_version + 1
      WHERE id = ?
    `).run(process.env.LUCKORA_INITIAL_ADMIN_NAME?.trim() || 'LUCKORA Administrator', hashPassword(password), now, existing.id);
    return;
  }

  const now = new Date().toISOString();
  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(`
    INSERT INTO users (id, full_name, email, phone, password_hash, email_verified_at, auth_version, role, kyc_status, language, created_at)
    VALUES (?, ?, ?, '', ?, ?, 0, 'SUPER_ADMIN', 'UNVERIFIED', 'en', ?)
  `).run(id, process.env.LUCKORA_INITIAL_ADMIN_NAME?.trim() || 'LUCKORA Administrator', email, hashPassword(password), now, now);
}

export function createDatabaseBackup(db, backupDir, maxRetained = 14) {
  const targetDir = backupDir || path.join(__dirname, '..', 'backups');
  fs.mkdirSync(targetDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destFile = path.join(targetDir, `luckora-backup-${stamp}.db`);
  const escaped = destFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);

  try {
    const files = fs
      .readdirSync(targetDir)
      .filter((f) => f.startsWith('luckora-backup-') && f.endsWith('.db'))
      .sort()
      .reverse();
    for (const stale of files.slice(maxRetained)) {
      fs.unlinkSync(path.join(targetDir, stale));
    }
  } catch {
    // Non-fatal retention cleanup
  }
  return destFile;
}

export function pruneExpiredIdempotencyKeys(db, maxAgeHours = 48) {
  const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000).toISOString();
  const res = db.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').run(cutoff);
  return res.changes || 0;
}

function seedInitialData(db) {
  const existingDraw = db.prepare('SELECT id FROM draws LIMIT 1').get();
  if (existingDraw) return;

  const now = new Date().toISOString();

  // Users
  const customerId = 'usr_customer_demo';
  const superAdminId = 'usr_super_admin';
  const operatorId = 'usr_draw_operator';
  const auditorId = 'usr_finance_auditor';

  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, email, phone, password_hash, role, kyc_status, nic_or_passport_masked, language, privacy_marketing, privacy_analytics, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run(customerId, 'Kasun Perera', 'customer@luckora.lk', '+94 77 412 8901', hashPassword('Luckora@2026'), 'CUSTOMER', 'VERIFIED_DEMO', '1994****412V', 'en', 0, 1, now);
  insertUser.run(superAdminId, 'Nimali Fernando', 'admin@luckora.lk', '+94 11 234 5600', hashPassword('Admin@Luckora2026'), 'SUPER_ADMIN', 'VERIFIED_DEMO', '1988****009V', 'en', 0, 1, now);
  insertUser.run(operatorId, 'Dinesh Jayawardena', 'operator@luckora.lk', '+94 11 234 5601', hashPassword('Operator@2026'), 'DRAW_OPERATOR', 'VERIFIED_DEMO', '1990****221V', 'en', 0, 1, now);
  insertUser.run(auditorId, 'Shalini Wickramasinghe', 'auditor@luckora.lk', '+94 11 234 5602', hashPassword('Auditor@2026'), 'FINANCE_AUDITOR', 'VERIFIED_DEMO', '1986****884V', 'en', 0, 1, now);

  // Draws (Today + 3 Historical Completed Draws)
  const todayDrawId = 'draw_2026_12_05';
  const insertDraw = db.prepare(`
    INSERT INTO draws (id, draw_code, title, draw_date, draw_time, ticket_price, total_capacity, confirmed_issued_count, reserved_count, status, is_demo, last_updated_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertDraw.run(
    todayDrawId,
    'LK-2026-1205',
    "Today's Daily Draw — Prototype Series",
    '2026-12-05',
    '20:30 SLST (GMT+5:30)',
    40,
    500000,
    127458,
    314,
    'OPEN',
    1,
    now,
    now
  );

  insertDraw.run('draw_2026_12_04', 'LK-2026-1204', 'Daily Draw — Dec 04 Prototype', '2026-12-04', '20:30 SLST (GMT+5:30)', 40, 500000, 412890, 0, 'COMPLETED', 1, '2026-12-04T15:05:00.000Z', '2026-12-04T02:00:00.000Z');
  insertDraw.run('draw_2026_12_03', 'LK-2026-1203', 'Daily Draw — Dec 03 Prototype', '2026-12-03', '20:30 SLST (GMT+5:30)', 40, 500000, 389124, 0, 'COMPLETED', 1, '2026-12-03T15:05:00.000Z', '2026-12-03T02:00:00.000Z');
  insertDraw.run('draw_2026_12_02', 'LK-2026-1202', 'Daily Draw — Dec 02 Prototype', '2026-12-02', '20:30 SLST (GMT+5:30)', 40, 500000, 351040, 0, 'COMPLETED', 1, '2026-12-02T15:05:00.000Z', '2026-12-02T02:00:00.000Z');

  // Prizes for Today's Draw
  const insertPrize = db.prepare(`
    INSERT INTO prizes (id, draw_id, tier, tier_label, title, subtitle, description, display_value, approval_status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertPrize.run(
    'prz_first_today',
    todayDrawId,
    'FIRST',
    'FIRST PRIZE',
    'Grand Prize',
    'Exact 6-Character Primary Match',
    'Flagship tier reserved for the primary draw winner. Actual prize structure, gift valuations, and disbursement rules are subject to Sri Lankan legal authorization prior to live launch.',
    'Pending Legal Approval (Simulated Tier I)',
    'PENDING_LEGAL_APPROVAL',
    now
  );
  insertPrize.run(
    'prz_second_today',
    todayDrawId,
    'SECOND',
    'SECOND PRIZE',
    'Special Prize',
    'Secondary Draw Allocation',
    'Distinguished secondary tier for verified second-place draw match. Final prize terms and values require regulatory sign-off before publication.',
    'Pending Legal Approval (Simulated Tier II)',
    'PENDING_LEGAL_APPROVAL',
    now
  );
  insertPrize.run(
    'prz_third_today',
    todayDrawId,
    'THIRD',
    'THIRD PRIZE',
    'Third Prize',
    'Tertiary Draw Allocation',
    'Accessible third-tier recognition award. All simulated prize descriptions remain non-binding until statutory licensing is granted.',
    'Pending Legal Approval (Simulated Tier III)',
    'PENDING_LEGAL_APPROVAL',
    now
  );

  // Verified Simulated Draw Results (only for COMPLETED historical draws)
  const insertResult = db.prepare(`
    INSERT INTO draw_results (id, draw_id, first_ticket_code, second_ticket_code, third_ticket_code, verification_status, published_at, verified_by, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertResult.run('res_1204', 'draw_2026_12_04', 'A7K294', 'B3M821', 'X9P416', 'VERIFIED_DEMO', '2026-12-04T15:05:00.000Z', 'Audit Committee (Demo)', 1);
  insertResult.run('res_1203', 'draw_2026_12_03', 'C5R702', 'H8N310', 'M4V689', 'VERIFIED_DEMO', '2026-12-03T15:05:00.000Z', 'Audit Committee (Demo)', 1);
  insertResult.run('res_1202', 'draw_2026_12_02', 'Q2W945', 'K6T118', 'Z7L503', 'VERIFIED_DEMO', '2026-12-02T15:05:00.000Z', 'Audit Committee (Demo)', 1);

  // Demo Reservation + Tickets for Demo Customer
  const res1Id = 'res_demo_001';
  const res2Id = 'res_demo_002';
  const insertRes = db.prepare(`
    INSERT INTO reservations (id, draw_id, user_id, quantity, total_amount, status, expires_at, created_at, confirmed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const demoHoldExpiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  insertRes.run(res1Id, todayDrawId, customerId, 3, 120, 'CONFIRMED_DEMO', '2026-12-05T13:30:00.000Z', '2026-12-05T08:15:00.000Z', '2026-12-05T08:16:00.000Z');
  insertRes.run(res2Id, todayDrawId, customerId, 1, 40, 'PENDING_SIMULATED', demoHoldExpiry, now, null);

  const insertTicket = db.prepare(`
    INSERT INTO tickets (id, draw_id, user_id, reservation_id, ticket_code, status, price, qr_payload, verification_hash, is_demo, issued_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const demoTickets = [
    { id: 'tkt_demo_01', drawId: todayDrawId, resId: res1Id, code: 'A7K294', status: 'ISSUED_DEMO', issuedAt: '2026-12-05T08:16:00.000Z' },
    { id: 'tkt_demo_02', drawId: todayDrawId, resId: res1Id, code: 'B3M821', status: 'ISSUED_DEMO', issuedAt: '2026-12-05T08:16:00.000Z' },
    { id: 'tkt_demo_03', drawId: todayDrawId, resId: res1Id, code: 'X9P416', status: 'ISSUED_DEMO', issuedAt: '2026-12-05T08:16:00.000Z' },
    { id: 'tkt_demo_04', drawId: todayDrawId, resId: res2Id, code: 'C5R702', status: 'RESERVED', issuedAt: null },
    { id: 'tkt_demo_05', drawId: 'draw_2026_12_04', resId: null, code: 'D9J441', status: 'ISSUED_DEMO', issuedAt: '2026-12-04T09:10:00.000Z' }
  ];

  for (const t of demoTickets) {
    const verificationHash = crypto.createHash('sha256').update(`${t.id}:${t.drawId}:${t.code}:DEMO_ONLY`).digest('hex').slice(0, 16).toUpperCase();
    const qrPayload = JSON.stringify({
      brand: 'LUCKORA',
      mode: 'DEMO_ONLY',
      ticketId: t.id,
      drawId: t.drawId,
      code: t.code,
      hash: verificationHash
    });
    insertTicket.run(t.id, t.drawId, customerId, t.resId, t.code, t.status, 40, qrPayload, verificationHash, 1, t.issuedAt, now);
  }

  // Simulated Transactions
  const insertTx = db.prepare(`
    INSERT INTO transactions (id, user_id, draw_id, reservation_id, amount, currency, payment_mode, status, reference_code, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTx.run('tx_demo_01', customerId, todayDrawId, res1Id, 120, 'LKR', 'SIMULATED_PROTOTYPE', 'SIMULATED_SUCCESS', 'LK-SIM-984102', '3 simulated demo tickets confirmed (no real funds charged)', '2026-12-05T08:16:00.000Z');
  insertTx.run('tx_demo_02', customerId, todayDrawId, res2Id, 40, 'LKR', 'SIMULATED_PROTOTYPE', 'SIMULATED_PENDING', 'LK-SIM-984215', '1 ticket held as unpaid simulated reservation', '2026-12-05T12:45:00.000Z');

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, title, message, category, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run('ntf_01', customerId, 'Prototype Review Mode Active', 'All tickets, inventory figures, and results in LUCKORA are simulated for Sri Lankan legal and regulatory review.', 'COMPLIANCE', 0, now);
  insertNotif.run('ntf_02', customerId, 'Demo Tickets Issued (LK-2026-1205)', 'Simulated tickets A7K294, B3M821, and X9P416 are stored in your vault with DEMO ONLY verification QR.', 'TICKET', 0, '2026-12-05T08:16:00.000Z');
  insertNotif.run('ntf_03', customerId, 'Unpaid Reservation Held', 'Ticket C5R702 is currently held separately as an unpaid simulated reservation and is excluded from confirmed sales.', 'RESERVATION', 1, '2026-12-05T12:45:00.000Z');

  // Support ticket
  db.prepare(`
    INSERT INTO support_tickets (id, user_id, subject, message, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('sup_01', customerId, 'Legal Review Documentation Request', 'Requesting confirmation of atomic reservation and unique 6-character code audit rules.', 'IN_REVIEW', now);

  // Immutable Audit Logs
  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run('aud_01', superAdminId, 'admin@luckora.lk', 'SUPER_ADMIN', 'DRAW_INITIALIZED', 'DRAW', todayDrawId, JSON.stringify({ drawCode: 'LK-2026-1205', totalCapacity: 500000, status: 'OPEN', isDemo: true }), '10.0.0.12', '2026-12-05T00:05:00.000Z');
  insertAudit.run('aud_02', auditorId, 'auditor@luckora.lk', 'FINANCE_AUDITOR', 'RESULTS_VERIFIED_DEMO', 'DRAW_RESULT', 'res_1204', JSON.stringify({ drawCode: 'LK-2026-1204', winners: ['A7K294', 'B3M821', 'X9P416'], verification: 'VERIFIED_DEMO' }), '10.0.0.18', '2026-12-04T15:05:00.000Z');
  insertAudit.run('aud_03', operatorId, 'operator@luckora.lk', 'DRAW_OPERATOR', 'PROTOTYPE_SAFEGUARDS_LOCKED', 'SECURITY', 'prototype_policy', JSON.stringify({ realMoneyPayments: false, liveTicketIssuance: false, realPrizeClaims: false }), '10.0.0.15', now);

  // Security Settings
  const insertSec = db.prepare(`
    INSERT INTO security_settings (key, value, description, locked_by_prototype_policy, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertSec.run('real_money_payments_enabled', 'false', 'Real-money payment gateways are strictly disabled until Sri Lankan regulatory & acquirer approvals.', 1, now);
  insertSec.run('live_ticket_issuance_enabled', 'false', 'Live statutory ticket issuance is disabled in legal-review prototype mode.', 1, now);
  insertSec.run('real_prize_claims_enabled', 'false', 'Real-money prize claim disbursements are disabled in prototype mode.', 1, now);
  insertSec.run('unique_ticket_constraint', 'ENFORCED_DB_UNIQUE(draw_id, ticket_code)', 'Database-level uniqueness guarantees zero duplicate 6-character codes within a draw.', 1, now);
  insertSec.run('reservation_ttl_minutes', '15', 'Maximum hold window for unpaid simulated reservations before automatic inventory release.', 0, now);

  // RBAC Permissions Matrix
  const permissions = [
    ['SUPER_ADMIN', 'VIEW_ANALYTICS', 1],
    ['SUPER_ADMIN', 'MANAGE_DRAWS', 1],
    ['SUPER_ADMIN', 'MANAGE_TICKETS', 1],
    ['SUPER_ADMIN', 'MANAGE_USERS', 1],
    ['SUPER_ADMIN', 'MONITOR_PAYMENTS', 1],
    ['SUPER_ADMIN', 'MANAGE_PRIZES', 1],
    ['SUPER_ADMIN', 'PUBLISH_RESULTS', 1],
    ['SUPER_ADMIN', 'VIEW_REPORTS', 1],
    ['SUPER_ADMIN', 'VIEW_AUDIT_LOGS', 1],
    ['SUPER_ADMIN', 'MANAGE_SECURITY', 1],
    ['SUPER_ADMIN', 'MANAGE_ROLES', 1],

    ['DRAW_OPERATOR', 'VIEW_ANALYTICS', 1],
    ['DRAW_OPERATOR', 'MANAGE_DRAWS', 1],
    ['DRAW_OPERATOR', 'MANAGE_TICKETS', 1],
    ['DRAW_OPERATOR', 'MANAGE_USERS', 0],
    ['DRAW_OPERATOR', 'MONITOR_PAYMENTS', 0],
    ['DRAW_OPERATOR', 'MANAGE_PRIZES', 1],
    ['DRAW_OPERATOR', 'PUBLISH_RESULTS', 1],
    ['DRAW_OPERATOR', 'VIEW_REPORTS', 1],
    ['DRAW_OPERATOR', 'VIEW_AUDIT_LOGS', 1],
    ['DRAW_OPERATOR', 'MANAGE_SECURITY', 0],
    ['DRAW_OPERATOR', 'MANAGE_ROLES', 0],

    ['FINANCE_AUDITOR', 'VIEW_ANALYTICS', 1],
    ['FINANCE_AUDITOR', 'MANAGE_DRAWS', 0],
    ['FINANCE_AUDITOR', 'MANAGE_TICKETS', 1],
    ['FINANCE_AUDITOR', 'MANAGE_USERS', 0],
    ['FINANCE_AUDITOR', 'MONITOR_PAYMENTS', 1],
    ['FINANCE_AUDITOR', 'MANAGE_PRIZES', 0],
    ['FINANCE_AUDITOR', 'PUBLISH_RESULTS', 0],
    ['FINANCE_AUDITOR', 'VIEW_REPORTS', 1],
    ['FINANCE_AUDITOR', 'VIEW_AUDIT_LOGS', 1],
    ['FINANCE_AUDITOR', 'MANAGE_SECURITY', 0],
    ['FINANCE_AUDITOR', 'MANAGE_ROLES', 0],

    ['SUPPORT_AGENT', 'VIEW_ANALYTICS', 1],
    ['SUPPORT_AGENT', 'MANAGE_DRAWS', 0],
    ['SUPPORT_AGENT', 'MANAGE_TICKETS', 1],
    ['SUPPORT_AGENT', 'MANAGE_USERS', 1],
    ['SUPPORT_AGENT', 'MONITOR_PAYMENTS', 0],
    ['SUPPORT_AGENT', 'MANAGE_PRIZES', 0],
    ['SUPPORT_AGENT', 'PUBLISH_RESULTS', 0],
    ['SUPPORT_AGENT', 'VIEW_REPORTS', 0],
    ['SUPPORT_AGENT', 'VIEW_AUDIT_LOGS', 0],
    ['SUPPORT_AGENT', 'MANAGE_SECURITY', 0],
    ['SUPPORT_AGENT', 'MANAGE_ROLES', 0]
  ];
  permissions.push(
    ['SUPER_ADMIN', 'MANAGE_SUPPORT', 1],
    ['DRAW_OPERATOR', 'MANAGE_SUPPORT', 0],
    ['FINANCE_AUDITOR', 'MANAGE_SUPPORT', 0],
    ['SUPPORT_AGENT', 'MANAGE_SUPPORT', 1]
  );

  const insertPerm = db.prepare('INSERT INTO role_permissions (role, permission, allowed) VALUES (?, ?, ?)');
  for (const [role, perm, allowed] of permissions) {
    insertPerm.run(role, perm, allowed);
  }
}

function seedWalletDemoData(db) {
  const customer = db.prepare("SELECT id, full_name FROM users WHERE id = 'usr_customer_demo'").get();
  if (!customer) return;

  const now = new Date().toISOString();
  const hasBanks = db.prepare('SELECT id FROM bank_accounts WHERE user_id = ? LIMIT 1').get(customer.id);
  if (!hasBanks) {
    const insertBank = db.prepare(`
      INSERT INTO bank_accounts (id, user_id, bank_name, account_holder_name, account_number_masked, account_number_last4, branch_name, is_default, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertBank.run('bnk_demo_01', customer.id, 'Commercial Bank of Ceylon PLC', customer.full_name, '**** **** 4821', '4821', 'Colombo 03 (Kollupitiya)', 1, now);
    insertBank.run('bnk_demo_02', customer.id, 'Sampath Bank PLC', customer.full_name, '**** **** 7390', '7390', 'Nugegoda Super Branch', 0, now);
  }

  const hasEarnings = db.prepare('SELECT id FROM earnings_ledger WHERE user_id = ? LIMIT 1').get(customer.id);
  if (!hasEarnings) {
    const insertEarning = db.prepare(`
      INSERT INTO earnings_ledger (id, user_id, draw_id, ticket_code, tier, amount, currency, status, description, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'LKR', 'CREDITED_DEMO', ?, 1, ?)
    `);
    insertEarning.run('ern_demo_01', customer.id, 'draw_2026_12_04', 'A7K294', 'SECOND', 10000, 'Simulated Draw LK-2026-1204 Prize Match (DEMO ONLY)', '2026-12-04T15:10:00.000Z');
    insertEarning.run('ern_demo_02', customer.id, 'draw_2026_12_03', 'C5R702', 'THIRD', 2500, 'Simulated Draw LK-2026-1203 Prize Match (DEMO ONLY)', '2026-12-03T15:10:00.000Z');
  }

  const hasWithdrawals = db.prepare('SELECT id FROM withdrawals WHERE user_id = ? LIMIT 1').get(customer.id);
  if (!hasWithdrawals) {
    db.prepare(`
      INSERT INTO withdrawals (id, user_id, bank_account_id, amount, currency, withdrawal_mode, status, reference_code, note, is_demo, created_at, processed_at)
      VALUES (?, ?, ?, ?, 'LKR', 'SIMULATED_BANK_TRANSFER', 'SIMULATED_SETTLED', ?, ?, 1, ?, ?)
    `).run(
      'wdr_demo_01',
      customer.id,
      'bnk_demo_01',
      2500,
      'LK-WDR-401920',
      'Simulated bank withdrawal settled to Commercial Bank ****4821 (DEMO ONLY)',
      '2026-12-04T16:20:00.000Z',
      '2026-12-04T16:25:00.000Z'
    );
  }
}
