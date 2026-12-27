// Applies server/migrations/*.sql in name order, each once (recorded in
// schema_migrations). Safe to run on every start.
//   npm run db:migrate            apply pending migrations
//   npm run db:seed               + insert the starter content into empty tables
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import mysql from 'mysql2/promise';
import { connOptions } from './db.js';

const here = dirname(fileURLToPath(import.meta.url));

async function connect() {
  return mysql.createConnection(connOptions({ multipleStatements: true }));
}

export async function migrate({ log = console.log } = {}) {
  const conn = await connect();
  try {
    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(190) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const [done] = await conn.query('SELECT name FROM schema_migrations');
    const applied = new Set(done.map((r) => r.name));
    const files = readdirSync(join(here, 'migrations')).filter((f) => /^\d+.*\.sql$/.test(f)).sort();
    let n = 0;
    for (const f of files) {
      if (applied.has(f)) continue;
      log(`migrate: applying ${f}`);
      // MySQL DDL commits implicitly, so a failed file is reported and stops the run.
      await conn.query(readFileSync(join(here, 'migrations', f), 'utf8'));
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [f]);
      n++;
    }
    log(n ? `migrate: ${n} migration(s) applied` : 'migrate: database is up to date');
  } finally {
    await conn.end();
  }
}

export async function seed({ log = console.log } = {}) {
  const conn = await connect();
  try {
    const [[{ c }]] = await conn.query('SELECT (SELECT COUNT(*) FROM projects) + (SELECT COUNT(*) FROM site_content) + (SELECT COUNT(*) FROM skills) + (SELECT COUNT(*) FROM social_links) AS c');
    if (c > 0) { log('seed: content already exists; nothing inserted'); return; }
    await conn.query(readFileSync(join(here, 'seed.sql'), 'utf8'));
    log('seed: starter content inserted');
  } finally {
    await conn.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  migrate()
    .then(() => (process.argv.includes('--seed') ? seed() : null))
    .catch((e) => { console.error('migrate failed:', e.message); process.exitCode = 1; });
}
