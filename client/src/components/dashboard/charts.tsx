import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import type { PosterStatus } from '../../api/types';
import { POSTER_STATUS } from '../../lib/format';

// Validated palette (gold/blue pass lightness, chroma, CVD & contrast checks on parchment).
const C_REPORTED = '#b07a1f';
const C_VERIFIED = '#1a6fa3';
const INK = '#5c4630';
const GRID = 'rgb(92 70 48 / 0.15)';

function ChartTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-parchment-400 bg-parchment-50 px-3 py-2 text-xs text-ink shadow-lg">
      <div className="mb-1 font-semibold">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey as string} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-ink-soft">{p.name}</span>
          <span className="ml-auto font-semibold tabular-nums">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Direct label at the last point of a series (identity never relies on color alone). */
const endLabel =
  (name: string, key: string, dy: number) =>
  (p: { index: number; cx: number; cy: number; points?: unknown[]; stroke?: string; payload?: unknown }) => {
    const last = (p.points?.length ?? 14) - 1;
    if (p.index !== last) return <g key={`${key}${p.index}`} />;
    return (
      <g key={key}>
        <circle cx={p.cx} cy={p.cy} r={4} fill={p.stroke} stroke="#fbf6ea" strokeWidth={2} />
        <text x={p.cx + 8} y={p.cy + dy + 4} fill={INK} fontSize={11}>
          {name}
        </text>
      </g>
    );
  };

const shortDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Reported vs verified sightings per day. */
export function SightingsTrendChart({ data }: { data: { date: string; reported: number; verified: number }[] }) {
  const trend = data.map((t) => ({ ...t, label: shortDate(t.date) }));
  const last = trend[trend.length - 1];
  return (
    <figure className="card min-w-0 p-6 lg:col-span-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="heading-western text-lg">Sightings, last 14 days</h2>
        <div className="flex items-center gap-4 text-xs text-ink-soft" aria-label="Legend">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded" style={{ background: C_REPORTED }} /> Reported
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded" style={{ background: C_VERIFIED }} /> Verified
          </span>
        </div>
      </figcaption>
      <div className="mt-4 h-56" role="img" aria-label={`Sightings per day over the last 14 days. Today: ${last.reported} reported, ${last.verified} verified.`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={trend} margin={{ top: 8, right: 64, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="gReported" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C_REPORTED} stopOpacity={0.28} />
                <stop offset="100%" stopColor={C_REPORTED} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={18} />
            <YAxis allowDecimals={false} tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: INK, strokeDasharray: '3 3', strokeOpacity: 0.5 }} />
            <Area
              type="monotone"
              dataKey="reported"
              name="Reported"
              stroke={C_REPORTED}
              strokeWidth={2}
              fill="url(#gReported)"
              dot={endLabel('Reported', 'lr', -6)}
              activeDot={{ r: 5, stroke: '#fbf6ea', strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey="verified"
              name="Verified"
              stroke={C_VERIFIED}
              strokeWidth={2}
              fill="none"
              dot={endLabel('Verified', 'lv', +12)}
              activeDot={{ r: 5, stroke: '#fbf6ea', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** Horizontal bar chart of poster counts per status. */
export function PosterStatusChart({ data }: { data: { status: PosterStatus; count: number }[] }) {
  const breakdown = data.map((s) => ({ ...s, label: POSTER_STATUS[s.status].label }));
  return (
    <figure className="card min-w-0 p-6 lg:col-span-2">
      <figcaption>
        <h2 className="heading-western text-lg">Posters by status</h2>
      </figcaption>
      <div className="mt-4 h-56" role="img" aria-label={breakdown.map((b) => `${b.label}: ${b.count}`).join(', ')}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={breakdown} layout="vertical" margin={{ top: 0, right: 28, left: 8, bottom: 0 }} barCategoryGap={6}>
            <CartesianGrid stroke={GRID} horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="label" width={84} tick={{ fill: INK, fontSize: 12 }} tickLine={false} axisLine={false} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgb(92 70 48 / 0.08)' }} />
            <Bar
              dataKey="count"
              name="Posters"
              fill={C_REPORTED}
              radius={[0, 4, 4, 0]}
              label={{ position: 'right', fill: INK, fontSize: 11 }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
