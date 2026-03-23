// ── /api/register — create a new user account ────────────────────
import { getStore } from '@netlify/blobs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: { 'Content-Type': 'application/json' },
    });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return new Response(JSON.stringify({ error: 'JWT_SECRET not configured' }), {
      status: 500, headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const { email, password } = await req.json();
    if (!email || !password) {
      return new Response(JSON.stringify({ error: 'Email and password required' }), {
        status: 400, headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return new Response(JSON.stringify({ error: 'Invalid email format' }), {
        status: 400, headers: { 'Content-Type': 'application/json' },
      });
    }
    if (password.length < 4) {
      return new Response(JSON.stringify({ error: 'Password must be at least 4 characters' }), {
        status: 400, headers: { 'Content-Type': 'application/json' },
      });
    }

    const store = getStore('users');
    let users = [];
    try { users = (await store.get('list', { type: 'json' })) || []; } catch {}

    if (users.find(u => u.email === email.toLowerCase())) {
      return new Response(JSON.stringify({ error: 'Email already registered' }), {
        status: 409, headers: { 'Content-Type': 'application/json' },
      });
    }

    const hash = await bcrypt.hash(password, 10);
    const user = { id: uuidv4(), email: email.toLowerCase(), passwordHash: hash, createdAt: new Date().toISOString() };
    users.push(user);
    await store.setJSON('list', users);

    const token = jwt.sign({ userId: user.id, email: user.email, role: 'user' }, secret, { expiresIn: '7d' });

    return new Response(JSON.stringify({ token, user: { id: user.id, email: user.email } }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Register error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { 'Content-Type': 'application/json' },
    });
  }
}
