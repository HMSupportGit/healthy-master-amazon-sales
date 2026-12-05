import type { RowDataPacket } from 'mysql2/promise';
import { getMysqlPool } from './mysql';

export type StockRow = {
  key: string;
  sku: string;
  name: string;
  source: string;
  available: number;
  onHand: number | null;
};

let schemaReady: Promise<void> | null = null;

async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const pool = getMysqlPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS stock_snapshots (
          account VARCHAR(64) NOT NULL,
          day CHAR(10) NOT NULL,
          boundary VARCHAR(16) NOT NULL,
          checked_at VARCHAR(40) NOT NULL,
          items LONGTEXT NOT NULL,
          PRIMARY KEY (account, day, boundary)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

export async function recordStock(account: string, checkedAt: string, items: StockRow[]) {
  await ensureSchema();
  const pool = getMysqlPool();
  const day = checkedAt.slice(0, 10);
  const body = JSON.stringify(items);

  await pool.execute(
    `INSERT INTO stock_snapshots (account, day, boundary, checked_at, items)
     VALUES (?, ?, 'first', ?, ?)
     ON DUPLICATE KEY UPDATE
       items = IF(VALUES(checked_at) < checked_at, VALUES(items), items),
       checked_at = IF(VALUES(checked_at) < checked_at, VALUES(checked_at), checked_at)`,
    [account, day, checkedAt, body]
  );

  await pool.execute(
    `INSERT INTO stock_snapshots (account, day, boundary, checked_at, items)
     VALUES (?, ?, 'last', ?, ?)
     ON DUPLICATE KEY UPDATE
       items = IF(VALUES(checked_at) > checked_at, VALUES(items), items),
       checked_at = IF(VALUES(checked_at) > checked_at, VALUES(checked_at), checked_at)`,
    [account, day, checkedAt, body]
  );
}

type SnapshotDbRow = RowDataPacket & {
  checked_at: string;
  items: string;
};

type DayDbRow = RowDataPacket & {
  day: string;
};

export async function stockHistory(account: string, start: string, end: string) {
  await ensureSchema();
  const pool = getMysqlPool();

  const read = async (day: string, boundary: 'first' | 'last') => {
    const [rows] = await pool.execute<SnapshotDbRow[]>(
      'SELECT checked_at, items FROM stock_snapshots WHERE account = ? AND day = ? AND boundary = ? LIMIT 1',
      [account, day, boundary]
    );
    const row = rows[0];
    return row
      ? { checkedAt: row.checked_at, items: JSON.parse(row.items) as StockRow[] }
      : null;
  };

  const [opening, closing, [availableRows]] = await Promise.all([
    read(start, 'first'),
    read(end, 'last'),
    pool.execute<DayDbRow[]>(
      'SELECT DISTINCT day FROM stock_snapshots WHERE account = ? ORDER BY day DESC LIMIT 730',
      [account]
    ),
  ]);

  return {
    opening,
    closing,
    dates: availableRows.map((r) => r.day),
  };
}
