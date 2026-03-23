// ── /api/admin-files — list, delete, and public access ───────────
// Routes:
//   GET    /api/admin-files         → list files (admin auth required)
//   DELETE /api/admin-files/:id     → delete a file + its vectors (admin auth required)
//   GET    /api/admin-files/public  → list filenames for users (no auth)
//   GET    /api/admin-files/:id/context → get text chunks for a file (no auth, for RAG)

import { getStore } from '@netlify/blobs';
import jwt from 'jsonwebtoken';

function verifyAdmin(req) {
  const secret = process.env.JWT_SECRET;
  const h = req.headers.get('authorization') || '';
  const t = h.replace(/^Bearer\s+/i, '');
  if (!t || !secret) return false;
  try { const p = jwt.verify(t, secret); return p.role === 'admin'; } catch { return false; }
}

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  });
}

export default async function handler(req) {
  const url = new URL(req.url);
  const pathParts = url.pathname.replace(/\/$/, '').split('/');
  // Possible paths:
  //   /api/admin-files          → parts ends with "admin-files"
  //   /api/admin-files/public   → parts ends with "public"
  //   /api/admin-files/:id      → parts ends with a UUID
  //   /api/admin-files/:id/context → parts ends with "context"
  const lastPart = pathParts[pathParts.length - 1];
  const secondLast = pathParts[pathParts.length - 2];

  const indexStore = getStore('admin_files');

  // ── GET /api/admin-files/public — public file list (no auth) ──
  if (req.method === 'GET' && lastPart === 'public') {
    let index = [];
    try { index = (await indexStore.get('index', { type: 'json' })) || []; } catch {}
    return jsonRes({ files: index.map(f => ({ id: f.id, filename: f.filename })) });
  }

  // ── GET /api/admin-files/:id/context — file chunks for RAG (no auth) ──
  if (req.method === 'GET' && lastPart === 'context') {
    const fileId = secondLast;
    const vecStore = getStore('shared_docs');
    let vectors = [];
    try { vectors = (await vecStore.get('vectors', { type: 'json' })) || []; } catch {}
    const chunks = vectors.filter(v => v.metadata?.fileId === fileId).map(v => v.text);
    return jsonRes({ context: chunks.join('\n\n') });
  }

  // ── Everything else requires admin auth ──
  if (!verifyAdmin(req)) return jsonRes({ error: 'Unauthorized' }, 401);

  // ── GET /api/admin-files — list all files ──
  if (req.method === 'GET') {
    let index = [];
    try { index = (await indexStore.get('index', { type: 'json' })) || []; } catch {}
    return jsonRes({ files: index });
  }

  // ── DELETE /api/admin-files/:id — delete file and its vectors ──
  if (req.method === 'DELETE' && lastPart !== 'admin-files') {
    const fileId = lastPart;

    // Remove vectors
    const vecStore = getStore('shared_docs');
    let vectors = [];
    try { vectors = (await vecStore.get('vectors', { type: 'json' })) || []; } catch {}
    const filtered = vectors.filter(v => v.metadata?.fileId !== fileId);
    await vecStore.setJSON('vectors', filtered);

    // Remove from index
    let index = [];
    try { index = (await indexStore.get('index', { type: 'json' })) || []; } catch {}
    const updated = index.filter(f => f.id !== fileId);
    await indexStore.setJSON('index', updated);

    return jsonRes({ success: true, removedVectors: vectors.length - filtered.length });
  }

  return jsonRes({ error: 'Method not allowed' }, 405);
}
