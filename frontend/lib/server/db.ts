import mysql from 'mysql2/promise';
import { APP_TIMEZONE, formatIsoInTimeZone } from '@/lib/timezone';

let pool: mysql.Pool | null = null;

export function getDbPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USERNAME || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_DATABASE || 'inerakt_saas',
      waitForConnections: true,
      connectionLimit: 15,
      maxIdle: 10,
      idleTimeout: 60000,
      queueLimit: 0,
      dateStrings: true, // keeps timestamps in predictable 'YYYY-MM-DD HH:mm:ss' format
      timezone: 'Z',
    });
    const rawPool = (pool as any).pool;
    if (rawPool && typeof rawPool.on === 'function') {
      rawPool.on('connection', (conn: any) => {
        conn.query("SET time_zone = '+00:00'");
      });
    }
  }
  return pool;
}

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const p = getDbPool();
  const [rows] = await p.query(sql, params);
  return rows as T[];
}

export async function queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export async function execute(
  sql: string,
  params: any[] = []
): Promise<{ insertId: number; affectedRows: number }> {
  const p = getDbPool();
  const [result] = await p.execute(sql, params);
  const r = result as mysql.ResultSetHeader;
  return {
    insertId: r.insertId,
    affectedRows: r.affectedRows,
  };
}

export async function withTransaction<T>(
  callback: (connection: mysql.PoolConnection) => Promise<T>
): Promise<T> {
  const p = getDbPool();
  const conn = await p.getConnection();
  await conn.beginTransaction();
  try {
    const res = await callback(conn);
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Format database timestamp string (stored in UTC) into ISO 8601 string in Atlanta (America/New_York) timezone or null
 */
export function toIsoString(dateVal: any): string | null {
  return formatIsoInTimeZone(dateVal, APP_TIMEZONE);
}

/**
 * Safe JSON parser for columns stored as longtext/json
 */
export function parseJson<T = any>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val as T;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}
