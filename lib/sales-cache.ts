import type { RowDataPacket } from 'mysql2/promise';
import type { SalesData, SalesDay } from './markets';
import { getMysqlPool } from './mysql';

let schemaReady: Promise<void> | null = null;

async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const pool = getMysqlPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS sales_daily_cache (
          market VARCHAR(16) NOT NULL,
          day CHAR(10) NOT NULL,
          currency VARCHAR(8) NOT NULL,
          sales DOUBLE NOT NULL DEFAULT 0,
          units INT NOT NULL DEFAULT 0,
          order_items INT NOT NULL DEFAULT 0,
          sessions INT NOT NULL DEFAULT 0,
          page_views INT NOT NULL DEFAULT 0,
          updated_at VARCHAR(40) NOT NULL,
          PRIMARY KEY (market, day)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS sales_reports_cache (
          market VARCHAR(16) NOT NULL,
          start_date CHAR(10) NOT NULL,
          end_date CHAR(10) NOT NULL,
          payload LONGTEXT NOT NULL,
          updated_at VARCHAR(40) NOT NULL,
          PRIMARY KEY (market, start_date, end_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

export async function saveSalesToDb(market: string, data: SalesData) {
  try {
    await ensureSchema();
    const pool = getMysqlPool();
    const now = new Date().toISOString();

    await pool.execute(
      `INSERT INTO sales_reports_cache (market, start_date, end_date, payload, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         payload = VALUES(payload),
         updated_at = VALUES(updated_at)`,
      [market, data.start, data.end, JSON.stringify(data), now]
    );

    if (data.days.length > 0) {
      const placeholders = data.days.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values: (string | number)[] = [];
      for (const d of data.days) {
        values.push(
          market,
          d.date.slice(0, 10),
          data.currency,
          d.sales,
          d.units,
          d.orderItems,
          d.sessions,
          d.pageViews,
          now
        );
      }
      await pool.execute(
        `INSERT INTO sales_daily_cache (market, day, currency, sales, units, order_items, sessions, page_views, updated_at)
         VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           currency = VALUES(currency),
           sales = VALUES(sales),
           units = VALUES(units),
           order_items = VALUES(order_items),
           sessions = VALUES(sessions),
           page_views = VALUES(page_views),
           updated_at = VALUES(updated_at)`,
        values
      );
    }
  } catch {
    // Non-fatal if MySQL is unavailable
  }
}

type ReportRow = RowDataPacket & { payload: string; updated_at: string };
type DailyRow = RowDataPacket & {
  day: string;
  currency: string;
  sales: number;
  units: number;
  order_items: number;
  sessions: number;
  page_views: number;
};
type BoundsRow = RowDataPacket & { min_day: string | null; max_day: string | null };

export async function readSalesFromDb(
  market: string,
  start: string,
  end: string
): Promise<SalesData | null> {
  try {
    await ensureSchema();
    const pool = getMysqlPool();
    const today = new Date().toISOString().slice(0, 10);

    // 1. Exact range match (includes full ASIN/SKU products breakdown)
    const [exactRows] = await pool.execute<ReportRow[]>(
      'SELECT payload, updated_at FROM sales_reports_cache WHERE market = ? AND start_date = ? AND end_date = ? LIMIT 1',
      [market, start, end]
    );
    const exact = exactRows[0];
    if (exact) {
      if (end < today || Date.now() - Date.parse(exact.updated_at) <= 30 * 60_000) {
        return JSON.parse(exact.payload) as SalesData;
      }
    }

    // 2. Sub-range slice from sales_daily_cache if covered by synced bounds
    const [boundsRows] = await pool.execute<BoundsRow[]>(
      'SELECT MIN(day) AS min_day, MAX(day) AS max_day FROM sales_daily_cache WHERE market = ?',
      [market]
    );
    const bounds = boundsRows[0];
    if (!bounds?.min_day || !bounds?.max_day) return null;
    if (start < bounds.min_day || end > bounds.max_day) return null;

    const [dayRows] = await pool.execute<DailyRow[]>(
      'SELECT day, currency, sales, units, order_items, sessions, page_views FROM sales_daily_cache WHERE market = ? AND day >= ? AND day <= ? ORDER BY day ASC',
      [market, start, end]
    );
    if (!dayRows.length) return null;

    const days: SalesDay[] = dayRows.map((r) => ({
      date: r.day,
      sales: Number(r.sales) || 0,
      units: Number(r.units) || 0,
      orderItems: Number(r.order_items) || 0,
      sessions: Number(r.sessions) || 0,
      pageViews: Number(r.page_views) || 0,
    }));

    return {
      currency: dayRows[0].currency,
      days,
      products: [],
      start,
      end,
      generatedAt: new Date().toISOString(),
      reportId: 'mysql-daily-cache',
    };
  } catch {
    return null;
  }
}
