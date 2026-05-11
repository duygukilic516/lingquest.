import { put } from '@vercel/blob';

function send(res, status, body) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.json(body);
}

function safePatch(value) {
  const patch = value && typeof value === 'object' ? value : {};
  const copy = {};
  for (const [key, val] of Object.entries(patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    copy[key] = val;
  }
  return copy;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return send(res, 200, { ok: true });
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Method not allowed' });

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return send(res, 500, {
      ok: false,
      error: 'Missing BLOB_READ_WRITE_TOKEN. Create a Vercel Blob store and connect it to this project.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const eventType = String(body.eventType || 'event').slice(0, 80);
  let sessionId = String(body.sessionId || '').slice(0, 140).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!sessionId) sessionId = 's_' + Date.now() + '_' + Math.random().toString(16).slice(2);

  const now = new Date().toISOString();
  const patch = safePatch(body.patch);
  const event = {
    sessionId,
    eventType,
    patch,
    receivedAt: now,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    ipHint: String(req.headers['x-forwarded-for'] || '').split(',')[0].slice(0, 80)
  };

  const random = Math.random().toString(16).slice(2);
  const pathname = `lingquest/events/${now.replace(/[:.]/g, '-')}_${sessionId}_${eventType}_${random}.json`;

  await put(pathname, JSON.stringify(event), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
    cacheControlMaxAge: 0
  });

  return send(res, 200, { ok: true, stored: true, sessionId, pathname });
}
