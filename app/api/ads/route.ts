import { getChatGPTUser } from '../../chatgpt-auth';
import { AmazonError, dates, marketFor } from '../../../lib/amazon';
import { AdsError, pollAdsReport, requestAdsReport } from '../../../lib/ads';

export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function handleError(e: unknown) {
  if (e instanceof AdsError || e instanceof AmazonError) {
    return json({ error: e.message }, e.status);
  }
  return json({ error: 'Amazon Ads is unavailable. Please retry.' }, 502);
}

export async function GET(request: Request) {
  if (!(await getChatGPTUser())) {
    return json({ error: 'Sign in to view advertising data.' }, 401);
  }
  try {
    const u = new URL(request.url);
    const m = marketFor(u.searchParams.get('market'));
    const { start, end } = dates(u.searchParams.get('start'), u.searchParams.get('end'));
    const reportId = u.searchParams.get('reportId');
    const timeUnit = u.searchParams.get('granularity') === 'daily' ? 'DAILY' : 'SUMMARY';

    if (reportId) {
      return json(await pollAdsReport(m, reportId, start, end, timeUnit));
    }
    return json(await requestAdsReport(m, start, end, timeUnit));
  } catch (e) {
    return handleError(e);
  }
}
