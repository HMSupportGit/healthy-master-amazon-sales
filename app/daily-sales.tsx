'use client';
import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import type { SalesData } from '../lib/markets';
import type { AdsDay, AdsSummary } from '../lib/ads';

const fmtInt = new Intl.NumberFormat('en-US');

function pct(num: number, den: number): string {
  if (!den || den <= 0) return '0.00%';
  return `${((num / den) * 100).toFixed(2)}%`;
}

export default function DailySales({
  data,
  market,
  currency,
  factor,
}: {
  data: SalesData | null;
  market: string;
  currency: string;
  factor: number;
}) {
  const [adsDays, setAdsDays] = useState<Map<string, AdsDay>>(new Map());
  const [adsLoading, setAdsLoading] = useState(false);
  const [adsError, setAdsError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!data) {
      setAdsDays(new Map());
      setAdsError('');
      setAdsLoading(false);
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setAdsLoading(true);
    setAdsError('');

    async function load(reportId?: string, polls = 0) {
      try {
        const params = new URLSearchParams({
          market,
          start: data!.start,
          end: data!.end,
          granularity: 'daily',
        });
        if (reportId) params.set('reportId', reportId);
        const res = await fetch(`/api/ads?${params}`);
        const json = (await res.json()) as {
          reportId?: string;
          data?: AdsSummary | null;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || 'Amazon Ads is unavailable.');
        if (!active) return;

        if (json.data?.days) {
          setAdsDays(new Map(json.data.days.map((d) => [d.date, d])));
          setAdsLoading(false);
          return;
        }
        if (json.reportId && polls < 60) {
          timer = setTimeout(() => void load(json.reportId, polls + 1), 5000);
          return;
        }
        setAdsLoading(false);
        setAdsError('Daily Ads report is still preparing. Click Refresh Ads in a moment.');
      } catch (err) {
        if (!active) return;
        setAdsLoading(false);
        setAdsError(err instanceof Error ? err.message : 'Amazon Ads is unavailable.');
      }
    }

    void load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [data, market, attempt]);

  const money = (n: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n * factor);

  const rows =
    data?.days.map((d) => {
      const ad = adsDays.get(d.date);
      return {
        date: d.date,
        sales: d.sales,
        orderItems: d.orderItems,
        units: d.units,
        adSpend: ad?.spend ?? 0,
        adSales: ad?.sales ?? 0,
        adPurchases: ad?.purchases ?? 0,
        impressions: ad?.impressions ?? 0,
        clicks: ad?.clicks ?? 0,
      };
    }) ?? [];

  const totals = rows.reduce(
    (a, r) => ({
      sales: a.sales + r.sales,
      orderItems: a.orderItems + r.orderItems,
      units: a.units + r.units,
      adSpend: a.adSpend + r.adSpend,
      adSales: a.adSales + r.adSales,
      adPurchases: a.adPurchases + r.adPurchases,
      impressions: a.impressions + r.impressions,
      clicks: a.clicks + r.clicks,
    }),
    {
      sales: 0,
      orderItems: 0,
      units: 0,
      adSpend: 0,
      adSales: 0,
      adPurchases: 0,
      impressions: 0,
      clicks: 0,
    }
  );

  function exportCSV() {
    if (!data || !rows.length) return;
    const escape = (v: unknown) =>
      `"${String(v).replace(/^[=+@-]/, "'").replaceAll('"', '""')}"`;
    const header = [
      'Date',
      `Total Sales (${currency})`,
      'Order Items',
      'Units Sold',
      `Ad Spend (${currency})`,
      `Ad Sales (${currency})`,
      'Ad Purchases (units)',
      'Impressions',
      'Clicks',
      'CTR',
      'TACOS',
      'ACOS',
    ];
    const body = rows.map((r) => [
      r.date,
      (r.sales * factor).toFixed(2),
      r.orderItems,
      r.units,
      (r.adSpend * factor).toFixed(2),
      (r.adSales * factor).toFixed(2),
      r.adPurchases,
      r.impressions,
      r.clicks,
      pct(r.clicks, r.impressions),
      pct(r.adSpend, r.sales),
      pct(r.adSpend, r.adSales),
    ]);
    const totalRow = [
      'Total',
      (totals.sales * factor).toFixed(2),
      totals.orderItems,
      totals.units,
      (totals.adSpend * factor).toFixed(2),
      (totals.adSales * factor).toFixed(2),
      totals.adPurchases,
      totals.impressions,
      totals.clicks,
      pct(totals.clicks, totals.impressions),
      pct(totals.adSpend, totals.sales),
      pct(totals.adSpend, totals.adSales),
    ];
    const csv = '\uFEFF' + [header, ...body, totalRow].map((r) => r.map(escape).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `healthy-master-daily-ledger-${market}-${data.start}-${data.end}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="product-section daily-sales">
      <div className="section-heading">
        <div>
          <h2>Daily sales ledger</h2>
          <p>
            Amazon sales &amp; Sponsored Products Ads by reporting date ({currency}).
          </p>
        </div>
        <div className="sync-controls">
          {data && (
            <button
              type="button"
              className="button secondary"
              disabled={adsLoading}
              onClick={() => setAttempt((n) => n + 1)}
            >
              <RefreshCw size={15} className={adsLoading ? 'spin' : ''} />{' '}
              {adsLoading ? 'Loading Ads…' : 'Refresh Ads'}
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            disabled={!data || !rows.length}
            onClick={exportCSV}
          >
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {adsError && (
        <p className="message error" role="alert">
          {adsError}
        </p>
      )}

      {!data ? (
        <div className="empty">
          <h3>Select dates and sync sales</h3>
          <p>Daily rows appear after your report is ready.</p>
        </div>
      ) : (
        <div className="table-scroll" tabIndex={0} aria-label="Daily sales ledger">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Total Sales ({currency})</th>
                <th>Order Items</th>
                <th>Units Sold</th>
                <th>Ad Spend ({currency})</th>
                <th>Ad Sales ({currency})</th>
                <th>Ad Purchases</th>
                <th>Impressions</th>
                <th>Clicks</th>
                <th>CTR</th>
                <th>TACOS</th>
                <th>ACOS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date}>
                  <td>{r.date}</td>
                  <td>{money(r.sales)}</td>
                  <td>{fmtInt.format(r.orderItems)}</td>
                  <td>{fmtInt.format(r.units)}</td>
                  <td>{adsDays.size ? money(r.adSpend) : adsLoading ? '…' : '—'}</td>
                  <td>{adsDays.size ? money(r.adSales) : adsLoading ? '…' : '—'}</td>
                  <td>{adsDays.size ? fmtInt.format(r.adPurchases) : adsLoading ? '…' : '—'}</td>
                  <td>{adsDays.size ? fmtInt.format(r.impressions) : adsLoading ? '…' : '—'}</td>
                  <td>{adsDays.size ? fmtInt.format(r.clicks) : adsLoading ? '…' : '—'}</td>
                  <td>{adsDays.size ? pct(r.clicks, r.impressions) : '—'}</td>
                  <td>{adsDays.size ? pct(r.adSpend, r.sales) : '—'}</td>
                  <td>{adsDays.size ? pct(r.adSpend, r.adSales) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <th>{money(totals.sales)}</th>
                <th>{fmtInt.format(totals.orderItems)}</th>
                <th>{fmtInt.format(totals.units)}</th>
                <th>{adsDays.size ? money(totals.adSpend) : '—'}</th>
                <th>{adsDays.size ? money(totals.adSales) : '—'}</th>
                <th>{adsDays.size ? fmtInt.format(totals.adPurchases) : '—'}</th>
                <th>{adsDays.size ? fmtInt.format(totals.impressions) : '—'}</th>
                <th>{adsDays.size ? fmtInt.format(totals.clicks) : '—'}</th>
                <th>{adsDays.size ? pct(totals.clicks, totals.impressions) : '—'}</th>
                <th>{adsDays.size ? pct(totals.adSpend, totals.sales) : '—'}</th>
                <th>{adsDays.size ? pct(totals.adSpend, totals.adSales) : '—'}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
