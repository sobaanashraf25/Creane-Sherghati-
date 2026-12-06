import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h.includes(':')) {
    // Block all IPv6 literals (including ::1, ::ffff:127.0.0.1, fc00::/7, fe80::/10)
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
  // Block decimal/octal/hex obfuscated IP literals (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(h) || /^0\d+\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  // Require a valid public domain with a dot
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

    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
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
