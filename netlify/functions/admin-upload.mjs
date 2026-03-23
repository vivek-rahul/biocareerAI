// ── /api/admin-upload — JWT-gated file ingest into shared_docs ────
import jwt from 'jsonwebtoken';
import { getStore } from '@netlify/blobs';
import { v4 as uuidv4 } from 'uuid';

function chunkText(text, size = 500, overlap = 50) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + size));
    start += size - overlap;
  }
  return chunks;
}

function simpleEmbed(text, dims = 384) {
  const vec = new Float32Array(dims);
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/);
  for (const word of words) {
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = ((hash << 5) - hash + word.charCodeAt(i)) | 0;
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
  }
  let mag = 0;
  for (let i = 0; i < dims; i++) mag += vec[i] * vec[i];
  mag = Math.sqrt(mag) || 1;
  for (let i = 0; i < dims; i++) vec[i] /= mag;
  return Array.from(vec);
}

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Verify JWT
  const secret = process.env.JWT_SECRET;
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');

  if (!token || !secret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    jwt.verify(token, secret);
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid or expired token' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const { text, filename = 'unknown' } = await req.json();

    if (!text) {
      return new Response(JSON.stringify({ error: 'text field required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const fileId = uuidv4();
    const store = getStore('shared_docs');
    let existing = [];
    try {
      existing = (await store.get('vectors', { type: 'json' })) || [];
    } catch { /* first write */ }

    const chunks = chunkText(text);
    const newEntries = chunks.map(chunk => ({
      id: uuidv4(),
      text: chunk,
      embedding: simpleEmbed(chunk),
      metadata: {
        fileId,
        filename,
        source: 'admin',
        ingestedAt: new Date().toISOString(),
      },
    }));

    const merged = [...existing, ...newEntries];
    await store.setJSON('vectors', merged);

    // Track file in admin_files index
    const indexStore = getStore('admin_files');
    let index = [];
    try { index = (await indexStore.get('index', { type: 'json' })) || []; } catch {}
    index.push({ id: fileId, filename, chunks: newEntries.length, uploadedAt: new Date().toISOString() });
    await indexStore.setJSON('index', index);

    return new Response(JSON.stringify({
      success: true,
      fileId,
      filename,
      chunksAdded: newEntries.length,
      totalChunks: merged.length,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Admin upload error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
