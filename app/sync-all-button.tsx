'use client';
import { useState } from 'react';
import { CheckCircle2, RefreshCw, AlertCircle, X } from 'lucide-react';
import { presetRange } from '../lib/date-presets';

type TaskStatus = 'pending' | 'running' | 'done' | 'error';
type TaskItem = { id: string; label: string; status: TaskStatus; detail?: string };

async function syncAmazonSales(market: string, start: string, end: string) {
  const res = await fetch('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ market, start, end }),
  });
  const created = (await res.json()) as { reportId?: string; error?: string };
  if (!res.ok || !created.reportId) {
    throw new Error(created.error || `Failed to request ${market} sales report`);
  }
  for (let i = 0; i < 40; i++) {
    const check = await fetch(`/api/reports?market=${market}&id=${created.reportId}`);
    const data = (await check.json()) as {
      report?: { processingStatus?: string };
      data?: unknown;
      error?: string;
    };
    if (!check.ok) throw new Error(data.error || `${market} report failed`);
    if (data.data) return 'Saved to MySQL';
    const st = data.report?.processingStatus;
    if (st === 'FATAL' || st === 'CANCELLED') {
      throw new Error(`Amazon marked ${market} report ${st.toLowerCase()}`);
    }
    await new Promise((r) => setTimeout(r, 8000));
  }
  throw new Error('Still preparing on Amazon (check Reports tab)');
}

async function syncAmazonAds(market: string, start: string, end: string) {
  let reportId: string | undefined;
  for (let i = 0; i < 60; i++) {
    const params = new URLSearchParams({ market, start, end, granularity: 'daily' });
    if (reportId) params.set('reportId', reportId);
    const res = await fetch(`/api/ads?${params}`);
    const data = (await res.json()) as {
      reportId?: string;
      data?: unknown;
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || `Ads failed for ${market}`);
    if (data.data) return 'Saved to MySQL';
    if (!data.reportId) throw new Error('No reportId returned');
    reportId = data.reportId;
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Still preparing on Amazon Ads');
}

async function syncVendor(start: string, end: string) {
  const res = await fetch('/api/vendor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start, end }),
  });
  const created = (await res.json()) as { reportId?: string; error?: string };
  if (!res.ok || !created.reportId) {
    throw new Error(created.error || 'Vendor report request failed');
  }
  for (let i = 0; i < 40; i++) {
    const check = await fetch(
      `/api/vendor?${new URLSearchParams({ kind: 'report', id: created.reportId })}`
    );
    const data = (await check.json()) as {
      report?: { processingStatus?: string };
      data?: unknown;
      error?: string;
    };
    if (!check.ok) throw new Error(data.error || 'Vendor report failed');
    if (data.data) return 'Saved to MySQL';
    const st = data.report?.processingStatus;
    if (st === 'FATAL' || st === 'CANCELLED') {
      throw new Error(`Vendor report ${st.toLowerCase()}`);
    }
    await new Promise((r) => setTimeout(r, 6000));
  }
  throw new Error('Still preparing on Vendor Central');
}

export default function SyncAllButton() {
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  function updateTask(id: string, status: TaskStatus, detail?: string) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status, detail } : t)));
  }

  async function runSyncAll() {
    if (running) return;
    const amz = presetRange('all', 'amazon');
    const wm = presetRange('all', 'walmart');
    const vEndDate = new Date();
    vEndDate.setUTCDate(vEndDate.getUTCDate() - 2);
    const vStartDate = new Date(vEndDate.getTime());
    vStartDate.setUTCDate(vStartDate.getUTCDate() - 13);
    const vStart = vStartDate.toISOString().slice(0, 10);
    const vEnd = vEndDate.toISOString().slice(0, 10);

    const initial: TaskItem[] = [
      { id: 'sales-US', label: 'Amazon US Sales (1 Year)', status: 'running' },
      { id: 'sales-GB', label: 'Amazon UK Sales (1 Year)', status: 'running' },
      { id: 'sales-IN', label: 'Amazon India Sales (1 Year)', status: 'running' },
      { id: 'ads-US', label: 'Amazon US Ads Daily (Retention)', status: 'running' },
      { id: 'ads-IN', label: 'Amazon India Ads Daily (Retention)', status: 'running' },
      { id: 'vendor', label: 'Amazon Now / Vendor Sales (14 Days)', status: 'running' },
      { id: 'walmart', label: 'Walmart US Orders (180 Days)', status: 'running' },
      { id: 'inv', label: 'Inventory Snapshots (US, UK, IN, Walmart)', status: 'running' },
    ];

    setTasks(initial);
    setOpen(true);
    setRunning(true);

    const run = async (id: string, fn: () => Promise<string>) => {
      try {
        const detail = await fn();
        updateTask(id, 'done', detail);
      } catch (err) {
        updateTask(id, 'error', err instanceof Error ? err.message : 'Failed');
      }
    };

    await Promise.all([
      run('sales-US', () => syncAmazonSales('US', amz.start, amz.end)),
      run('sales-GB', () => syncAmazonSales('GB', amz.start, amz.end)),
      run('sales-IN', () => syncAmazonSales('IN', amz.start, amz.end)),
      run('ads-US', () => syncAmazonAds('US', amz.start, amz.end)),
      run('ads-IN', () => syncAmazonAds('IN', amz.start, amz.end)),
      run('vendor', () => syncVendor(vStart, vEnd)),
      run('walmart', async () => {
        const res = await fetch(
          `/api/walmart?${new URLSearchParams({ kind: 'orders', start: wm.start, end: wm.end })}`
        );
        const json = (await res.json()) as { orders?: number; error?: string };
        if (!res.ok) throw new Error(json.error || 'Walmart failed');
        return `${json.orders ?? 0} POs loaded`;
      }),
      run('inv', async () => {
        await Promise.allSettled([
          fetch('/api/inventory?market=US&refresh=1'),
          fetch('/api/inventory?market=GB&refresh=1'),
          fetch('/api/inventory?market=IN&refresh=1'),
          fetch('/api/walmart?kind=inventory'),
        ]);
        return 'Snapshots saved';
      }),
    ]);

    setRunning(false);
  }

  return (
    <>
      <button
        type="button"
        className="button primary"
        disabled={running}
        onClick={() => void runSyncAll()}
        title="Sync 1 year of data across Amazon, Amazon Now, Ads, and Walmart into MySQL"
      >
        <RefreshCw size={15} className={running ? 'spin' : ''} />{' '}
        {running ? 'Syncing all platforms…' : 'Sync All (1 Year)'}
      </button>

      {open && (
        <aside className="help-panel" style={{ marginTop: '12px', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
            <strong>1-Year Multi-Platform Sync</strong>
            <button
              type="button"
              className="icon-button"
              aria-label="Close sync progress"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px', width: '100%' }}>
            {tasks.map((t) => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                }}
              >
                {t.status === 'running' ? (
                  <RefreshCw size={14} className="spin" />
                ) : t.status === 'done' ? (
                  <CheckCircle2 size={14} color="#0d9488" />
                ) : (
                  <AlertCircle size={14} color="#dc2626" />
                )}
                <div>
                  <div style={{ fontWeight: 500 }}>{t.label}</div>
                  {t.detail && <div style={{ fontSize: '11px', color: '#64748b' }}>{t.detail}</div>}
                </div>
              </div>
            ))}
          </div>
        </aside>
      )}
    </>
  );
}
