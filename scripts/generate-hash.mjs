#!/usr/bin/env node
// ── Generate a bcrypt hash for the admin password ────────────────
// Usage:  node scripts/generate-hash.js <password>
// Output: the hash to put into the ADMIN_PASSWORD_HASH env var.

import bcrypt from 'bcryptjs';

const password = process.argv[2];
if (!password) {
  console.error('Usage: node scripts/generate-hash.js <password>');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 10);
console.log('\nSet this as your ADMIN_PASSWORD_HASH environment variable:\n');
console.log(hash);
console.log();
