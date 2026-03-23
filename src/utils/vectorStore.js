// ── Vector store helpers (shared by Netlify Functions) ────────────
// Uses Netlify Blobs as the persistence layer and brute-force cosine
// similarity for search.  Designed for ≤ ~1 000 chunks which is more
// than enough for a career-counselling chatbot's document corpus.
//
// Blob layout — one blob per store ("shared_docs" / "session_docs"):
//   key   = storeName            (e.g. "shared_docs")
//   value = JSON array of { id, text, embedding[], metadata }

// ── Math helpers ─────────────────────────────────────────────────

export function cosineSimilarity(a, b) {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB) || 1);
}

// ── Chunking ─────────────────────────────────────────────────────

export function chunkText(text, size = 500, overlap = 50) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + size));
    start += size - overlap;
  }
  return chunks;
}
