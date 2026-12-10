import type { RowDataPacket } from 'mysql2/promise';
import { AmazonError } from './amazon';
import { getMysqlPool } from './mysql';

const IN_MARKETPLACE_ID = 'A21TJRUUN4KGV';
const EU_ENDPOINT = 'https://sellingpartnerapi-eu.amazon.com';

let tokenCache: { value: string; expires: number } | null = null;
let vendorSchemaReady: Promise<void> | null = null;

async function ensureVendorSchema() {
  if (!vendorSchemaReady) {
    vendorSchemaReady = (async () => {
      const pool = getMysqlPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS vendor_reports_cache (
          start_date CHAR(10) NOT NULL,
          end_date CHAR(10) NOT NULL,
          payload LONGTEXT NOT NULL,
          fetched_at VARCHAR(40) NOT NULL,
          PRIMARY KEY (start_date, end_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      vendorSchemaReady = null;
      throw err;
    });
  }
  await vendorSchemaReady;
}

async function vendorAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expires > Date.now()) {
    return tokenCache.value;
  }
  const refresh = process.env.AMAZON_REFRESH_TOKEN_VENDOR?.trim();
  const clientId =
    process.env.AMAZON_CLIENT_ID_VENDOR?.trim() ||
    process.env.AMAZON_CLIENT_ID_IN?.trim() ||
    process.env.AMAZON_CLIENT_ID?.trim();
  const clientSecret =
    process.env.AMAZON_CLIENT_SECRET_VENDOR?.trim() ||
    process.env.AMAZON_CLIENT_SECRET_IN?.trim() ||
    process.env.AMAZON_CLIENT_SECRET?.trim();

  if (!refresh || !clientId || !clientSecret) {
    throw new AmazonError(
      503,
      'Amazon Now / Vendor credentials are not configured on this server (AMAZON_REFRESH_TOKEN_VENDOR).'
    );
  }

  const response = await fetch('https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refresh,
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new AmazonError(
      response.status,
      'Amazon Vendor authentication failed. Check AMAZON_REFRESH_TOKEN_VENDOR.'
    );
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  tokenCache = {
    value: data.access_token,
    expires: Date.now() + (data.expires_in - 120) * 1000,
  };
  return data.access_token;
}

async function vendorFetch<T>(path: string, body?: unknown): Promise<T> {
  const token = await vendorAccessToken();
  const response = await fetch(`${EU_ENDPOINT}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'x-amz-access-token': token,
      'User-Agent': 'HealthyMasterSales/1.0 (Language=JavaScript)',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    const msg =
      response.status === 403
        ? 'Amazon Vendor denied access. Ensure Vendor Retail Analytics / Vendor Orders roles are approved and authorized.'
        : response.status === 429
          ? 'Amazon Vendor rate limit reached. Retry shortly.'
          : `Amazon Vendor request failed (${response.status}).`;
    throw new AmazonError(
      response.status,
      msg,
      response.headers.get('x-amzn-RequestId') ?? undefined
    );
  }
  return response.json() as Promise<T>;
}

export async function getVendorOrders(start: string, end: string) {
  type PoItem = {
    purchaseOrderNumber: string;
    purchaseOrderState: string;
    orderDetails?: {
      purchaseOrderDate?: string;
      items?: Array<{
        vendorProductIdentifier?: string;
        amazonProductIdentifier?: string;
        orderedQuantity?: { amount?: number };
        netCost?: { amount?: string; currencyCode?: string };
      }>;
    };
  };

  const allOrders: PoItem[] = [];
  let nextToken: string | undefined;

  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      createdAfter: `${start}T00:00:00Z`,
      createdBefore: `${end}T23:59:59Z`,
      limit: '100',
      ...(nextToken ? { nextToken } : {}),
    });
    const data = await vendorFetch<{
      payload?: {
        pagination?: { nextToken?: string };
        orders?: PoItem[];
      };
    }>(`/vendor/orders/v1/purchaseOrders?${params}`);

    if (data.payload?.orders?.length) {
      allOrders.push(...data.payload.orders);
    }
    nextToken = data.payload?.pagination?.nextToken;
    if (!nextToken) break;
  }

  let totalUnits = 0;
  let totalCost = 0;
  const rows = allOrders.map((o) => {
    const items = o.orderDetails?.items ?? [];
    const units = items.reduce((s, i) => s + (i.orderedQuantity?.amount ?? 0), 0);
    const cost = items.reduce(
      (s, i) => s + Number(i.netCost?.amount ?? 0) * (i.orderedQuantity?.amount ?? 0),
      0
    );
    totalUnits += units;
    totalCost += cost;
    return {
      poNumber: o.purchaseOrderNumber,
      state: o.purchaseOrderState,
      date: o.orderDetails?.purchaseOrderDate?.slice(0, 10) ?? '',
      itemsCount: items.length,
      units,
      cost,
    };
  });

  return {
    orders: rows,
    totalOrders: rows.length,
    totalUnits,
    totalCost,
    currency: 'INR',
    checkedAt: new Date().toISOString(),
  };
}

type VendorCacheRow = RowDataPacket & { payload: string; fetched_at: string };

export async function createVendorSalesReport(start: string, end: string) {
  try {
    await ensureVendorSchema();
    const pool = getMysqlPool();
    const [rows] = await pool.execute<VendorCacheRow[]>(
      'SELECT payload, fetched_at FROM vendor_reports_cache WHERE start_date = ? AND end_date = ? LIMIT 1',
      [start, end]
    );
    const cached = rows[0];
    const today = new Date().toISOString().slice(0, 10);
    if (cached && (end < today || Date.now() - Date.parse(cached.fetched_at) <= 30 * 60_000)) {
      return { reportId: `cached:${start}:${end}`, cached: true };
    }
  } catch {
    // Continue to Amazon if MySQL is unavailable
  }

  const spanDays = Math.round((Date.parse(end) - Date.parse(start)) / 86400_000) + 1;
  const [ey, em] = end.split('-').map(Number);
  const monthLastDay = new Date(Date.UTC(ey, em, 0)).toISOString().slice(0, 10);
  const isFullMonth = start.slice(0, 7) === end.slice(0, 7) && start.endsWith('-01') && end === monthLastDay;
  const reportPeriod = spanDays <= 15 ? 'DAY' : isFullMonth ? 'MONTH' : 'WEEK';

  return vendorFetch<{ reportId: string }>('/reports/2021-06-30/reports', {
    reportType: 'GET_VENDOR_SALES_REPORT',
    marketplaceIds: [IN_MARKETPLACE_ID],
    dataStartTime: `${start}T00:00:00Z`,
    dataEndTime: `${end}T23:59:59Z`,
    reportOptions: {
      reportPeriod,
      distributorView: 'MANUFACTURING',
      sellingProgram: 'RETAIL',
    },
  });
}

export async function getVendorSalesReport(reportId: string) {
  if (reportId.startsWith('cached:')) {
    const [, start, end] = reportId.split(':');
    await ensureVendorSchema();
    const pool = getMysqlPool();
    const [rows] = await pool.execute<VendorCacheRow[]>(
      'SELECT payload FROM vendor_reports_cache WHERE start_date = ? AND end_date = ? LIMIT 1',
      [start, end]
    );
    if (rows[0]) {
      return {
        report: { reportId, processingStatus: 'DONE' },
        data: JSON.parse(rows[0].payload) as { products: unknown[] },
      };
    }
  }

  const r = await vendorFetch<{
    reportId: string;
    processingStatus: string;
    reportDocumentId?: string;
    dataStartTime?: string;
    dataEndTime?: string;
  }>(`/reports/2021-06-30/reports/${encodeURIComponent(reportId)}`);

  if (r.processingStatus !== 'DONE' || !r.reportDocumentId) {
    return { report: r, data: null };
  }

  const doc = await vendorFetch<{ url: string; compressionAlgorithm?: string }>(
    `/reports/2021-06-30/documents/${encodeURIComponent(r.reportDocumentId)}`
  );
  const res = await fetch(doc.url, { signal: AbortSignal.timeout(25000) });
  if (!res.ok || !res.body) {
    throw new AmazonError(502, 'Failed to download Vendor sales report.');
  }
  const stream =
    doc.compressionAlgorithm === 'GZIP'
      ? res.body.pipeThrough(new DecompressionStream('gzip'))
      : res.body;
  const raw = JSON.parse(await new Response(stream).text()) as {
    salesByAsin?: Array<{
      asin?: string;
      orderedUnits?: number;
      orderedRevenue?: { amount?: number; currencyCode?: string };
      shippedUnits?: number;
      shippedRevenue?: { amount?: number };
    }>;
  };

  const products = (raw.salesByAsin ?? []).map((p) => ({
    asin: p.asin ?? '',
    orderedUnits: p.orderedUnits ?? 0,
    orderedRevenue: p.orderedRevenue?.amount ?? 0,
    shippedUnits: p.shippedUnits ?? 0,
    shippedRevenue: p.shippedRevenue?.amount ?? 0,
  }));

  const payload = { products };
  if (r.dataStartTime && r.dataEndTime) {
    try {
      await ensureVendorSchema();
      const pool = getMysqlPool();
      await pool.execute(
        `INSERT INTO vendor_reports_cache (start_date, end_date, payload, fetched_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE payload = VALUES(payload), fetched_at = VALUES(fetched_at)`,
        [r.dataStartTime.slice(0, 10), r.dataEndTime.slice(0, 10), JSON.stringify(payload), new Date().toISOString()]
      );
    } catch {
      // Non-fatal
    }
  }

  return { report: r, data: payload };
}
