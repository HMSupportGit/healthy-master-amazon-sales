import { getChatGPTUser } from '../../chatgpt-auth';
import { AmazonError, marketFor } from '../../../lib/amazon';
import { getStockInward, upsertStockInward } from '../../../lib/stock-ledger';

export const dynamic = 'force-dynamic';

function validMonth(m: unknown): m is string {
  return typeof m === 'string' && /^\d{4}-\d{2}$/.test(m);
}

export async function GET(request: Request) {
  if (!(await getChatGPTUser())) {
    return Response.json({ error: 'Sign in to view stock ledger.' }, { status: 401 });
  }
  try {
    const p = new URL(request.url).searchParams;
    const platform = p.get('platform');
    if (!['amazon', 'walmart'].includes(platform ?? '')) {
      return Response.json({ error: 'Choose a supported platform.' }, { status: 400 });
    }
    const market = platform === 'walmart' ? 'US' : marketFor(p.get('market')).code;
    const month = p.get('month');
    if (!validMonth(month)) {
      return Response.json({ error: 'Choose a valid month (YYYY-MM).' }, { status: 400 });
    }
    const inward = await getStockInward(`${platform}:${market}`, month);
    return Response.json({ inward }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const msg =
      e instanceof AmazonError
        ? e.message
        : e instanceof Error && e.message.includes('MySQL is not configured')
          ? e.message
          : 'Stock ledger could not be loaded.';
    return Response.json({ error: msg }, { status: e instanceof AmazonError ? e.status : 503 });
  }
}

export async function POST(request: Request) {
  if (!(await getChatGPTUser())) {
    return Response.json({ error: 'Sign in to update stock ledger.' }, { status: 401 });
  }
  try {
    const body = (await request.json()) as {
      platform?: string;
      market?: string;
      month?: string;
      sku?: string;
      qty?: number;
    };
    if (!['amazon', 'walmart'].includes(body.platform ?? '')) {
      return Response.json({ error: 'Choose a supported platform.' }, { status: 400 });
    }
    const market = body.platform === 'walmart' ? 'US' : marketFor(body.market ?? null).code;
    if (!validMonth(body.month)) {
      return Response.json({ error: 'Choose a valid month (YYYY-MM).' }, { status: 400 });
    }
    const sku = String(body.sku ?? '').trim();
    if (!sku || sku.length > 128) {
      return Response.json({ error: 'Invalid SKU.' }, { status: 400 });
    }
    const qty = Number(body.qty);
    if (!Number.isSafeInteger(qty) || qty < 0) {
      return Response.json({ error: 'Stock In quantity must be a whole number >= 0.' }, { status: 400 });
    }
    const saved = await upsertStockInward(`${body.platform}:${market}`, body.month, sku, qty);
    return Response.json(saved, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof AmazonError ? e.message : 'Could not save Stock In quantity.';
    return Response.json({ error: msg }, { status: e instanceof AmazonError ? e.status : 503 });
  }
}
