// ── Central configuration ─────────────────────────────────────────
// Single source of truth for endpoints, model names and tunables.
// Environment variables are read at build-time via Vite (VITE_*)
// or at runtime inside Netlify Functions (process.env.*).

export const CONFIG = {
  // GitHub Models API (OpenAI-compatible, accepts GitHub PAT)
  copilot: {
    apiBase: 'https://models.inference.ai.azure.com',
    model: 'gpt-4o',                       // Available via GitHub Models
  },

  // Modes available to students
  modes: ['resume', 'interview', 'softskills'],

  // Embedding
  embedding: {
    model: 'Xenova/all-MiniLM-L6-v2',      // HuggingFace model id
    dimensions: 384,                        // output vector length
  },

  // RAG tunables
  rag: {
    chunkSize: 500,                         // chars per chunk
    chunkOverlap: 50,                       // overlap between chunks
    topK: 5,                                // results to retrieve
  },

  // Netlify Blobs store names
  blobStores: {
    sharedDocs: 'shared_docs',              // admin-uploaded material
    sessionDocs: 'session_docs',            // student per-session docs
    vectorIndex: 'vector_index',            // combined vector store
  },

  // Admin auth
  auth: {
    tokenExpiresIn: '2h',                   // JWT lifetime
  },
};
