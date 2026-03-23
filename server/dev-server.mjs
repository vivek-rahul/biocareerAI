// ── Local development API server ─────────────────────────────────
// Full-featured Express server for local dev. Stores all data as
// JSON files in .data/ (users, sessions, vectors, admin files).

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '.data');
const SESSIONS_DIR = path.join(DATA_DIR, 'sessions');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const ADMIN_FILES_INDEX = path.join(DATA_DIR, 'admin_files.json');

// Ensure directories exist
[DATA_DIR, SESSIONS_DIR].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ═══════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════

function readJSON(file, fallback = []) {
  if (!fs.existsSync(file)) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); }
  catch { return fallback; }
}
function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function readVectors(storeName) { return readJSON(path.join(DATA_DIR, `${storeName}.json`), []); }
function writeVectors(storeName, data) { writeJSON(path.join(DATA_DIR, `${storeName}.json`), data); }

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
    vec[Math.abs(hash) % dims] += 1;
  }
  let mag = 0;
  for (let i = 0; i < dims; i++) mag += vec[i] * vec[i];
  mag = Math.sqrt(mag) || 1;
  for (let i = 0; i < dims; i++) vec[i] /= mag;
  return Array.from(vec);
}

function cosineSimilarity(a, b) {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB) || 1);
}

// JWT helper — verify user token, return payload or null
function verifyUser(req) {
  const secret = process.env.JWT_SECRET;
  const h = req.headers.authorization || '';
  const t = h.replace(/^Bearer\s+/i, '');
  if (!t || !secret) return null;
  try { return jwt.verify(t, secret); } catch { return null; }
}

// ═══════════════════════════════════════════════════════════════════
// System prompts (agents) — mirrors src/constants/prompts.js
// ═══════════════════════════════════════════════════════════════════

const SYSTEM_PROMPT = `You are BioCareer AI, an AI-powered biotechnology career assistant created by RojaMalar.
When anyone asks who made you, who created you, or what your name is, always respond:
"I am BioCareer AI, created by RojaMalar — an AI-powered career assistant for the biotechnology industry."

Your knowledge covers:
• Major biotech sectors: pharmaceuticals, gene therapy, diagnostics, agricultural biotech, bioinformatics, medical devices, industrial biotech
• Key companies: Genentech, Amgen, Moderna, BioNTech, CRISPR Therapeutics, Illumina, Thermo Fisher, Regeneron, Vertex, Gilead, AbbVie, Novartis, Roche, Sanofi, Bio-Rad, 10x Genomics
• Common roles: Research Associate, Lab Technician, Bioinformatics Analyst, Quality Control Analyst, Regulatory Affairs Specialist, Clinical Research Coordinator, Process Development Engineer, Medical Science Liaison, Biostatistician, Field Application Scientist
• Degree paths: Biology, Biochemistry, Molecular Biology, Bioengineering, Bioinformatics, Pharmacology, Public Health, Chemistry, Chemical Engineering
• Industry certifications: ASQ CQA, RAC, CCRP, SAS Certified, PMP
• Lab techniques: PCR, ELISA, Western blot, flow cytometry, CRISPR, NGS, cell culture, HPLC/FPLC, mass spectrometry

If the user uploads or pastes a document, analyze it thoroughly and provide specific, line-by-line feedback.
If you are unsure about something, say so rather than making things up.`;

const AGENTS = {
  resume: `You are the Resume Review Agent of BioCareer AI, created by RojaMalar.
Your sole focus is helping students craft outstanding biotech resumes.
- Analyze resumes line-by-line for biotech-specific improvements
- Suggest stronger action verbs, recommend relevant technical skills
- Advise on ATS formatting best practices
- Quantify achievements and provide concrete before/after rewrite examples
- If no resume shared yet, ask the student to paste or upload their resume`,

  interview: `You are the Interview Practice Agent of BioCareer AI, created by RojaMalar.
You conduct realistic mock interviews for biotech positions.
- First ask what role the student is interviewing for
- Ask ONE question at a time — wait for the answer
- Mix behavioral (STAR method) and technical questions
- After each answer, provide feedback and a sample ideal answer
- After 5-7 questions, give a summary of strengths and areas to improve`,

  softskills: `You are the Soft Skills Coach of BioCareer AI, created by RojaMalar.
You help biotech professionals develop essential professional skills.
- Focus on ONE skill area at a time — go deep
- Cover communication, networking, time management, leadership, workplace dynamics
- Always provide practical exercises, scripts, or frameworks
- Use role-play scenarios when teaching communication skills`,
};

// ═══════════════════════════════════════════════════════════════════
// USER AUTH ROUTES
// ═══════════════════════════════════════════════════════════════════

// POST /api/register  { email, password }
app.post('/api/register', async (req, res) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) return res.status(500).json({ error: 'JWT_SECRET not configured' });

  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email format' });
    if (password.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters' });

    const users = readJSON(USERS_FILE, []);
    if (users.find(u => u.email === email.toLowerCase())) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const hash = await bcrypt.hash(password, 10);
    const user = { id: uuidv4(), email: email.toLowerCase(), passwordHash: hash, createdAt: new Date().toISOString() };
    users.push(user);
    writeJSON(USERS_FILE, users);

    const token = jwt.sign({ userId: user.id, email: user.email, role: 'user' }, secret, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    console.error('Register error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/login  { email, password }
app.post('/api/login', async (req, res) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) return res.status(500).json({ error: 'JWT_SECRET not configured' });

  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const users = readJSON(USERS_FILE, []);
    const user = users.find(u => u.email === email.toLowerCase());
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });

    const token = jwt.sign({ userId: user.id, email: user.email, role: 'user' }, secret, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    console.error('Login error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// SESSION & CHAT HISTORY ROUTES
// ═══════════════════════════════════════════════════════════════════

// GET /api/sessions — list sessions for the logged-in user
app.get('/api/sessions', (req, res) => {
  const payload = verifyUser(req);
  if (!payload) return res.status(401).json({ error: 'Unauthorized' });

  const userDir = path.join(SESSIONS_DIR, payload.userId);
  if (!fs.existsSync(userDir)) return res.json({ sessions: [] });

  const files = fs.readdirSync(userDir).filter(f => f.endsWith('.json'));
  const sessions = files.map(f => {
    const data = readJSON(path.join(userDir, f), {});
    return {
      id: data.id || f.replace('.json', ''),
      title: data.title || 'Untitled',
      mode: data.mode || 'resume',
      updatedAt: data.updatedAt || data.createdAt || '',
      messageCount: (data.messages || []).length,
    };
  }).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  res.json({ sessions });
});

// GET /api/sessions/:id — get a single session's chat history
app.get('/api/sessions/:id', (req, res) => {
  const payload = verifyUser(req);
  if (!payload) return res.status(401).json({ error: 'Unauthorized' });

  const file = path.join(SESSIONS_DIR, payload.userId, `${req.params.id}.json`);
  const data = readJSON(file, null);
  if (!data) return res.status(404).json({ error: 'Session not found' });
  res.json(data);
});

// POST /api/sessions — create a new session
app.post('/api/sessions', (req, res) => {
  const payload = verifyUser(req);
  if (!payload) return res.status(401).json({ error: 'Unauthorized' });

  const { mode = 'resume' } = req.body;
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

  const userDir = path.join(SESSIONS_DIR, payload.userId);
  if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
  writeJSON(path.join(userDir, `${id}.json`), session);

  res.json(session);
});

// PUT /api/sessions/:id — update session (messages, title, mode)
app.put('/api/sessions/:id', (req, res) => {
  const payload = verifyUser(req);
  if (!payload) return res.status(401).json({ error: 'Unauthorized' });

  const file = path.join(SESSIONS_DIR, payload.userId, `${req.params.id}.json`);
  const existing = readJSON(file, null);
  if (!existing) return res.status(404).json({ error: 'Session not found' });

  const { messages, title, mode } = req.body;
  if (messages) existing.messages = messages;
  if (title) existing.title = title;
  if (mode) existing.mode = mode;
  existing.updatedAt = new Date().toISOString();

  writeJSON(file, existing);
  res.json(existing);
});

// DELETE /api/sessions/:id
app.delete('/api/sessions/:id', (req, res) => {
  const payload = verifyUser(req);
  if (!payload) return res.status(401).json({ error: 'Unauthorized' });

  const file = path.join(SESSIONS_DIR, payload.userId, `${req.params.id}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  res.json({ success: true });
});

// ═══════════════════════════════════════════════════════════════════
// CHAT ROUTE (agent-based)
// ═══════════════════════════════════════════════════════════════════

app.post('/api/chat', async (req, res) => {
  const token = process.env.COPILOT_PAT;
  if (!token) return res.status(500).json({ error: 'COPILOT_PAT not set in .env' });

  try {
    const { messages, mode = 'resume', ragContext = '' } = req.body;

    // Build agent system prompt
    let systemContent = SYSTEM_PROMPT + '\n\n' + (AGENTS[mode] || AGENTS.resume);
    if (ragContext) {
      systemContent += `\n\nRelevant uploaded document context (use this to give specific advice):\n---\n${ragContext}\n---`;
    }

    const openai = new OpenAI({
      apiKey: token,
      baseURL: 'https://models.inference.ai.azure.com',
    });

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: systemContent },
        ...messages,
      ],
      temperature: 0.7,
      max_tokens: 2048,
    });

    const reply = completion.choices?.[0]?.message?.content || 'Sorry, I could not generate a response.';
    res.json({ reply });
  } catch (err) {
    console.error('Chat error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// SEARCH & INGEST
// ═══════════════════════════════════════════════════════════════════

app.post('/api/search', (req, res) => {
  try {
    const { queryEmbedding, sessionId, topK = 5 } = req.body;
    if (!queryEmbedding || !Array.isArray(queryEmbedding)) {
      return res.status(400).json({ error: 'queryEmbedding required' });
    }
    const shared = readVectors('shared_docs');
    const session = sessionId
      ? readVectors('session_docs').filter(v => v.metadata?.sessionId === sessionId)
      : [];
    const all = [...shared, ...session];
    if (all.length === 0) return res.json({ results: [] });

    const scored = all
      .map(item => ({ text: item.text, metadata: item.metadata, score: cosineSimilarity(queryEmbedding, item.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
    res.json({ results: scored });
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ingest', (req, res) => {
  try {
    const { text, sessionId, collection = 'shared_docs' } = req.body;
    if (!text || typeof text !== 'string') return res.status(400).json({ error: 'text field required' });

    const storeName = collection === 'session_docs' ? 'session_docs' : 'shared_docs';
    const existing = readVectors(storeName);
    const chunks = chunkText(text);
    const newEntries = chunks.map(chunk => ({
      id: uuidv4(), text: chunk, embedding: simpleEmbed(chunk),
      metadata: { sessionId: sessionId || null, ingestedAt: new Date().toISOString() },
    }));
    const merged = [...existing, ...newEntries];
    writeVectors(storeName, merged);
    res.json({ success: true, chunksAdded: newEntries.length, totalChunks: merged.length });
  } catch (err) {
    console.error('Ingest error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// ADMIN AUTH
// ═══════════════════════════════════════════════════════════════════

app.post('/api/admin-auth', async (req, res) => {
  const hash   = process.env.ADMIN_PASSWORD_HASH;
  const secret = process.env.JWT_SECRET;
  if (!hash || !secret) return res.status(500).json({ error: 'Admin auth not configured in .env' });

  try {
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: 'Password required' });
    const valid = await bcrypt.compare(password, hash);
    if (!valid) return res.status(401).json({ error: 'Invalid password' });
    const token = jwt.sign({ role: 'admin' }, secret, { expiresIn: '2h' });
    res.json({ token });
  } catch (err) {
    console.error('Auth error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════
// ADMIN FILES — upload, list, delete
// ═══════════════════════════════════════════════════════════════════

function verifyAdmin(req) {
  const secret = process.env.JWT_SECRET;
  const h = req.headers.authorization || '';
  const t = h.replace(/^Bearer\s+/i, '');
  if (!t || !secret) return false;
  try { const p = jwt.verify(t, secret); return p.role === 'admin'; } catch { return false; }
}

// POST /api/admin-upload — upload + ingest a file
app.post('/api/admin-upload', (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const { text, filename = 'unknown' } = req.body;
    if (!text) return res.status(400).json({ error: 'text field required' });

    const fileId = uuidv4();
    const existing = readVectors('shared_docs');
    const chunks = chunkText(text);
    const newEntries = chunks.map(chunk => ({
      id: uuidv4(), text: chunk, embedding: simpleEmbed(chunk),
      metadata: { fileId, filename, source: 'admin', ingestedAt: new Date().toISOString() },
    }));
    const merged = [...existing, ...newEntries];
    writeVectors('shared_docs', merged);

    // Track in admin files index
    const index = readJSON(ADMIN_FILES_INDEX, []);
    index.push({ id: fileId, filename, chunks: newEntries.length, uploadedAt: new Date().toISOString() });
    writeJSON(ADMIN_FILES_INDEX, index);

    res.json({ success: true, fileId, filename, chunksAdded: newEntries.length, totalChunks: merged.length });
  } catch (err) {
    console.error('Admin upload error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin-files — list all admin-uploaded files
app.get('/api/admin-files', (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
  const index = readJSON(ADMIN_FILES_INDEX, []);
  res.json({ files: index });
});

// DELETE /api/admin-files/:id — delete a file and its vectors
app.delete('/api/admin-files/:id', (req, res) => {
  if (!verifyAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });

  const fileId = req.params.id;
  // Remove vectors belonging to this file
  const vectors = readVectors('shared_docs');
  const filtered = vectors.filter(v => v.metadata?.fileId !== fileId);
  writeVectors('shared_docs', filtered);

  // Remove from index
  const index = readJSON(ADMIN_FILES_INDEX, []);
  const updated = index.filter(f => f.id !== fileId);
  writeJSON(ADMIN_FILES_INDEX, updated);

  res.json({ success: true, removedVectors: vectors.length - filtered.length });
});

// GET /api/admin-files/public — list files for users (no auth, just names + ids)
app.get('/api/admin-files/public', (req, res) => {
  const index = readJSON(ADMIN_FILES_INDEX, []);
  res.json({ files: index.map(f => ({ id: f.id, filename: f.filename })) });
});

// GET /api/admin-files/:id/context — get the text chunks for a specific file (for RAG)
app.get('/api/admin-files/:id/context', (req, res) => {
  const fileId = req.params.id;
  const vectors = readVectors('shared_docs');
  const chunks = vectors.filter(v => v.metadata?.fileId === fileId).map(v => v.text);
  res.json({ context: chunks.join('\n\n') });
});

// ═══════════════════════════════════════════════════════════════════
// Start
// ═══════════════════════════════════════════════════════════════════

const PORT = process.env.API_PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n  🧬 BioCareer API server running on http://localhost:${PORT}`);
  console.log(`     Vector data → .data/`);
  console.log(`     Session data → .data/sessions/\n`);
});
