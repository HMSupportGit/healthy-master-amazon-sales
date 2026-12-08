'use client';
import { useEffect, useState } from 'react';
import { Download, RefreshCw, Save } from 'lucide-react';
import type { InventoryItem } from '../lib/inventory';
import type { StockRow } from '../lib/stock-history';

type Snapshot = { checkedAt: string; items: StockRow[] };
type History = { opening: Snapshot | null; closing: Snapshot | null };

function monthBounds(month: string) {
  const [y, m] = month.split('-').map(Number);
  const start = `${month}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  return { start, end: lastDay > today ? today : lastDay };
}

export default function StockLedger({
  market,
  items,
}: {
  market: string;
  items: InventoryItem[];
}) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [history, setHistory] = useState<History>({ opening: null, closing: null });
  const [inward, setInward] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingSku, setSavingSku] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    async function load() {
      try {
        const { start, end } = monthBounds(month);
        const [histRes, ledgRes] = await Promise.all([
          fetch(
            `/api/stock-history?${new URLSearchParams({
              platform: 'amazon',
              market,
              start,
              end,
            })}`
          ),
          fetch(
            `/api/stock-ledger?${new URLSearchParams({
              platform: 'amazon',
              market,
              month,
            })}`
          ),
        ]);
        const histJson = (await histRes.json()) as History & { error?: string };
        const ledgJson = (await ledgRes.json()) as {
          inward?: Record<string, number>;
          error?: string;
        };
        if (!ledgRes.ok) throw new Error(ledgJson.error || 'Stock ledger unavailable.');
        if (!active) return;

        setHistory(
          histRes.ok
            ? { opening: histJson.opening ?? null, closing: histJson.closing ?? null }
            : { opening: null, closing: null }
        );
        const map = ledgJson.inward ?? {};
        setInward(map);
        setDrafts(
          Object.fromEntries(Object.entries(map).map(([k, v]) => [k, String(v)]))
        );
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Stock ledger unavailable.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [market, month, attempt]);

  const openingBySku = new Map<string, number>();
  for (const row of history.opening?.items ?? []) {
    openingBySku.set(row.sku, (openingBySku.get(row.sku) ?? 0) + row.available);
  }

  const closingBySku = new Map<string, number>();
  for (const row of history.closing?.items ?? []) {
    closingBySku.set(row.sku, (closingBySku.get(row.sku) ?? 0) + row.available);
  }

  async function saveInward(sku: string) {
    const raw = drafts[sku] ?? '0';
    const qty = Number(raw);
    if (!Number.isSafeInteger(qty) || qty < 0) {
      setError('Stock In quantity must be a whole number >= 0.');
      return;
    }
    setSavingSku(sku);
    setError('');
    try {
      const res = await fetch('/api/stock-ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'amazon', market, month, sku, qty }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not save Stock In.');
      setInward((prev) => ({ ...prev, [sku]: qty }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Stock In.');
    } finally {
      setSavingSku(null);
    }
  }

  function exportCSV() {
    if (!items.length) return;
    const safe = (v: unknown) =>
      `"${String(v ?? 'Unavailable').replace(/^[=+@-]/, "'").replaceAll('"', '""')}"`;
    const header = [
      'Month',
      'SKU',
      'Product',
      'Opening Stock',
      'Stock In',
      'Total Stock (Opening + In)',
      'Current Available',
      'Closing Snapshot',
    ];
    const body = items.map((i) => {
      const op = openingBySku.get(i.sku) ?? null;
      const inQty = inward[i.sku] ?? 0;
      const total = op !== null ? op + inQty : inQty;
      const cl = closingBySku.get(i.sku) ?? null;
      return [month, i.sku, i.name, op, inQty, total, i.available, cl];
    });
    const csv = '\uFEFF' + [header, ...body].map((r) => r.map(safe).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `stock-ledger-${market}-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="stock-comparison">
      <div className="section-heading">
        <div>
          <h2>Monthly stock ledger</h2>
          <p>Opening stock + Stock In = Total stock, compared against current &amp; closing stock.</p>
        </div>
        <button
          type="button"
          className="button secondary"
          disabled={!items.length || loading}
          onClick={exportCSV}
        >
          <Download size={16} /> Export ledger CSV
        </button>
      </div>

      <div className="stock-date-controls">
        <label>
          Month
          <input
            type="month"
            aria-label="Stock ledger month"
            value={month}
            max={currentMonth}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="button secondary"
          disabled={loading}
          onClick={() => setAttempt((n) => n + 1)}
        >
          <RefreshCw size={16} className={loading ? 'spin' : ''} /> Refresh ledger
        </button>
      </div>

      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status">Loading monthly stock ledger…</p>
      ) : (
        <div className="table-scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Product / SKU</th>
                <th>Opening Stock</th>
                <th>Stock In</th>
                <th>Total Stock</th>
                <th>Current Available</th>
                <th>Closing Snapshot</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const op = openingBySku.get(item.sku) ?? null;
                const savedIn = inward[item.sku] ?? 0;
                const draftVal = drafts[item.sku] ?? String(savedIn);
                const total = op !== null ? op + savedIn : savedIn;
                const cl = closingBySku.get(item.sku) ?? null;
                const dirty = Number(draftVal) !== savedIn;

                return (
                  <tr key={`${item.sku}:${item.fnsku}:${idx}`}>
                    <td>
                      <div className="stock-product">
                        <strong>{item.name}</strong>
                        <small>{item.sku}</small>
                      </div>
                    </td>
                    <td>{op ?? 'Unavailable'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Stock In for ${item.sku}`}
                          value={draftVal}
                          onChange={(e) =>
                            setDrafts((prev) => ({ ...prev, [item.sku]: e.target.value }))
                          }
                          style={{ width: '80px', padding: '4px 6px' }}
                        />
                        <button
                          type="button"
                          className="button secondary"
                          disabled={savingSku === item.sku || !dirty}
                          onClick={() => void saveInward(item.sku)}
                          title="Save Stock In to MySQL"
                          style={{ padding: '4px 8px' }}
                        >
                          <Save size={14} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <strong>{total}</strong>
                    </td>
                    <td>{item.available}</td>
                    <td>{cl ?? 'Unavailable'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
