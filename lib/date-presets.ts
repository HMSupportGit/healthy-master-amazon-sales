export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_month'
  | 'all'
  | '7d'
  | '30d'
  | '90d'
  | 'custom';

export type PresetScope = 'amazon' | 'walmart' | 'stock';

function utcDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addUtcDays(base: Date, delta: number): string {
  const copy = new Date(base.getTime());
  copy.setUTCDate(copy.getUTCDate() + delta);
  return utcDateStr(copy);
}

export function presetRange(
  preset: Exclude<DatePreset, 'custom'>,
  scope: PresetScope = 'amazon'
): { start: string; end: string } {
  const now = new Date();
  const todayDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const today = utcDateStr(todayDate);

  switch (preset) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday': {
      const y = addUtcDays(todayDate, -1);
      return { start: y, end: y };
    }
    case 'this_month': {
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { start: utcDateStr(monthStart), end: today };
    }
    case '7d':
      return { start: addUtcDays(todayDate, -6), end: today };
    case '30d':
      return { start: addUtcDays(todayDate, -29), end: today };
    case '90d':
      return { start: addUtcDays(todayDate, -89), end: today };
    case 'all': {
      // Amazon SP-API & stock-history validate max 365-day span (366 days inclusive); Walmart allows 180 days.
      const daysBack = scope === 'walmart' ? -179 : -365;
      return { start: addUtcDays(todayDate, daysBack), end: today };
    }
  }
}

const PRESET_ORDER: Exclude<DatePreset, 'custom'>[] = [
  'today',
  'yesterday',
  'this_month',
  'all',
  '7d',
  '30d',
  '90d',
];

export function detectDatePreset(
  start: string,
  end: string,
  scope: PresetScope = 'amazon'
): DatePreset {
  for (const preset of PRESET_ORDER) {
    const r = presetRange(preset, scope);
    if (r.start === start && r.end === end) {
      return preset;
    }
  }
  return 'custom';
}

export function datePresetOptions(scope: PresetScope = 'amazon') {
  return [
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'this_month', label: 'This Month' },
    { value: 'all', label: scope === 'walmart' ? 'All (180 days)' : 'All (1 year)' },
    { value: '7d', label: 'Last 7 days' },
    { value: '30d', label: 'Last 30 days' },
    { value: '90d', label: 'Last 90 days' },
    { value: 'custom', label: 'Custom range' },
  ];
}
