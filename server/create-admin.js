// Create the owner account, or reset its password. The password is typed in
// (hidden), never passed on the command line or stored anywhere but as an
// argon2id hash.
//   npm run admin:create -- you@example.com
// It talks to the database in DATABASE_URL (for Railway, run it locally with the
// database's PUBLIC connection URL, see docs/RAILWAY.md, or use the setup token).
import { createInterface } from 'node:readline';
import { query, closeDb } from './db.js';
import { migrate } from './migrate.js';
import { hashPassword, passwordProblem, normEmail, emailOk } from './auth.js';

function ask(q, hidden = false) {
  return new Promise((res) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); res(a); });
  });
}

const email = normEmail(process.argv[2] || (await ask('Owner email: ')));
if (!emailOk(email)) { console.error('That is not a valid email address.'); process.exit(1); }
await migrate({ log: () => {} });
const existing = await query('SELECT id, email FROM admin_users');
const same = existing.find((u) => u.email === email);
if (existing.length && !same) {
  console.error(`An owner account already exists (${existing[0].email}). This portfolio has a single owner.`);
  await closeDb(); process.exit(1);
}
const pw = process.env.ADMIN_PASSWORD || (await ask(same ? 'New password (12+ characters): ' : 'Password (12+ characters): ', true));
const problem = passwordProblem(pw);
if (problem) { console.error(problem); await closeDb(); process.exit(1); }
if (!process.env.ADMIN_PASSWORD && (await ask('Repeat the password: ', true)) !== pw) { console.error('The passwords do not match.'); await closeDb(); process.exit(1); }
const hash = await hashPassword(pw);
if (same) {
  await query('UPDATE admin_users SET password_hash = ? WHERE id = ?', [hash, same.id]);
  await query('DELETE FROM admin_sessions WHERE user_id = ?', [same.id]);
  console.log(`Password updated for ${email}; all sessions were signed out.`);
} else {
  await query('INSERT INTO admin_users (email, password_hash) VALUES (?, ?)', [email, hash]);
  console.log(`Owner account created for ${email}. Sign in at /admin/.`);
}
await closeDb();
