import type { RowDataPacket } from 'mysql2/promise';
import type { Market } from './markets';
import { getMysqlPool } from './mysql';

export class AdsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type AdsDay = {
  date: string;
  spend: number;
  purchases: number;
  sales: number;
  impressions: number;
  clicks: number;
};

export type AdsSummary = {
  profileId: string;
  countryCode: string;
  currencyCode: string;
  spend: number;
  purchases: number;
  sales: number;
  impressions: number;
  clicks: number;
  days?: AdsDay[];
  start: string;
  end: string;
  checkedAt: string;
};

type AdsProfile = {
  profileId: number;
  countryCode: string;
  currencyCode: string;
  accountInfo?: { name?: string; type?: string };
};

const tokenCache = new Map<string, { value: string; expires: number }>();
const profileCache = new Map<string, { expires: number; profiles: AdsProfile[] }>();
const reportCache = new Map<string, { expires: number; data: AdsSummary }>();
const batchJobs = new Map<
  string,
  Array<{ start: string; end: string; reportId?: string; data?: AdsSummary }>
>();

function splitIntoChunks(start: string, end: string, maxDays = 31) {
  const chunks: Array<{ start: string; end: string }> = [];
  let cur = Date.parse(`${start}T00:00:00Z`);
  const last = Date.parse(`${end}T00:00:00Z`);
  while (cur <= last) {
    const chunkEnd = Math.min(last, cur + (maxDays - 1) * 86400_000);
    chunks.push({
      start: new Date(cur).toISOString().slice(0, 10),
      end: new Date(chunkEnd).toISOString().slice(0, 10),
    });
    cur = chunkEnd + 86400_000;
  }
  return chunks;
}

let adsSchemaReady: Promise<void> | null = null;
async function ensureAdsSchema() {
  if (!adsSchemaReady) {
    adsSchemaReady = (async () => {
      const pool = getMysqlPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS ads_reports_cache (
          market VARCHAR(16) NOT NULL,
          time_unit VARCHAR(16) NOT NULL,
          start_date CHAR(10) NOT NULL,
          end_date CHAR(10) NOT NULL,
          payload LONGTEXT NOT NULL,
          fetched_at VARCHAR(40) NOT NULL,
          PRIMARY KEY (market, time_unit, start_date, end_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS ads_daily_cache (
          market VARCHAR(16) NOT NULL,
          day CHAR(10) NOT NULL,
          currency VARCHAR(8) NOT NULL,
          spend DOUBLE NOT NULL DEFAULT 0,
          purchases INT NOT NULL DEFAULT 0,
          sales DOUBLE NOT NULL DEFAULT 0,
          impressions INT NOT NULL DEFAULT 0,
          clicks INT NOT NULL DEFAULT 0,
          fetched_at VARCHAR(40) NOT NULL,
          PRIMARY KEY (market, day)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    })().catch((err) => {
      adsSchemaReady = null;
      throw err;
    });
  }
  await adsSchemaReady;
}

type AdsCacheRow = RowDataPacket & { payload: string; fetched_at: string };
type AdsBoundsRow = RowDataPacket & { min_day: string | null; max_day: string | null };
type AdsDailyDbRow = RowDataPacket & {
  day: string;
  currency: string;
  spend: number;
  purchases: number;
  sales: number;
  impressions: number;
  clicks: number;
  fetched_at: string;
};

async function readAdsFromDb(
  market: string,
  timeUnit: 'SUMMARY' | 'DAILY',
  start: string,
  end: string
): Promise<AdsSummary | null> {
  try {
    await ensureAdsSchema();
    const pool = getMysqlPool();
    const today = new Date().toISOString().slice(0, 10);

    const [rows] = await pool.execute<AdsCacheRow[]>(
      'SELECT payload, fetched_at FROM ads_reports_cache WHERE market = ? AND time_unit = ? AND start_date = ? AND end_date = ? LIMIT 1',
      [market, timeUnit, start, end]
    );
    const row = rows[0];
    if (row) {
      if (end < today || Date.now() - Date.parse(row.fetched_at) <= 30 * 60_000) {
        return JSON.parse(row.payload) as AdsSummary;
      }
    }

    // Sub-range slice from ads_daily_cache if covered by synced bounds
    const [boundsRows] = await pool.execute<AdsBoundsRow[]>(
      'SELECT MIN(day) AS min_day, MAX(day) AS max_day FROM ads_daily_cache WHERE market = ?',
      [market]
    );
    const bounds = boundsRows[0];
    if (!bounds?.min_day || !bounds?.max_day) return null;
    if (start < bounds.min_day || end > bounds.max_day) return null;

    const [dayRows] = await pool.execute<AdsDailyDbRow[]>(
      'SELECT day, currency, spend, purchases, sales, impressions, clicks, fetched_at FROM ads_daily_cache WHERE market = ? AND day >= ? AND day <= ? ORDER BY day ASC',
      [market, start, end]
    );
    if (!dayRows.length) return null;
    if (end >= today) {
      const oldestFetch = Math.min(...dayRows.map((r) => Date.parse(r.fetched_at) || 0));
      if (Date.now() - oldestFetch > 30 * 60_000) return null;
    }

    const days: AdsDay[] = dayRows.map((r) => ({
      date: r.day,
      spend: Number(r.spend) || 0,
      purchases: Number(r.purchases) || 0,
      sales: Number(r.sales) || 0,
      impressions: Number(r.impressions) || 0,
      clicks: Number(r.clicks) || 0,
    }));

    const totals = days.reduce(
      (a, d) => ({
        spend: a.spend + d.spend,
        purchases: a.purchases + d.purchases,
        sales: a.sales + d.sales,
        impressions: a.impressions + d.impressions,
        clicks: a.clicks + d.clicks,
      }),
      { spend: 0, purchases: 0, sales: 0, impressions: 0, clicks: 0 }
    );

    return {
      profileId: 'mysql-daily-cache',
      countryCode: market,
      currencyCode: dayRows[0].currency,
      ...totals,
      ...(timeUnit === 'DAILY' ? { days } : {}),
      start,
      end,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function saveAdsToDb(
  market: string,
  timeUnit: 'SUMMARY' | 'DAILY',
  start: string,
  end: string,
  data: AdsSummary
) {
  try {
    await ensureAdsSchema();
    const pool = getMysqlPool();
    await pool.execute(
      `INSERT INTO ads_reports_cache (market, time_unit, start_date, end_date, payload, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         payload = VALUES(payload),
         fetched_at = VALUES(fetched_at)`,
      [market, timeUnit, start, end, JSON.stringify(data), data.checkedAt]
    );

    if (timeUnit === 'DAILY' && data.days && data.days.length > 0) {
      const placeholders = data.days.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values: (string | number)[] = [];
      for (const d of data.days) {
        values.push(
          market,
          d.date.slice(0, 10),
          data.currencyCode,
          d.spend,
          d.purchases,
          d.sales,
          d.impressions,
          d.clicks,
          data.checkedAt
        );
      }
      await pool.execute(
        `INSERT INTO ads_daily_cache (market, day, currency, spend, purchases, sales, impressions, clicks, fetched_at)
         VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           currency = VALUES(currency),
           spend = VALUES(spend),
           purchases = VALUES(purchases),
           sales = VALUES(sales),
           impressions = VALUES(impressions),
           clicks = VALUES(clicks),
           fetched_at = VALUES(fetched_at)`,
        values
      );
    }
  } catch {
    // Non-fatal if MySQL is not configured locally
  }
}

function adsConfig(region: Market['region']) {
  if ((region === 'IN' || region === 'EU') && process.env.AMAZON_ADS_REFRESH_TOKEN_IN?.trim()) {
    const clientId = process.env.AMAZON_ADS_CLIENT_ID_IN?.trim() || process.env.AMAZON_ADS_CLIENT_ID?.trim();
    const clientSecret =
      process.env.AMAZON_ADS_CLIENT_SECRET_IN?.trim() || process.env.AMAZON_ADS_CLIENT_SECRET?.trim();
    const refreshToken = process.env.AMAZON_ADS_REFRESH_TOKEN_IN.trim();
    if (!clientId || !clientSecret) {
      throw new AdsError(503, 'Amazon India/EU Ads client ID/secret are missing.');
    }
    return { key: 'IN_EU', clientId, clientSecret, refreshToken };
  }
  const clientId = process.env.AMAZON_ADS_CLIENT_ID?.trim();
  const clientSecret = process.env.AMAZON_ADS_CLIENT_SECRET?.trim();
  const refreshToken = process.env.AMAZON_ADS_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new AdsError(
      503,
      'Amazon Ads credentials are not configured on this server (AMAZON_ADS_CLIENT_ID, AMAZON_ADS_CLIENT_SECRET, AMAZON_ADS_REFRESH_TOKEN).'
    );
  }
  return { key: 'GLOBAL', clientId, clientSecret, refreshToken };
}

function adsBaseUrl(region: Market['region']): string {
  return region === 'NA'
    ? 'https://advertising-api.amazon.com'
    : 'https://advertising-api-eu.amazon.com';
}

async function getAdsAccessToken(region: Market['region']): Promise<string> {
  const { key, clientId, clientSecret, refreshToken } = adsConfig(region);
  const cached = tokenCache.get(key);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }
  const response = await fetch('https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    throw new AdsError(response.status, 'Amazon Ads authentication failed. Check server credentials.');
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  tokenCache.set(key, {
    value: data.access_token,
    expires: Date.now() + (data.expires_in - 120) * 1000,
  });
  return data.access_token;
}

async function adsFetch<T>(
  region: Market['region'],
  path: string,
  options: { method?: 'GET' | 'POST'; profileId?: string; body?: unknown } = {}
): Promise<T> {
  const { clientId } = adsConfig(region);
  const token = await getAdsAccessToken(region);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Amazon-Advertising-API-ClientId': clientId,
    Accept: 'application/json',
  };
  if (options.profileId) {
    headers['Amazon-Advertising-API-Scope'] = options.profileId;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${adsBaseUrl(region)}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    if (response.status === 425) {
      const match = text.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
      if (match) {
        return { reportId: match[1], status: 'PENDING' } as T;
      }
    }
    const msg =
      response.status === 401 || response.status === 403
        ? 'Amazon Ads denied access. Ensure advertising::campaign_management scope is assigned and authorized.'
        : response.status === 429
          ? 'Amazon Ads rate limit reached. Retry shortly.'
          : `Amazon Ads request failed (${response.status})${text ? `: ${text.slice(0, 140)}` : ''}`;
    throw new AdsError(response.status, msg);
  }
  return response.json() as Promise<T>;
}

export async function getAdsProfile(m: Market): Promise<AdsProfile> {
  const cacheKey = m.region === 'NA' ? 'NA' : process.env.AMAZON_ADS_REFRESH_TOKEN_IN?.trim() ? 'IN_EU' : 'EU';
  let cached = profileCache.get(cacheKey);
  if (!cached || cached.expires <= Date.now()) {
    const profiles = await adsFetch<AdsProfile[]>(m.region, '/v2/profiles');
    cached = { profiles, expires: Date.now() + 300_000 };
    profileCache.set(cacheKey, cached);
  }
  const matches = cached.profiles.filter(
    (p) => p.countryCode === m.code || (m.code === 'GB' && p.countryCode === 'UK')
  );
  const match = matches.find((p) => p.accountInfo?.type === 'seller') ?? matches[0];
  if (!match) {
    throw new AdsError(
      404,
      `No Amazon Ads profile found for ${m.name} (${m.code}) on this authorized account.`
    );
  }
  return match;
}

export async function requestAdsReport(
  m: Market,
  start: string,
  end: string,
  timeUnit: 'SUMMARY' | 'DAILY' = 'SUMMARY'
) {
  const cacheKey = `${m.code}:${timeUnit}:${start}:${end}`;
  const cached = reportCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return { status: 'COMPLETED' as const, data: cached.data };
  }

  const dbCached = await readAdsFromDb(m.code, timeUnit, start, end);
  if (dbCached) {
    reportCache.set(cacheKey, { expires: Date.now() + 300_000, data: dbCached });
    return { status: 'COMPLETED' as const, data: dbCached };
  }

  const chunks = splitIntoChunks(start, end, 31);
  if (chunks.length > 1) {
    const entries: Array<{ start: string; end: string; reportId?: string; data?: AdsSummary }> = [];
    for (const c of chunks) {
      const cDb = await readAdsFromDb(m.code, timeUnit, c.start, c.end);
      if (cDb) {
        entries.push({ ...c, data: cDb });
      } else {
        const req = await requestSingleAdsReportWithRetention(m, c.start, c.end, timeUnit);
        if ('data' in req) {
          entries.push({ ...c, data: req.data });
        } else {
          entries.push({ ...c, reportId: req.reportId });
        }
      }
    }
    if (entries.every((e) => e.data)) {
      const merged = mergeAdsSummaries(
        m.code,
        start,
        end,
        timeUnit,
        entries.map((e) => e.data!)
      );
      reportCache.set(cacheKey, { expires: Date.now() + 300_000, data: merged });
      await saveAdsToDb(m.code, timeUnit, start, end, merged);
      return { status: 'COMPLETED' as const, data: merged };
    }
    const batchId = `batch:${crypto.randomUUID()}`;
    batchJobs.set(batchId, entries);
    return { reportId: batchId, profileId: '', status: 'PENDING' };
  }

  return requestSingleAdsReportWithRetention(m, start, end, timeUnit);
}

async function requestSingleAdsReportWithRetention(
  m: Market,
  start: string,
  end: string,
  timeUnit: 'SUMMARY' | 'DAILY'
): Promise<{ reportId: string; profileId: string; status: string } | { status: 'COMPLETED'; data: AdsSummary }> {
  try {
    return await requestSingleAdsReport(m, start, end, timeUnit);
  } catch (err) {
    if (err instanceof AdsError && err.status === 400) {
      const match = err.message.match(/retention start date \((\d{4}-\d{2}-\d{2})\)/i);
      if (match) {
        const minDate = match[1];
        if (end < minDate) {
          return {
            status: 'COMPLETED',
            data: {
              profileId: '',
              countryCode: m.code,
              currencyCode: m.currency,
              spend: 0,
              purchases: 0,
              sales: 0,
              impressions: 0,
              clicks: 0,
              ...(timeUnit === 'DAILY' ? { days: [] } : {}),
              start,
              end,
              checkedAt: new Date().toISOString(),
            },
          };
        }
        if (start < minDate) {
          return requestSingleAdsReport(m, minDate, end, timeUnit);
        }
      }
    }
    throw err;
  }
}

async function requestSingleAdsReport(
  m: Market,
  start: string,
  end: string,
  timeUnit: 'SUMMARY' | 'DAILY'
) {
  const profile = await getAdsProfile(m);
  const profileId = String(profile.profileId);

  const columns =
    timeUnit === 'DAILY'
      ? ['date', 'cost', 'purchases7d', 'sales7d', 'impressions', 'clicks']
      : ['cost', 'purchases7d', 'sales7d', 'impressions', 'clicks'];

  const created = await adsFetch<{ reportId: string; status: string }>(
    m.region,
    '/reporting/reports',
    {
      method: 'POST',
      profileId,
      body: {
        name: `HealthyMaster_SP_${timeUnit}_${m.code}_${start}_${end}`,
        startDate: start,
        endDate: end,
        configuration: {
          adProduct: 'SPONSORED_PRODUCTS',
          groupBy: ['campaign'],
          columns,
          reportTypeId: 'spCampaigns',
          timeUnit,
          format: 'GZIP_JSON',
        },
      },
    }
  );

  return {
    reportId: created.reportId,
    profileId,
    status: created.status,
  };
}

function mergeAdsSummaries(
  marketCode: string,
  start: string,
  end: string,
  timeUnit: 'SUMMARY' | 'DAILY',
  parts: AdsSummary[]
): AdsSummary {
  const totals = parts.reduce(
    (a, p) => ({
      spend: a.spend + p.spend,
      purchases: a.purchases + p.purchases,
      sales: a.sales + p.sales,
      impressions: a.impressions + p.impressions,
      clicks: a.clicks + p.clicks,
    }),
    { spend: 0, purchases: 0, sales: 0, impressions: 0, clicks: 0 }
  );
  const days =
    timeUnit === 'DAILY'
      ? parts.flatMap((p) => p.days ?? []).sort((a, b) => a.date.localeCompare(b.date))
      : undefined;

  return {
    profileId: parts[0]?.profileId ?? '',
    countryCode: parts[0]?.countryCode ?? marketCode,
    currencyCode: parts[0]?.currencyCode ?? 'USD',
    ...totals,
    ...(days ? { days } : {}),
    start,
    end,
    checkedAt: new Date().toISOString(),
  };
}

export async function pollAdsReport(
  m: Market,
  reportId: string,
  start: string,
  end: string,
  timeUnit: 'SUMMARY' | 'DAILY' = 'SUMMARY'
) {
  const cacheKey = `${m.code}:${timeUnit}:${start}:${end}`;
  const cached = reportCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return { status: 'COMPLETED' as const, data: cached.data };
  }

  if (reportId.startsWith('batch:')) {
    const entries = batchJobs.get(reportId);
    if (!entries) {
      return requestAdsReport(m, start, end, timeUnit);
    }
    for (const entry of entries) {
      if (!entry.data && entry.reportId) {
        const res = await pollSingleAdsReport(m, entry.reportId, entry.start, entry.end, timeUnit);
        if (res.data) {
          entry.data = res.data;
        }
      }
    }
    if (entries.every((e) => e.data)) {
      const merged = mergeAdsSummaries(
        m.code,
        start,
        end,
        timeUnit,
        entries.map((e) => e.data!)
      );
      batchJobs.delete(reportId);
      reportCache.set(cacheKey, { expires: Date.now() + 300_000, data: merged });
      await saveAdsToDb(m.code, timeUnit, start, end, merged);
      return { status: 'COMPLETED' as const, data: merged };
    }
    return { reportId, status: 'PENDING', data: null };
  }

  return pollSingleAdsReport(m, reportId, start, end, timeUnit);
}

async function pollSingleAdsReport(
  m: Market,
  reportId: string,
  start: string,
  end: string,
  timeUnit: 'SUMMARY' | 'DAILY'
) {
  const cacheKey = `${m.code}:${timeUnit}:${start}:${end}`;
  const cached = reportCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return { status: 'COMPLETED' as const, data: cached.data };
  }

  const dbCached = await readAdsFromDb(m.code, timeUnit, start, end);
  if (dbCached) {
    reportCache.set(cacheKey, { expires: Date.now() + 300_000, data: dbCached });
    return { status: 'COMPLETED' as const, data: dbCached };
  }

  const profile = await getAdsProfile(m);
  const profileId = String(profile.profileId);

  const statusRes = await adsFetch<{
    reportId: string;
    status: string;
    url?: string;
    failureReason?: string;
  }>(m.region, `/reporting/reports/${encodeURIComponent(reportId)}`, {
    profileId,
  });

  if (statusRes.status === 'FAILED') {
    throw new AdsError(502, statusRes.failureReason || 'Amazon Ads report generation failed.');
  }

  if (statusRes.status !== 'COMPLETED' || !statusRes.url) {
    return { reportId, status: statusRes.status, data: null };
  }

  const download = await fetch(statusRes.url, { signal: AbortSignal.timeout(25000) });
  if (!download.ok || !download.body) {
    throw new AdsError(502, 'Failed to download Amazon Ads report.');
  }

  const stream = download.body.pipeThrough(new DecompressionStream('gzip'));
  const text = await new Response(stream).text();
  const rows = JSON.parse(text) as Array<{
    date?: string;
    cost?: number;
    purchases7d?: number;
    sales7d?: number;
    impressions?: number;
    clicks?: number;
  }>;

  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  type AdsTotals = {
    spend: number;
    purchases: number;
    sales: number;
    impressions: number;
    clicks: number;
  };
  const totals = rows.reduce<AdsTotals>(
    (acc, row) => ({
      spend: acc.spend + num(row.cost),
      purchases: acc.purchases + num(row.purchases7d),
      sales: acc.sales + num(row.sales7d),
      impressions: acc.impressions + num(row.impressions),
      clicks: acc.clicks + num(row.clicks),
    }),
    { spend: 0, purchases: 0, sales: 0, impressions: 0, clicks: 0 }
  );

  let days: AdsDay[] | undefined;
  if (timeUnit === 'DAILY') {
    const byDate = new Map<string, AdsDay>();
    for (const row of rows) {
      const date = typeof row.date === 'string' ? row.date.slice(0, 10) : '';
      if (!date) continue;
      const existing = byDate.get(date) ?? {
        date,
        spend: 0,
        purchases: 0,
        sales: 0,
        impressions: 0,
        clicks: 0,
      };
      existing.spend += num(row.cost);
      existing.purchases += num(row.purchases7d);
      existing.sales += num(row.sales7d);
      existing.impressions += num(row.impressions);
      existing.clicks += num(row.clicks);
      byDate.set(date, existing);
    }
    days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  const summary: AdsSummary = {
    profileId,
    countryCode: profile.countryCode,
    currencyCode: profile.currencyCode || m.currency,
    ...totals,
    ...(days ? { days } : {}),
    start,
    end,
    checkedAt: new Date().toISOString(),
  };

  if (reportCache.size >= 20) {
    reportCache.delete(reportCache.keys().next().value!);
  }
  reportCache.set(cacheKey, { expires: Date.now() + 300_000, data: summary });
  await saveAdsToDb(m.code, timeUnit, start, end, summary);

  return { status: 'COMPLETED' as const, data: summary };
}
