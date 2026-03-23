// ── /api/ingest — chunk text → embed → store in Netlify Blobs ─────
import { getStore } from '@netlify/blobs';
import { v4 as uuidv4 } from 'uuid';

// ── Chunking helper ──────────────────────────────────────────────
function chunkText(text, size = 500, overlap = 50) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + size));
    start += size - overlap;
  }
  return chunks;
}

// ── Tiny TF-IDF-ish embedding (no external model needed) ────────
// Produces a fixed-length pseudo-embedding from word frequencies.
// This is intentionally simple so the function stays small and fast.
// For production quality, swap in @xenova/transformers.
function simpleEmbed(text, dims = 384) {
  const vec = new Float32Array(dims);
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/);
  for (const word of words) {
    // Hash word to a bucket
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = ((hash << 5) - hash + word.charCodeAt(i)) | 0;
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
  }
  // L2 normalise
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

  try {
    const { text, sessionId, collection = 'shared_docs' } = await req.json();

    if (!text || typeof text !== 'string') {
      return new Response(JSON.stringify({ error: 'text field required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const storeName = collection === 'session_docs' ? 'session_docs' : 'shared_docs';
    const store = getStore(storeName);

    // Load existing vectors
    let existing = [];
    try {
      existing = (await store.get('vectors', { type: 'json' })) || [];
    } catch { /* first write */ }

    // Chunk and embed
    const chunks = chunkText(text);
    const newEntries = chunks.map(chunk => ({
      id: uuidv4(),
      text: chunk,
      embedding: simpleEmbed(chunk),
      metadata: {
        sessionId: sessionId || null,
        ingestedAt: new Date().toISOString(),
      },
    }));

    // Merge and save
    const merged = [...existing, ...newEntries];
    await store.setJSON('vectors', merged);

    return new Response(JSON.stringify({
      success: true,
      chunksAdded: newEntries.length,
      totalChunks: merged.length,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Ingest function error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
