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

type VendorSalesProduct = {
  asin: string;
  orderedUnits: number;
  orderedRevenue: number;
  shippedUnits: number;
  shippedRevenue: number;
};

export default function VendorDashboard({
  view = 'overview',
  start,
  end,
  setStart,
  setEnd,
}: {
  view?: 'overview' | 'products';
  start: string;
  end: string;
  setStart: (v: string) => void;
  setEnd: (v: string) => void;
}) {
  const [data, setData] = useState<VendorOrdersData | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [salesProducts, setSalesProducts] = useState<VendorSalesProduct[] | null>(null);
  const [salesBusy, setSalesBusy] = useState(true);
  const [salesError, setSalesError] = useState('');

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

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setSalesProducts(null);
    setSalesError('');
    setSalesBusy(true);

    async function loadSales() {
      try {
        const createRes = await fetch('/api/vendor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ start, end }),
        });
        const created = (await createRes.json()) as { reportId?: string; error?: string };
        if (!createRes.ok || !created.reportId) {
          throw new Error(created.error || 'Could not request Vendor sales report.');
        }

        const poll = async (polls = 0) => {
          if (!active) return;
          const res = await fetch(
            `/api/vendor?${new URLSearchParams({ kind: 'report', id: created.reportId! })}`
          );
          const json = (await res.json()) as {
            report?: { processingStatus?: string };
            data?: { products: VendorSalesProduct[] } | null;
            error?: string;
          };
          if (!res.ok) throw new Error(json.error || 'Vendor sales report failed.');
          if (!active) return;

          if (json.data) {
            setSalesProducts(json.data.products);
            setSalesBusy(false);
            return;
          }
          const st = json.report?.processingStatus;
          if (st === 'FATAL' || st === 'CANCELLED') {
            throw new Error(`Amazon marked Vendor sales report ${st.toLowerCase()}.`);
          }
          if (polls < 36) {
            timer = setTimeout(() => void poll(polls + 1), 5000);
          } else {
            setSalesBusy(false);
            setSalesError('Vendor sales report is still preparing. Click Refresh Vendor shortly.');
          }
        };

        await poll(0);
      } catch (err) {
        if (active) {
          setSalesBusy(false);
          setSalesError(err instanceof Error ? err.message : 'Vendor sales report unavailable.');
        }
      }
    }

    void loadSales();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [start, end, attempt]);

  const money = (n: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);

  const salesTotals = salesProducts?.reduce(
    (a, p) => ({
      orderedRevenue: a.orderedRevenue + p.orderedRevenue,
      orderedUnits: a.orderedUnits + p.orderedUnits,
      shippedUnits: a.shippedUnits + p.shippedUnits,
    }),
    { orderedRevenue: 0, orderedUnits: 0, shippedUnits: 0 }
  );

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
          <p>Customer sales (Retail Analytics) &amp; wholesale Purchase Orders for India.</p>
        </div>
        <button
          type="button"
          className="button secondary"
          disabled={busy || !data?.orders.length}
          onClick={exportCSV}
        >
          <Download size={16} /> Export PO CSV
        </button>
      </div>

      <div className="filterbar">
        <div className="market-picker">
          <CalendarDays size={16} />
          <Dropdown
            label="Vendor date preset"
            value={detectDatePreset(start, end, 'amazon')}
            disabled={busy || salesBusy}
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
          disabled={busy || salesBusy}
          onClick={() => setAttempt((n) => n + 1)}
        >
          <RefreshCw size={16} className={busy || salesBusy ? 'spin' : ''} /> Refresh Vendor
        </button>
      </div>

      {salesError && (
        <div className="message error" role="alert">
          {salesError}
        </div>
      )}

      <div className="inventory-stats">
        <div className="inventory-stat tone-0">
          <span>Ordered revenue (Retail)</span>
          <strong>
            {salesBusy ? 'Loading…' : salesTotals ? money(salesTotals.orderedRevenue) : '—'}
          </strong>
        </div>
        <div className="inventory-stat tone-1">
          <span>Ordered units (Retail)</span>
          <strong>
            {salesBusy ? 'Loading…' : salesTotals ? salesTotals.orderedUnits.toLocaleString() : '—'}
          </strong>
        </div>
        <div className="inventory-stat tone-2">
          <span>Shipped units (Retail)</span>
          <strong>
            {salesBusy ? 'Loading…' : salesTotals ? salesTotals.shippedUnits.toLocaleString() : '—'}
          </strong>
        </div>
        <div className="inventory-stat tone-3">
          <span>Wholesale POs / Cost</span>
          <strong>
            {data ? `${data.totalOrders} POs · ${money(data.totalCost)}` : '—'}
          </strong>
        </div>
      </div>

      {view === 'products' && (salesBusy ? (
        <div className="empty">
          <h3>Loading Customer sales by ASIN…</h3>
          <p>Fetching Vendor Retail Analytics report.</p>
        </div>
      ) : salesProducts && salesProducts.length > 0 ? (
        <section className="product-section">
          <div className="section-heading">
            <div>
              <h2>Customer sales by ASIN (Retail Analytics)</h2>
              <p>Matches Amazon Vendor Central Sales report.</p>
            </div>
            <span className="subtle">{salesProducts.length} ASINs</span>
          </div>
          <div className="table-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>ASIN</th>
                  <th>Ordered Revenue (INR)</th>
                  <th>Ordered Units</th>
                  <th>Shipped Units</th>
                </tr>
              </thead>
              <tbody>
                {salesProducts.map((p) => (
                  <tr key={p.asin}>
                    <td>
                      <strong>{p.asin}</strong>
                    </td>
                    <td>{money(p.orderedRevenue)}</td>
                    <td>{p.orderedUnits.toLocaleString()}</td>
                    <td>{p.shippedUnits.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        !salesError && (
          <div className="empty">
            <h3>No ASIN sales found</h3>
            <p>Try a different date range or click Refresh Vendor.</p>
          </div>
        )
      ))}

      {view === 'overview' && error && (
        <div className="message error" role="alert">
          {error}
        </div>
      )}

      {view === 'overview' && (busy ? (
        <div className="empty">
          <h3>Loading Amazon Now / Vendor orders…</h3>
          <p>Fetching purchase orders from Vendor Central.</p>
        </div>
      ) : data && data.orders.length > 0 ? (
        <section className="product-section">
          <div className="section-heading">
            <div>
              <h2>Wholesale Purchase Orders</h2>
              <p>{data.totalUnits.toLocaleString()} units ordered by Amazon.</p>
            </div>
            <span className="subtle">{data.totalOrders} POs</span>
          </div>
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
      ))}

      <footer className="workspace-footer">
        <span>
          <ShieldCheck size={14} /> Credentials stay on the server
        </span>
        <span>Amazon Now / Vendor Central · India (INR)</span>
      </footer>
    </div>
  );
}
