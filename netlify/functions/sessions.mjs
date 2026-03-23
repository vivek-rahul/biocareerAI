// ── /api/sessions — CRUD for user chat sessions ─────────────────
// Uses Netlify Blobs to store sessions per user.
// Routes:
//   GET  /api/sessions       → list sessions for the logged-in user
//   POST /api/sessions       → create a new session
//   GET  /api/sessions/:id   → get a single session
//   PUT  /api/sessions/:id   → update a session (messages, title, mode)
//   DELETE /api/sessions/:id → delete a session

import { getStore } from '@netlify/blobs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

function verifyUser(req) {
  const secret = process.env.JWT_SECRET;
  const h = req.headers.get('authorization') || '';
  const t = h.replace(/^Bearer\s+/i, '');
  if (!t || !secret) return null;
  try { return jwt.verify(t, secret); } catch { return null; }
}

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  });
}

export default async function handler(req) {
  const payload = verifyUser(req);
  if (!payload) return jsonRes({ error: 'Unauthorized' }, 401);

  const url = new URL(req.url);
  // Extract session ID from path: /api/sessions/:id or /.netlify/functions/sessions/:id
  const pathParts = url.pathname.replace(/\/$/, '').split('/');
  const lastPart = pathParts[pathParts.length - 1];
  const sessionId = (lastPart !== 'sessions') ? lastPart : null;

  const store = getStore('sessions');
  const userKey = `user_${payload.userId}`;

  // Helper: load all sessions for this user
  async function loadUserSessions() {
    try { return (await store.get(userKey, { type: 'json' })) || {}; } catch { return {}; }
  }

  // Helper: save all sessions for this user
  async function saveUserSessions(sessions) {
    await store.setJSON(userKey, sessions);
  }

  try {
    // ── GET /api/sessions — list all sessions ──
    if (req.method === 'GET' && !sessionId) {
      const all = await loadUserSessions();
      const sessions = Object.values(all)
        .map(s => ({
          id: s.id,
          title: s.title || 'Untitled',
          mode: s.mode || 'resume',
          updatedAt: s.updatedAt || s.createdAt || '',
          messageCount: (s.messages || []).length,
        }))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      return jsonRes({ sessions });
    }

    // ── POST /api/sessions — create new session ──
    if (req.method === 'POST' && !sessionId) {
      const { mode = 'resume' } = await req.json();
      const id = uuidv4();
      const session = {
        id,
        userId: payload.userId,
        mode,
        title: 'New Chat',
        messages: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const all = await loadUserSessions();
      all[id] = session;
      await saveUserSessions(all);
      return jsonRes(session);
    }

    // ── GET /api/sessions/:id — get one session ──
    if (req.method === 'GET' && sessionId) {
      const all = await loadUserSessions();
      const session = all[sessionId];
      if (!session) return jsonRes({ error: 'Session not found' }, 404);
      return jsonRes(session);
    }

    // ── PUT /api/sessions/:id — update session ──
    if (req.method === 'PUT' && sessionId) {
      const all = await loadUserSessions();
      const existing = all[sessionId];
      if (!existing) return jsonRes({ error: 'Session not found' }, 404);

      const { messages, title, mode } = await req.json();
      if (messages) existing.messages = messages;
      if (title) existing.title = title;
      if (mode) existing.mode = mode;
      existing.updatedAt = new Date().toISOString();

      all[sessionId] = existing;
      await saveUserSessions(all);
      return jsonRes(existing);
    }

    // ── DELETE /api/sessions/:id — delete session ──
    if (req.method === 'DELETE' && sessionId) {
      const all = await loadUserSessions();
      delete all[sessionId];
      await saveUserSessions(all);
      return jsonRes({ success: true });
    }

    return jsonRes({ error: 'Method not allowed' }, 405);
  } catch (err) {
    console.error('Sessions error:', err);
    return jsonRes({ error: err.message }, 500);
  }
}
