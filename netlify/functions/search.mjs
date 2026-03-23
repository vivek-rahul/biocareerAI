// ── /api/search — semantic search over Netlify Blobs vector store ─
import { getStore } from '@netlify/blobs';

function cosineSimilarity(a, b) {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB) || 1);
}

async function loadVectors(storeName) {
  try {
    const store = getStore(storeName);
    const data = await store.get('vectors', { type: 'json' });
    return data || [];
  } catch {
    return [];
  }
}

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const { queryEmbedding, sessionId, topK = 5 } = await req.json();

    if (!queryEmbedding || !Array.isArray(queryEmbedding)) {
      return new Response(JSON.stringify({ error: 'queryEmbedding required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Load vectors from both shared and session stores
    const sharedVectors = await loadVectors('shared_docs');
    const sessionVectors = sessionId
      ? (await loadVectors('session_docs')).filter(v => v.metadata?.sessionId === sessionId)
      : [];

    const allVectors = [...sharedVectors, ...sessionVectors];

    if (allVectors.length === 0) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Score & rank
    const scored = allVectors
      .map(item => ({
        text: item.text,
        metadata: item.metadata,
        score: cosineSimilarity(queryEmbedding, item.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    return new Response(JSON.stringify({ results: scored }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Search function error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
