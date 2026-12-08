'use client';
import { useEffect, useState } from 'react';
import { CalendarDays, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import Dropdown from '../dropdown';
import {
  datePresetOptions,
  detectDatePreset,
  presetRange,
  type DatePreset,
} from '../../lib/date-presets';

type VendorOrderRow = {
  poNumber: string;
  state: string;
  date: string;
  itemsCount: number;
  units: number;
  cost: number;
};

type VendorOrdersData = {
  orders: VendorOrderRow[];
  totalOrders: number;
  totalUnits: number;
  totalCost: number;
  currency: string;
  checkedAt: string;
};

export default function VendorDashboard({
  start,
  end,
  setStart,
  setEnd,
}: {
  start: string;
  end: string;
  setStart: (v: string) => void;
  setEnd: (v: string) => void;
}) {
  const [data, setData] = useState<VendorOrdersData | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    async function load() {
      try {
        const res = await fetch(
          `/api/vendor?${new URLSearchParams({ kind: 'orders', start, end })}`
        );
        const json = (await res.json()) as VendorOrdersData & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Amazon Now / Vendor is unavailable.');
        if (active) setData(json);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Amazon Now / Vendor is unavailable.');
        }
      } finally {
        if (active) setBusy(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [start, end, attempt]);

  const money = (n: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);

  function exportCSV() {
    if (!data?.orders.length) return;
    const safe = (v: unknown) =>
      `"${String(v ?? '').replace(/^[=+@-]/, "'").replaceAll('"', '""')}"`;
    const header = ['PO Number', 'Date', 'State', 'Line Items', 'Units', 'Cost (INR)'];
    const body = data.orders.map((o) => [
      o.poNumber,
      o.date,
      o.state,
      o.itemsCount,
      o.units,
      o.cost.toFixed(2),
    ]);
    const csv = '\uFEFF' + [header, ...body].map((r) => r.map(safe).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `amazon-now-vendor-${start}-${end}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="walmart-workspace">
      <div className="page-heading">
        <div>
          <h1>Amazon Now / Vendor Central</h1>
          <p>Purchase orders &amp; wholesale activity for Amazon India Vendor Central.</p>
        </div>
        <button
          type="button"
          className="button secondary"
          disabled={busy || !data?.orders.length}
          onClick={exportCSV}
        >
          <Download size={16} /> Export CSV
        </button>
      </div>

      <div className="filterbar">
        <div className="market-picker">
          <CalendarDays size={16} />
          <Dropdown
            label="Vendor date preset"
            value={detectDatePreset(start, end, 'amazon')}
            disabled={busy}
            onChange={(v) => {
              if (v === 'custom') return;
              const r = presetRange(v as Exclude<DatePreset, 'custom'>, 'amazon');
              setStart(r.start);
              setEnd(r.end);
            }}
            options={datePresetOptions('amazon')}
          />
        </div>
        <div className="date-range">
          <input
            type="date"
            aria-label="Vendor start date"
            value={start}
            max={end}
            onChange={(e) => setStart(e.target.value)}
          />
          <span>to</span>
          <input
            type="date"
            aria-label="Vendor end date"
            value={end}
            min={start}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={() => setAttempt((n) => n + 1)}
        >
          <RefreshCw size={16} className={busy ? 'spin' : ''} /> Refresh Vendor
        </button>
      </div>

      {error && (
        <div className="message error" role="alert">
          {error}
        </div>
      )}

      <div className="inventory-stats">
        <div className="inventory-stat tone-0">
          <span>Purchase orders</span>
          <strong>{data ? data.totalOrders.toLocaleString() : '—'}</strong>
        </div>
        <div className="inventory-stat tone-1">
          <span>Units ordered</span>
          <strong>{data ? data.totalUnits.toLocaleString() : '—'}</strong>
        </div>
        <div className="inventory-stat tone-2">
          <span>Total PO cost (INR)</span>
          <strong>{data ? money(data.totalCost) : '—'}</strong>
        </div>
      </div>

      {busy ? (
        <div className="empty">
          <h3>Loading Amazon Now / Vendor orders…</h3>
          <p>Fetching purchase orders from Vendor Central.</p>
        </div>
      ) : data && data.orders.length > 0 ? (
        <section className="product-section">
          <div className="table-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Line Items</th>
                  <th>Units</th>
                  <th>Cost (INR)</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.poNumber}>
                    <td>
                      <strong>{o.poNumber}</strong>
                    </td>
                    <td>{o.date || '—'}</td>
                    <td>{o.state}</td>
                    <td>{o.itemsCount}</td>
                    <td>{o.units}</td>
                    <td>{money(o.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        !error && (
          <div className="empty">
            <h3>No purchase orders found</h3>
            <p>Try expanding the date range to see Vendor Central purchase orders.</p>
          </div>
        )
      )}

      <footer className="workspace-footer">
        <span>
          <ShieldCheck size={14} /> Credentials stay on the server
        </span>
        <span>Amazon Now / Vendor Central · India (INR)</span>
      </footer>
    </div>
  );
}
