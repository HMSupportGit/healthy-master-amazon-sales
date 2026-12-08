import type { Market } from './markets';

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

let tokenCache: { value: string; expires: number } | null = null;
const profileCache = new Map<string, { expires: number; profiles: AdsProfile[] }>();
const reportCache = new Map<string, { expires: number; data: AdsSummary }>();

function adsConfig() {
  const clientId = process.env.AMAZON_ADS_CLIENT_ID?.trim();
  const clientSecret = process.env.AMAZON_ADS_CLIENT_SECRET?.trim();
  const refreshToken = process.env.AMAZON_ADS_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new AdsError(
      503,
      'Amazon Ads credentials are not configured on this server (AMAZON_ADS_CLIENT_ID, AMAZON_ADS_CLIENT_SECRET, AMAZON_ADS_REFRESH_TOKEN).'
    );
  }
  return { clientId, clientSecret, refreshToken };
}

function adsBaseUrl(region: Market['region']): string {
  return region === 'NA'
    ? 'https://advertising-api.amazon.com'
    : 'https://advertising-api-eu.amazon.com';
}

async function getAdsAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expires > Date.now()) {
    return tokenCache.value;
  }
  const { clientId, clientSecret, refreshToken } = adsConfig();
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
  tokenCache = {
    value: data.access_token,
    expires: Date.now() + (data.expires_in - 120) * 1000,
  };
  return data.access_token;
}

async function adsFetch<T>(
  region: Market['region'],
  path: string,
  options: { method?: 'GET' | 'POST'; profileId?: string; body?: unknown } = {}
): Promise<T> {
  const { clientId } = adsConfig();
  const token = await getAdsAccessToken();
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
  const cacheKey = m.region === 'NA' ? 'NA' : 'EU';
  let cached = profileCache.get(cacheKey);
  if (!cached || cached.expires <= Date.now()) {
    const profiles = await adsFetch<AdsProfile[]>(m.region, '/v2/profiles');
    cached = { profiles, expires: Date.now() + 300_000 };
    profileCache.set(cacheKey, cached);
  }
  const match = cached.profiles.find(
    (p) => p.countryCode === m.code || (m.code === 'GB' && p.countryCode === 'UK')
  );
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

  return { status: 'COMPLETED' as const, data: summary };
}
