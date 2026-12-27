// MySQL connection pool (mysql2). Only the server talks to the database.
import mysql from 'mysql2/promise';
import { config } from './config.js';

let pool = null;

// Connection settings from the URL. MySQL 8's default sign-in (caching_sha2_password)
// needs TLS or the server's RSA key on a first connection:
//   ?ssl=true      TLS with a verified certificate (managed MySQL with a public CA)
//   ?ssl=insecure  TLS without verifying the certificate (self-signed servers)
//   a *.railway.internal host (Railway's private, encrypted network) may fetch the
//   server's key; elsewhere only with DB_ALLOW_PUBLIC_KEY_RETRIEVAL=1.
export function connOptions(extra = {}) {
  if (!config.databaseUrl) throw new Error('DATABASE_URL (or MYSQL_URL) is not set');
  const u = new URL(config.databaseUrl);
  const sslMode = u.searchParams.get('ssl');
  const privateNet = /\.railway\.internal$/.test(u.hostname) || process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === '1';
  return {
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
    charset: 'utf8mb4',
    ssl: sslMode === 'true' ? { rejectUnauthorized: true } : sslMode === 'insecure' ? { rejectUnauthorized: false } : undefined,
    ...(privateNet && !sslMode ? { allowPublicKeyRetrieval: true } : {}),
    ...extra,
  };
}

export function db() {
  if (pool) return pool;
  pool = mysql.createPool(connOptions({
    waitForConnections: true,
    connectionLimit: 8,
    timezone: 'Z',
    dateStrings: ['DATE'],          // DATE columns stay 'YYYY-MM-DD'
    multipleStatements: false,      // only the migration runner enables it, on its own connection
  }));
  return pool;
}

export async function query(sql, params = []) {
  const [rows] = await db().query(sql, params);
  return rows;
}

// Run fn(conn) in a transaction.
export async function tx(fn) {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function closeDb() {
  if (pool) { await pool.end(); pool = null; }
}
