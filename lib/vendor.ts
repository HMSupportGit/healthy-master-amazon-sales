import { AmazonError } from './amazon';

const IN_MARKETPLACE_ID = 'A21TJRUUN4KGV';
const EU_ENDPOINT = 'https://sellingpartnerapi-eu.amazon.com';

let tokenCache: { value: string; expires: number } | null = null;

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
  const params = new URLSearchParams({
    createdAfter: `${start}T00:00:00Z`,
    createdBefore: `${end}T23:59:59Z`,
    limit: '50',
  });
  const data = await vendorFetch<{
    payload?: {
      orders?: Array<{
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
      }>;
    };
  }>(`/vendor/orders/v1/purchaseOrders?${params}`);

  const orders = data.payload?.orders ?? [];
  let totalUnits = 0;
  let totalCost = 0;
  const rows = orders.map((o) => {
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

export async function createVendorSalesReport(start: string, end: string) {
  return vendorFetch<{ reportId: string }>('/reports/2021-06-30/reports', {
    reportType: 'GET_VENDOR_SALES_REPORT',
    marketplaceIds: [IN_MARKETPLACE_ID],
    dataStartTime: `${start}T00:00:00Z`,
    dataEndTime: `${end}T23:59:59Z`,
    reportOptions: {
      reportPeriod: 'DAY',
      distributorView: 'MANUFACTURING',
      sellingProgram: 'RETAIL',
    },
  });
}

export async function getVendorSalesReport(reportId: string) {
  const r = await vendorFetch<{
    reportId: string;
    processingStatus: string;
    reportDocumentId?: string;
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

  return { report: r, data: { products } };
}
