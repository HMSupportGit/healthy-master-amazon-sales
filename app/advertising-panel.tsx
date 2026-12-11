'use client';
import { useEffect, useState } from 'react';
import Dropdown from './dropdown';
import { Megaphone, Link2, PencilLine, RefreshCw, X } from 'lucide-react';
import type { AdsSummary } from '../lib/ads';

type Entry = {
  spend: number | null;
  purchases: number | null;
  window: string;
  scope: string;
  updated: string;
};

export default function AdvertisingPanel({
  market,
  start,
  end,
  currency,
  displayCurrency,
  factor,
}: {
  market: string;
  start: string;
  end: string;
  currency: string;
  displayCurrency: string;
  factor: number;
}) {
  const key = `hm-ads-v1:${market}:${start}:${end}`;
  const [entry, setEntry] = useState<Entry | null>(null);
  const [live, setLive] = useState<AdsSummary | null>(null);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [edit, setEdit] = useState(false);
  const [setup, setSetup] = useState(false);
  const [spend, setSpend] = useState('');
  const [purchases, setPurchases] = useState('');
  const [window, setWindow] = useState('7-day');
  const [scope, setScope] = useState('Sponsored Products');
  const [error, setError] = useState('');

  useEffect(() => {
    setEntry(null);
    setEdit(false);
    setError('');
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (
        saved &&
        [saved.spend, saved.purchases].every(
          (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)
        )
      ) {
        setEntry(saved);
      } else {
        const old = JSON.parse(
          localStorage.getItem(`hm-costs-v1:${market}:${start}:${end}`) ?? 'null'
        );
        if (typeof old?.ads === 'number' && Number.isFinite(old.ads) && old.ads >= 0) {
          setEntry({
            spend: old.ads,
            purchases: null,
            window: 'Unspecified',
            scope: 'Unspecified',
            updated: old.updated,
          });
        }
      }
    } catch {
      setError('Saved advertising figures could not be read.');
    }
  }, [key, market, start, end]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLive(null);
    setLiveError('');
    setLiveLoading(true);

    async function load(reportId?: string, polls = 0) {
      try {
        const params = new URLSearchParams({ market, start, end, granularity: 'daily' });
        if (reportId) params.set('reportId', reportId);
        const res = await fetch(`/api/ads?${params}`);
        const data = (await res.json()) as {
          status?: string;
          reportId?: string;
          data?: AdsSummary | null;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Amazon Ads is unavailable.');
        }
        if (!active) return;

        if (data.data) {
          setLive(data.data);
          setLiveLoading(false);
          return;
        }

        if (data.reportId && polls < 60) {
          timer = setTimeout(() => void load(data.reportId, polls + 1), 5000);
          return;
        }

        setLiveLoading(false);
        setLiveError('Amazon Ads report is still preparing. Click Refresh Ads in a moment.');
      } catch (err) {
        if (!active) return;
        setLiveLoading(false);
        setLiveError(err instanceof Error ? err.message : 'Amazon Ads is unavailable.');
      }
    }

    void load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [market, start, end, attempt]);

  function open() {
    setSpend(entry?.spend == null ? '' : String(entry.spend));
    setPurchases(entry?.purchases == null ? '' : String(entry.purchases));
    setScope(entry?.scope ?? 'Sponsored Products');
    setWindow(entry?.window ?? '7-day');
    setEdit(true);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const s = spend.trim() ? Number(spend) : null;
    const p = purchases.trim() ? Number(purchases) : null;
    if (
      (s !== null && (!Number.isFinite(s) || s < 0)) ||
      (p !== null && (!Number.isSafeInteger(p) || p < 0))
    ) {
      setError('Use a non-negative spend and a whole number of attributed purchases.');
      return;
    }
    const next = {
      spend: s,
      purchases: p,
      scope,
      window,
      updated: new Date().toISOString(),
    };
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setEntry(next);
      setEdit(false);
      setError('');
    } catch {
      setError('Browser storage is unavailable.');
    }
  }

  const money = (n: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: displayCurrency }).format(
      n * factor
    );

  const shownSpend = live ? live.spend : entry?.spend ?? null;
  const shownPurchases = live ? live.purchases : entry?.purchases ?? null;

  return (
    <section className="advertising-panel">
      <div className="section-heading">
        <div>
          <h2>
            <Megaphone size={21} /> Advertising &amp; organic
          </h2>
          <p>Ad spend only. Amazon selling fees are excluded.</p>
        </div>
        <div className="sync-controls">
          <button
            type="button"
            className="button secondary"
            disabled={liveLoading}
            onClick={() => setAttempt((n) => n + 1)}
          >
            <RefreshCw size={15} className={liveLoading ? 'spin' : ''} /> Refresh Ads
          </button>
          <button type="button" className="button secondary" onClick={() => setSetup(!setup)}>
            <Link2 size={16} /> Ads connection
          </button>
        </div>
      </div>

      {liveError && !live && (
        <p className="message error" role="alert">
          {liveError}
        </p>
      )}

      <div className="advertising-grid">
        <div className="ad-stat">
          <span>Advertising spend</span>
          <strong>
            {liveLoading && shownSpend == null
              ? 'Loading…'
              : shownSpend == null
                ? '—'
                : money(shownSpend)}
          </strong>
          <small>
            {live
              ? `Live · Sponsored Products (${live.clicks.toLocaleString()} clicks · ${live.impressions.toLocaleString()} impr.)`
              : entry?.spend != null
                ? `Manual · ${entry.scope}`
                : liveLoading
                  ? 'Fetching Amazon Ads report…'
                  : 'Amazon Ads unavailable'}
          </small>
        </div>
        <div className="ad-stat">
          <span>Ads-attributed purchases</span>
          <strong>
            {liveLoading && shownPurchases == null
              ? 'Loading…'
              : shownPurchases == null
                ? '—'
                : shownPurchases.toLocaleString()}
          </strong>
          <small>
            {live
              ? `Live · 7-day attribution (${money(live.sales)} attributed sales)`
              : entry?.purchases != null
                ? `Manual · ${entry.window} attribution`
                : 'Awaiting Ads report'}
          </small>
        </div>
        <div className="ad-stat">
          <span>Organic orders</span>
          <strong>—</strong>
          <small>Exact split not available from these reports</small>
        </div>
      </div>

      <div className="attribution-note">
        <strong>Orders and attributed purchases have different reporting bases.</strong>
        <p>
          Amazon Ads attributes purchases to ad interactions over a lookback window. Seller orders
          are grouped by order date. Subtracting ad purchases from order items would not give a
          verified organic count.
        </p>
        <button type="button" className="text-button" onClick={open}>
          <PencilLine size={15} />{' '}
          {entry ? 'Edit manual Ads figures' : 'Enter manual Ads figures'}
        </button>
        {entry && (
          <small>
            Manual entry for {market}, {start} to {end}; saved in this browser only.
          </small>
        )}
      </div>

      {setup && (
        <div className="ads-setup">
          <h3>Amazon Ads API connection</h3>
          <p>
            Server-side Amazon Ads OAuth is configured via <code>AMAZON_ADS_CLIENT_ID</code>,{' '}
            <code>AMAZON_ADS_CLIENT_SECRET</code>, and <code>AMAZON_ADS_REFRESH_TOKEN</code>.
            {live ? ` Connected profile: ${live.profileId} (${live.countryCode}).` : ''}
          </p>
        </div>
      )}

      {edit && (
        <form className="cost-form" onSubmit={save}>
          <div className="section-heading">
            <div>
              <h3>Manual advertising report</h3>
              <p>
                {market} · {start} to {end}. Enter spend in {currency}.
              </p>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Close Ads form"
              onClick={() => setEdit(false)}
            >
              <X size={18} />
            </button>
          </div>
          <div className="cost-fields">
            <label>
              Spend ({currency})
              <input
                type="number"
                min="0"
                step="0.01"
                value={spend}
                onChange={(e) => setSpend(e.target.value)}
                placeholder="Unknown"
              />
            </label>
            <label>
              Attributed purchases
              <input
                type="number"
                min="0"
                step="1"
                value={purchases}
                onChange={(e) => setPurchases(e.target.value)}
                placeholder="Unknown"
              />
            </label>
            <div className="ads-select-field">
              Campaign coverage
              <Dropdown
                label="Campaign coverage"
                value={scope}
                onChange={setScope}
                options={[
                  'Sponsored Products',
                  'Sponsored Brands',
                  'Sponsored Display',
                  'All sponsored ads',
                  'Unspecified',
                ].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="ads-select-field">
              Attribution window
              <Dropdown
                label="Attribution window"
                value={window}
                onChange={setWindow}
                options={['7-day', '14-day', '30-day', 'Unspecified'].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
            <button className="button primary" type="submit">
              Save manual figures
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="cost-error">
          {error}
        </p>
      )}
    </section>
  );
}
