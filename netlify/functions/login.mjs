// ── /api/login — authenticate a user ─────────────────────────────
import { getStore } from '@netlify/blobs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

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

    const store = getStore('users');
    let users = [];
    try { users = (await store.get('list', { type: 'json' })) || []; } catch {}

    const user = users.find(u => u.email === email.toLowerCase());
    if (!user) {
      return new Response(JSON.stringify({ error: 'Invalid email or password' }), {
        status: 401, headers: { 'Content-Type': 'application/json' },
      });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return new Response(JSON.stringify({ error: 'Invalid email or password' }), {
        status: 401, headers: { 'Content-Type': 'application/json' },
      });
    }

    const token = jwt.sign({ userId: user.id, email: user.email, role: 'user' }, secret, { expiresIn: '7d' });

    return new Response(JSON.stringify({ token, user: { id: user.id, email: user.email } }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Login error:', err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { 'Content-Type': 'application/json' },
    });
  }
}
