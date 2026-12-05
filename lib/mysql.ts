import mysql, { type Pool } from 'mysql2/promise';

const globalForMysql = globalThis as unknown as {
  __hmMysqlPool?: Pool;
};

/**
 * Returns a shared MySQL connection pool configured from environment variables.
 * Supports either MYSQL_URL or discrete MYSQL_HOST/USER/PASSWORD/DATABASE/PORT vars.
 */
export function getMysqlPool(): Pool {
  if (globalForMysql.__hmMysqlPool) {
    return globalForMysql.__hmMysqlPool;
  }

  const url = process.env.MYSQL_URL?.trim();
  const host = process.env.MYSQL_HOST?.trim() || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER?.trim();
  const password = process.env.MYSQL_PASSWORD ?? '';
  const database = process.env.MYSQL_DATABASE?.trim();
  const useSsl = process.env.MYSQL_SSL === 'true';

  if (!url && (!user || !database)) {
    throw new Error(
      'MySQL is not configured. Set MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD (or MYSQL_URL).'
    );
  }

  const pool = url
    ? mysql.createPool({
        uri: url,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      })
    : mysql.createPool({
        host,
        port: Number.isFinite(port) && port > 0 ? port : 3306,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      });

  globalForMysql.__hmMysqlPool = pool;
  return pool;
}
