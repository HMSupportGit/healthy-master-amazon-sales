import type { RowDataPacket } from 'mysql2/promise';
import { getMysqlPool } from './mysql';

let schemaReady: Promise<void> | null = null;

async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const pool = getMysqlPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS stock_inward (
          account VARCHAR(64) NOT NULL,
          month CHAR(7) NOT NULL,
          sku VARCHAR(128) NOT NULL,
          qty INT NOT NULL DEFAULT 0,
          updated_at VARCHAR(40) NOT NULL,
          PRIMARY KEY (account, month, sku)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

type InwardRow = RowDataPacket & {
  sku: string;
  qty: number;
};

export async function getStockInward(
  account: string,
  month: string
): Promise<Record<string, number>> {
  await ensureSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.execute<InwardRow[]>(
    'SELECT sku, qty FROM stock_inward WHERE account = ? AND month = ?',
    [account, month]
  );
  const map: Record<string, number> = {};
  for (const row of rows) {
    map[row.sku] = Number(row.qty) || 0;
  }
  return map;
}

export async function upsertStockInward(
  account: string,
  month: string,
  sku: string,
  qty: number
) {
  await ensureSchema();
  const pool = getMysqlPool();
  const updatedAt = new Date().toISOString();
  await pool.execute(
    `INSERT INTO stock_inward (account, month, sku, qty, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       qty = VALUES(qty),
       updated_at = VALUES(updated_at)`,
    [account, month, sku, qty, updatedAt]
  );
  return { sku, qty, updatedAt };
}
