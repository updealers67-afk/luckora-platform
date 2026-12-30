import crypto from 'node:crypto';

function resolveTokenSecret() {
  const configured = process.env.LUCKORA_JWT_SECRET;
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: LUCKORA_JWT_SECRET must be set to at least 32 characters in production.');
  }
  // Ephemeral CSPRNG secret for local development / tests; never hardcode a static secret.
  return crypto.randomBytes(32).toString('hex');
}

const TOKEN_SECRET = resolveTokenSecret();

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signToken(payload, expiresInSeconds = 86400) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function requireAuth(db) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const token = bearerToken || readCookie(req, 'luckora_session');
    const payload = verifyToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const user = db
      .prepare(
        'SELECT id, full_name, email, phone, role, kyc_status, nic_or_passport_masked, language, privacy_marketing, privacy_analytics, is_active, email_verified_at, auth_version, created_at FROM users WHERE id = ?'
      )
      .get(payload.sub);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Account inactive or unavailable' });
    }
    if (Number(payload.ver || 0) !== Number(user.auth_version || 0)) {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    if (process.env.NODE_ENV === 'production' && !user.email_verified_at) {
      return res.status(403).json({ error: 'Please verify your email before using your account.' });
    }
    req.user = user;
    next();
  };
}

export function requirePermission(db, permission) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role === 'CUSTOMER') {
      return res.status(403).json({ error: 'Admin privileges required' });
    }
    const perm = db
      .prepare('SELECT allowed FROM role_permissions WHERE role = ? AND permission = ?')
      .get(req.user.role, permission);
    if (!perm || perm.allowed !== 1) {
      return res.status(403).json({
        error: `Access denied: role ${req.user.role} lacks permission ${permission}`
      });
    }
    next();
  };
}

export function recordAuditLog(db, { actor, action, entityType, entityId, details = {}, ipAddress = '127.0.0.1' }) {
  const id = `aud_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    actor?.id || null,
    actor?.email || 'system@luckora.lk',
    actor?.role || 'SYSTEM',
    action,
    entityType,
    entityId,
    JSON.stringify(details),
    ipAddress,
    now
  );
  return id;
}

export function createRateLimiter({ windowMs = 60_000, max = 30, keyPrefix = 'global' }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, entry] of hits.entries()) {
      if (entry.resetAt <= cutoff) hits.delete(k);
    }
  }, Math.max(30_000, windowMs));
  if (timer.unref) timer.unref();

  return (req, res, next) => {
    const key = `${keyPrefix}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const existing = hits.get(key);
    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    existing.count += 1;
    if (existing.count > max) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.'
      });
    }
    next();
  };
}

export function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhone(phone) {
  return typeof phone === 'string' && /^[+\d\s()-]{7,20}$/.test(phone.trim());
}

export function isStrongPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}
