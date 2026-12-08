import { getChatGPTUser } from '../../chatgpt-auth';
import { AmazonError, dates } from '../../../lib/amazon';
import {
  createVendorSalesReport,
  getVendorOrders,
  getVendorSalesReport,
} from '../../../lib/vendor';

export const dynamic = 'force-dynamic';

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  if (!(await getChatGPTUser())) {
    return json({ error: 'Sign in to view Amazon Now / Vendor data.' }, 401);
  }
  try {
    const u = new URL(request.url);
    const kind = u.searchParams.get('kind') ?? 'orders';
    if (kind === 'report') {
      const id = u.searchParams.get('id');
      if (!id) return json({ error: 'Missing report id.' }, 400);
      return json(await getVendorSalesReport(id));
    }
    const { start, end } = dates(u.searchParams.get('start'), u.searchParams.get('end'));
    return json(await getVendorOrders(start, end));
  } catch (e) {
    return json(
      { error: e instanceof AmazonError ? e.message : 'Amazon Vendor is unavailable.' },
      e instanceof AmazonError ? e.status : 502
    );
  }
}

export async function POST(request: Request) {
  if (!(await getChatGPTUser())) {
    return json({ error: 'Sign in to sync Amazon Vendor reports.' }, 401);
  }
  try {
    const body = (await request.json()) as { start?: string; end?: string };
    const { start, end } = dates(body.start, body.end);
    return json(await createVendorSalesReport(start, end));
  } catch (e) {
    return json(
      { error: e instanceof AmazonError ? e.message : 'Amazon Vendor is unavailable.' },
      e instanceof AmazonError ? e.status : 502
    );
  }
}
