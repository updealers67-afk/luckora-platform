import crypto from 'node:crypto';

const TOKEN_SECRET = process.env.LUCKORA_JWT_SECRET || 'luckora-prototype-review-secret-2026';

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
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const payload = verifyToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const user = db.prepare('SELECT id, full_name, email, phone, role, kyc_status, nic_or_passport_masked, language, privacy_marketing, privacy_analytics, is_active, created_at FROM users WHERE id = ?').get(payload.sub);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Account inactive or unavailable' });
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
    const perm = db.prepare('SELECT allowed FROM role_permissions WHERE role = ? AND permission = ?').get(req.user.role, permission);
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
