import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SUPER_ADMIN_USERNAME = 'ashrafsobaan';
const SUPER_ADMIN_EMAIL = 'ashrafsobaan@gmail.com';
const DATA_DIR = path.resolve(__dirname, '.data');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface StoredAdminCredential {
  version: number;
  algorithm: 'scrypt';
  salt: string;
  hash: string;
  updatedAt: string;
}

function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return { salt, hash: derived.toString('hex') };
}

function verifyPasswordScrypt(password: string, cred: StoredAdminCredential): boolean {
  try {
    const derived = crypto.scryptSync(password, cred.salt, 64, { N: 16384, r: 8, p: 1 });
    const storedBuf = Buffer.from(cred.hash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function readAdminCredential(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (
      parsed &&
      parsed.algorithm === 'scrypt' &&
      typeof parsed.salt === 'string' &&
      parsed.salt.length >= 16 &&
      typeof parsed.hash === 'string' &&
      parsed.hash.length === 128
    ) {
      return {
        version: Number(parsed.version) || 1,
        algorithm: 'scrypt',
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeAdminCredential(password: string): StoredAdminCredential {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const { salt, hash } = hashPasswordScrypt(password);
  const record: StoredAdminCredential = {
    version: 1,
    algorithm: 'scrypt',
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
  return record;
}

function bootstrapAdminCredentialFromEnv(): void {
  if (readAdminCredential()) return;
  const initialFromEnv = process.env.SUPER_ADMIN_INITIAL_PASSWORD?.trim();
  if (initialFromEnv && initialFromEnv.length >= 6) {
    writeAdminCredential(initialFromEnv);
  }
}

function isSuperAdminIdentifier(raw: string): boolean {
  const cleaned = raw.trim().toLowerCase();
  return cleaned === SUPER_ADMIN_USERNAME || cleaned === SUPER_ADMIN_EMAIL;
}

interface AdminSessionPayload {
  sub: string;
  role: 'SUPER_ADMIN';
  iat: number;
  exp: number;
  jti: string;
}

const revokedSessionIds = new Set<string>();

function issueAdminSessionToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  const payload: AdminSessionPayload = {
    sub: SUPER_ADMIN_EMAIL,
    role: 'SUPER_ADMIN',
    iat: now,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return { token: `${payloadB64}.${sigB64}`, expiresAt: payload.exp };
}

function verifyAdminSessionToken(token: string | undefined): AdminSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as AdminSessionPayload;
    if (
      payload.role !== 'SUPER_ADMIN' ||
      payload.sub !== SUPER_ADMIN_EMAIL ||
      typeof payload.exp !== 'number' ||
      Date.now() > payload.exp ||
      revokedSessionIds.has(payload.jti)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return undefined;
  const m = authHeader.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : undefined;
}

async function verifyGoogleAdminIdToken(idToken: string): Promise<boolean> {
  if (!idToken || idToken.length > 8192) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as { email?: string; email_verified?: string | boolean };
    const emailOk = (data.email || '').toLowerCase() === SUPER_ADMIN_EMAIL;
    const verifiedOk = data.email_verified === true || data.email_verified === 'true';
    return emailOk && verifiedOk;
  } catch {
    return false;
  }
}

const loginRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const bucket = loginRateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    loginRateBuckets.set(ip, { count: 1, resetAt: now + 15 * 60_000 });
    return { allowed: true };
  }
  if (bucket.count >= 10) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true };
}

function resetLoginRateLimit(ip: string): void {
  loginRateBuckets.delete(ip);
}

function getClientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h.includes(':')) {
    return true;
  }
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost') ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('0.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    h.startsWith('100.64.')
  ) {
    return true;
  }
  if (/^(0x[0-9a-f]+|\d+)$/i.test(h) || /^0\d+\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  if (!h.includes('.')) return true;
  return false;
}

function validateWebhookUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Webhook URL must use https:// protocol.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'Webhook URL must not include embedded credentials.' };
    }
    if (parsed.port && parsed.port !== '443') {
      return { ok: false, error: 'Webhook URL must use standard HTTPS port 443.' };
    }
    if (isBlockedHost(parsed.hostname)) {
      return { ok: false, error: 'Private, loopback, or non-standard webhook hosts are not permitted.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Invalid webhook URL format.' };
  }
}

const webhookRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkWebhookRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = webhookRateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    webhookRateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 15) return false;
  bucket.count += 1;
  return true;
}

function isAllowedCorsOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host === hostHeader) return true;
    const h = parsed.hostname.toLowerCase();
    if (
      origin === 'capacitor://localhost' ||
      origin === 'https://localhost' ||
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h.endsWith('.run.app') ||
      h.endsWith('.netlify.app')
    ) {
      return true;
    }
    const extraOrigin = process.env.ALLOWED_ORIGIN?.trim();
    if (extraOrigin && origin === extraOrigin) return true;
    return false;
  } catch {
    return false;
  }
}

async function handleAbsenteeWebhook(req: express.Request, res: express.Response) {
  try {
    const requestedWith = req.headers['x-requested-with'];
    if (requestedWith !== 'CreaneSchool') {
      return res.status(403).json({ error: 'Missing required request verification header.' });
    }

    const clientIp = getClientIp(req);
    if (!checkWebhookRateLimit(clientIp)) {
      return res.status(429).json({ error: 'Too many webhook requests. Please wait a minute.' });
    }

    const { schoolCode, schoolName, date, webhookUrl, absentees } = req.body || {};

    if (schoolCode !== 'CREANE01') {
      return res.status(400).json({ error: 'Invalid school code.' });
    }
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Invalid attendance date.' });
    }
    if (!Array.isArray(absentees) || absentees.length > 1000) {
      return res.status(400).json({ error: 'Invalid absentees payload.' });
    }

    const cleanAbsentees = absentees.map((a: Record<string, unknown>) => ({
      rollNo: String(a.rollNo || '').slice(0, 40),
      studentName: String(a.studentName || '').slice(0, 120),
      classSection: String(a.classSection || '').slice(0, 20),
      parentWhatsApp: String(a.parentWhatsApp || '').slice(0, 24),
    }));

    const payload = {
      event: 'CREANE_ABSENTEE_10AM_IST',
      schoolCode: 'CREANE01',
      schoolName: String(schoolName || 'Creane School, Sherghati').slice(0, 120),
      date,
      triggeredAt: new Date().toISOString(),
      absenteeCount: cleanAbsentees.length,
      absentees: cleanAbsentees,
    };

    if (typeof webhookUrl === 'string' && webhookUrl.trim().length > 0) {
      const checked = validateWebhookUrl(webhookUrl.trim());
      if (!checked.ok) {
        return res.status(400).json({ error: checked.error });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'CreaneSchool-CREANE01-Webhook/1.0',
      };
      if (process.env.ABSENTEE_WEBHOOK_SECRET) {
        headers['X-Creane-Signature'] = process.env.ABSENTEE_WEBHOOK_SECRET;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const upstream = await fetch(checked.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          redirect: 'error',
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!upstream.ok) {
          return res.status(502).json({
            error: `Configured webhook responded with HTTP ${upstream.status}.`,
          });
        }

        return res.json({
          ok: true,
          mode: 'remote-webhook',
          dispatchedCount: cleanAbsentees.length,
          message: `Sent ${cleanAbsentees.length} absentee alert(s) to configured HTTPS webhook.`,
        });
      } catch (err) {
        clearTimeout(timer);
        return res.status(502).json({
          error: err instanceof Error ? err.message : 'Webhook request failed or timed out.',
        });
      }
    }

    return res.json({
      ok: true,
      mode: 'local-logged',
      dispatchedCount: cleanAbsentees.length,
      message: `Processed ${cleanAbsentees.length} absentee alert(s) for ${date}. Add an HTTPS webhook URL to forward automatically to Make/n8n/WhatsApp Cloud API.`,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal webhook handler error.',
    });
  }
}

async function startServer() {
  bootstrapAdminCredentialFromEnv();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict origin-checked CORS for Netlify / AI Studio / Capacitor APK callers (no wildcard '*')
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (origin && isAllowedCorsOrigin(origin, host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else if (origin) {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, schoolCode: 'CREANE01', session: '2026-27' });
  });

  app.get('/api/sheets/health', (_req, res) => {
    res.json({ ok: true, service: 'google-sheets-client-oauth', schoolCode: 'CREANE01' });
  });

  // --- Super Admin Scrypt Password Auth Endpoints ---
  app.get('/api/admin/auth/status', (_req, res) => {
    const cred = readAdminCredential();
    res.json({
      ok: true,
      initialized: Boolean(cred),
      username: SUPER_ADMIN_USERNAME,
      email: SUPER_ADMIN_EMAIL,
      updatedAt: cred?.updatedAt || null,
    });
  });

  app.post('/api/admin/auth/setup', (req, res) => {
    if (req.headers['x-requested-with'] !== 'CreaneSchool') {
      return res.status(403).json({ error: 'Missing required request verification header.' });
    }
    const existing = readAdminCredential();
    if (existing) {
      return res.status(409).json({
        error: 'Super Admin password is already configured. Please sign in to change it.',
      });
    }
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || !isSuperAdminIdentifier(username)) {
      return res.status(403).json({ error: 'Username must match the authorized Super Admin account.' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    }
    const saved = writeAdminCredential(password);
    const session = issueAdminSessionToken();
    return res.json({
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
      updatedAt: saved.updatedAt,
    });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    if (req.headers['x-requested-with'] !== 'CreaneSchool') {
      return res.status(403).json({ error: 'Missing required request verification header.' });
    }
    const ip = getClientIp(req);
    const limitCheck = checkLoginRateLimit(ip);
    if (!limitCheck.allowed) {
      return res.status(429).json({
        error: `Too many sign-in attempts. Please wait ${limitCheck.retryAfterSec} seconds and try again.`,
      });
    }

    const cred = readAdminCredential();
    if (!cred) {
      return res.status(400).json({
        error: 'Admin password has not been set up yet. Create your password below.',
        code: 'NOT_INITIALIZED',
      });
    }

    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ error: 'Enter your Super Admin username and password.' });
    }

    const validUser = isSuperAdminIdentifier(username);
    const validPass = verifyPasswordScrypt(password, cred);
    if (!validUser || !validPass) {
      return res.status(401).json({ error: 'Invalid Super Admin username or password.' });
    }

    resetLoginRateLimit(ip);
    const session = issueAdminSessionToken();
    return res.json({
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
      username: SUPER_ADMIN_USERNAME,
      email: SUPER_ADMIN_EMAIL,
      updatedAt: cred.updatedAt,
    });
  });

  app.get('/api/admin/auth/verify', (req, res) => {
    const token = extractBearerToken(req);
    const payload = verifyAdminSessionToken(token);
    if (!payload) {
      return res.status(401).json({ ok: false, error: 'Session expired or invalid.' });
    }
    return res.json({
      ok: true,
      email: payload.sub,
      expiresAt: payload.exp,
    });
  });

  app.post('/api/admin/auth/change-password', async (req, res) => {
    if (req.headers['x-requested-with'] !== 'CreaneSchool') {
      return res.status(403).json({ error: 'Missing required request verification header.' });
    }

    const { currentPassword, newPassword, googleIdToken } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    }

    const bearer = extractBearerToken(req);
    const sessionPayload = verifyAdminSessionToken(bearer);
    const googleVerified =
      typeof googleIdToken === 'string' && googleIdToken.length > 20
        ? await verifyGoogleAdminIdToken(googleIdToken)
        : false;

    if (!sessionPayload && !googleVerified) {
      return res.status(401).json({
        error: 'Super Admin authentication required to change password. Please sign in again.',
      });
    }

    const existing = readAdminCredential();
    if (existing) {
      // If authenticated via password session (not Google override), require current password match
      if (!googleVerified) {
        if (typeof currentPassword !== 'string' || !currentPassword) {
          return res.status(400).json({ error: 'Enter your current password to confirm the change.' });
        }
        if (!verifyPasswordScrypt(currentPassword, existing)) {
          return res.status(401).json({ error: 'Current password is incorrect.' });
        }
      } else if (typeof currentPassword === 'string' && currentPassword.length > 0) {
        // If Google-signed-in user also typed current password, still verify it
        if (!verifyPasswordScrypt(currentPassword, existing)) {
          return res.status(401).json({ error: 'Current password is incorrect.' });
        }
      }
    }

    if (sessionPayload) {
      revokedSessionIds.add(sessionPayload.jti);
    }

    const saved = writeAdminCredential(newPassword);
    const freshSession = issueAdminSessionToken();
    return res.json({
      ok: true,
      token: freshSession.token,
      expiresAt: freshSession.expiresAt,
      updatedAt: saved.updatedAt,
      message: 'Super Admin password updated successfully.',
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const bearer = extractBearerToken(req);
    const payload = verifyAdminSessionToken(bearer);
    if (payload) {
      revokedSessionIds.add(payload.jti);
    }
    return res.json({ ok: true });
  });

  app.post('/api/whatsapp/absentee-alert', handleAbsenteeWebhook);
  app.post('/api/webhooks/absentee-alert', handleAbsenteeWebhook);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Creane School (CREANE01) server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
