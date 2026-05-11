import { list, get } from '@vercel/blob';

function send(res, status, body) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.json(body);
}

async function blobToJson(blob) {
  const pathname = blob.pathname || blob.key || blob.url;
  const result = await get(pathname, { access: 'private' });
  const text = await new Response(result.stream).text();
  return JSON.parse(text);
}

function mergeSession(session, event) {
  const patch = event.patch && typeof event.patch === 'object' ? event.patch : {};
  return {
    ...session,
    id: event.sessionId,
    startedAt: session.startedAt || patch.startedAt || event.receivedAt,
    updatedAt: event.receivedAt,
    lastEventType: event.eventType,
    ...patch
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return send(res, 200, { ok: true });
  if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'Method not allowed' });

  const expectedKey = process.env.LINGQUEST_ADMIN_KEY || '';
  if (expectedKey) {
    const provided = String(req.headers['x-admin-key'] || req.query.key || '');
    if (provided !== expectedKey) return send(res, 401, { ok: false, error: 'Unauthorized' });
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return send(res, 500, {
      ok: false,
      error: 'Missing BLOB_READ_WRITE_TOKEN. Create a Vercel Blob store and connect it to this project.'
    });
  }

  const events = [];
  let cursor;
  do {
    const page = await list({ prefix: 'lingquest/events/', limit: 1000, cursor });
    for (const blob of page.blobs || []) {
      try {
        const event = await blobToJson(blob);
        if (event && event.sessionId) events.push(event);
      } catch (e) {
        // Skip malformed or temporarily unavailable blobs.
      }
    }
    cursor = page.cursor;
  } while (cursor);

  events.sort((a, b) => String(a.receivedAt || '').localeCompare(String(b.receivedAt || '')));

  const byId = {};
  for (const event of events) {
    byId[event.sessionId] = mergeSession(byId[event.sessionId] || {}, event);
  }

  const sessions = Object.values(byId)
    .map(s => {
      if (Array.isArray(s.transcripts) && s.transcripts.length > 20) {
        s.transcripts = s.transcripts.slice(-20);
      }
      return s;
    })
    .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));

  return send(res, 200, {
    ok: true,
    count: sessions.length,
    eventCount: events.length,
    sessions,
    generatedAt: new Date().toISOString()
  });
}
