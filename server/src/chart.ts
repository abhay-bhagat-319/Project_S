export interface DailyCountPoint {
  date: string; // YYYY-MM-DD
  newUsers: number;
  cumulativeUsers: number;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = MONTH_NAMES[monthIdx] ?? parts[1];
  return `${month} ${day}`;
}

export function buildUtcDateRange(days: number, endDate: Date = new Date()): string[] {
  const clampedDays = Math.max(7, Math.min(90, Math.floor(days)));
  const dates: string[] = [];
  const endUtc = Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate());
  for (let offset = clampedDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(endUtc - offset * 86400_000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

export function buildCumulativeSeries(
  dates: string[],
  dailyRows: Array<{ first_seen_date: string; count: number | string }>,
  totalUsers: number
): { points: DailyCountPoint[]; windowNewUsers: number; todayNewUsers: number } {
  const byDate = new Map<string, number>();
  let windowNewUsers = 0;

  for (const row of dailyRows) {
    const count = Number(row.count ?? 0);
    if (Number.isFinite(count) && count > 0) {
      byDate.set(row.first_seen_date, count);
    }
  }

  for (const d of dates) {
    windowNewUsers += byDate.get(d) ?? 0;
  }

  const baselineBeforeWindow = Math.max(0, totalUsers - windowNewUsers);
  let running = baselineBeforeWindow;
  const points: DailyCountPoint[] = dates.map((date) => {
    const newUsers = byDate.get(date) ?? 0;
    running += newUsers;
    return {
      date,
      newUsers,
      cumulativeUsers: running,
    };
  });

  const todayNewUsers = points.length > 0 ? points[points.length - 1].newUsers : 0;
  return { points, windowNewUsers, todayNewUsers };
}

function niceCeil(value: number): number {
  if (value <= 5) return Math.max(1, value);
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  if (normalized <= 1.2) return Math.ceil(1.2 * magnitude);
  if (normalized <= 1.5) return Math.ceil(1.5 * magnitude);
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 3) return 3 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

export function renderLifetimeUsersChartSvg(params: {
  points: DailyCountPoint[];
  totalUsers: number;
  windowNewUsers: number;
  todayNewUsers: number;
}): string {
  const { points, totalUsers, windowNewUsers, todayNewUsers } = params;
  const width = 720;
  const height = 260;

  const plotLeft = 58;
  const plotRight = 688;
  const plotTop = 86;
  const plotBottom = 208;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  const minVal = points.reduce((m, p) => Math.min(m, p.cumulativeUsers), totalUsers);
  const maxVal = points.reduce((m, p) => Math.max(m, p.cumulativeUsers), totalUsers);
  const yMin = minVal === maxVal ? Math.max(0, minVal - 1) : Math.max(0, Math.floor(minVal * 0.9));
  const yMax = Math.max(yMin + 1, niceCeil(maxVal));
  const ySpan = yMax - yMin;

  const maxDaily = Math.max(1, ...points.map((p) => p.newUsers));
  const n = Math.max(2, points.length);

  const coords = points.map((p, idx) => {
    const x = plotLeft + (idx / (n - 1)) * plotWidth;
    const ratio = (p.cumulativeUsers - yMin) / ySpan;
    const y = plotBottom - ratio * plotHeight;
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${plotBottom} L ${coords[0].x.toFixed(1)} ${plotBottom} Z`
      : '';

  const barWidth = Math.max(4, Math.floor(plotWidth / n) - 4);
  const dailyBars = coords
    .filter((c) => c.newUsers > 0)
    .map((c) => {
      const barH = Math.max(3, Math.round((c.newUsers / maxDaily) * (plotHeight * 0.28)));
      const bx = (c.x - barWidth / 2).toFixed(1);
      const by = (plotBottom - barH).toFixed(1);
      return `<rect x="${bx}" y="${by}" width="${barWidth}" height="${barH}" rx="2" fill="#60cc77" opacity="0.28" />`;
    })
    .join('\n    ');

  const yMid = Math.round(yMin + ySpan / 2);
  const yTicks = [
    { val: yMax, y: plotTop },
    { val: yMid, y: plotTop + plotHeight / 2 },
    { val: yMin, y: plotBottom },
  ];

  const gridLines = yTicks
    .map(
      (t) =>
        `<line x1="${plotLeft}" y1="${t.y.toFixed(1)}" x2="${plotRight}" y2="${t.y.toFixed(1)}" stroke="#30363d" stroke-dasharray="3 4" stroke-width="1" />` +
        `<text x="${plotLeft - 10}" y="${(t.y + 4).toFixed(1)}" text-anchor="end" fill="#8b949e" font-size="11">${t.val.toLocaleString('en-US')}</text>`
    )
    .join('\n    ');

  const xTickIndices = Array.from(
    new Set([0, Math.floor((points.length - 1) / 3), Math.floor(((points.length - 1) * 2) / 3), points.length - 1])
  ).filter((i) => i >= 0 && i < coords.length);

  const xLabels = xTickIndices
    .map((i) => {
      const c = coords[i];
      const anchor = i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle';
      return `<text x="${c.x.toFixed(1)}" y="${plotBottom + 18}" text-anchor="${anchor}" fill="#8b949e" font-size="11">${formatShortDate(c.date)}</text>`;
    })
    .join('\n    ');

  const lastPoint = coords[coords.length - 1];
  const deltaText =
    todayNewUsers > 0
      ? `+${todayNewUsers.toLocaleString('en-US')} today`
      : `+${windowNewUsers.toLocaleString('en-US')} in ${points.length}d`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Project_S Lifetime Users: ${totalUsers}">
  <defs>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8B78FF" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#8B78FF" stop-opacity="0.00" />
    </linearGradient>
    <linearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#8B78FF" />
      <stop offset="100%" stop-color="#E2DCFF" />
    </linearGradient>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16" fill="#0d1117" stroke="#30363d" />

  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">
    <circle cx="34" cy="36" r="5" fill="#60cc77" />
    <text x="48" y="41" fill="#f0f6fc" font-size="16" font-weight="700">Project_S · Lifetime Users</text>
    <text x="30" y="60" fill="#8b949e" font-size="12">One-way SHA-256 unique devices · Past ${points.length} days</text>

    <text x="${plotRight}" y="42" text-anchor="end" fill="#f0f6fc" font-size="26" font-weight="800">${totalUsers.toLocaleString('en-US')}</text>
    <rect x="${plotRight - 96}" y="49" width="96" height="20" rx="10" fill="#8B78FF" fill-opacity="0.18" stroke="#8B78FF" stroke-opacity="0.45" />
    <text x="${plotRight - 48}" y="63" text-anchor="middle" fill="#E2DCFF" font-size="11" font-weight="600">${deltaText}</text>

    ${gridLines}
    ${dailyBars}
    ${areaPath ? `<path d="${areaPath}" fill="url(#areaGrad)" />` : ''}
    ${linePath ? `<path d="${linePath}" fill="none" stroke="url(#lineGrad)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
    ${lastPoint ? `<circle cx="${lastPoint.x.toFixed(1)}" cy="${lastPoint.y.toFixed(1)}" r="6" fill="#8B78FF" fill-opacity="0.28" /><circle cx="${lastPoint.x.toFixed(1)}" cy="${lastPoint.y.toFixed(1)}" r="3.5" fill="#E2DCFF" />` : ''}
    ${xLabels}

    <text x="30" y="244" fill="#6e7681" font-size="11">Click graph to inspect live ping data handling · Auto-updates periodically</text>
    <text x="${plotRight}" y="244" text-anchor="end" fill="#6e7681" font-size="11">Daily new installs (green) · Total (purple)</text>
  </g>
</svg>`;
}

export function renderLifetimeUsersBadgeSvg(totalUsers: number): string {
  const label = 'lifetime users';
  const value = totalUsers.toLocaleString('en-US');
  const labelWidth = 92;
  const valueWidth = Math.max(42, value.length * 8 + 18);
  const totalWidth = labelWidth + valueWidth;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" viewBox="0 0 ${totalWidth} 20" role="img" aria-label="${label}: ${value}">
  <clipPath id="r"><rect width="${totalWidth}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="#1f1f23"/>
    <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="#8B78FF"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${labelWidth / 2}" y="14">${label}</text>
    <text x="${labelWidth + valueWidth / 2}" y="14" font-weight="700">${value}</text>
  </g>
</svg>`;
}
