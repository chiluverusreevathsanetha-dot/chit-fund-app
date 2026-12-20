import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui';
import { cn, formatCurrency } from '../../utils/formatters';

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;

  const collected = payload.find((p) => p.dataKey === 'collected')?.value ?? 0;
  const expected = payload.find((p) => p.dataKey === 'expected')?.value ?? 0;
  const rate = expected > 0 ? ((collected / expected) * 100).toFixed(1) : '0.0';

  return (
    <div className="rounded-control border border-border bg-surface px-3.5 py-2.5 shadow-floating">
      <p className="text-xs font-semibold text-ink-primary">{label} 2026</p>
      <div className="mt-2 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-ink-secondary">
            <span className="h-2 w-2 rounded-full bg-brand" />
            Collected
          </span>
          <span className="font-medium text-ink-primary tabular-nums">
            {formatCurrency(collected)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-ink-secondary">
            <span className="h-2 w-2 rounded-full bg-border-strong" />
            Expected
          </span>
          <span className="font-medium text-ink-primary tabular-nums">
            {formatCurrency(expected)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5 border-t border-border pt-1">
          <span className="text-ink-secondary">Recovery rate</span>
          <span className="font-semibold text-status-success tabular-nums">{rate}%</span>
        </div>
      </div>
    </div>
  );
}

const Y_TICKS = [0, 300000, 600000, 900000, 1200000];

export function CollectionAnalyticsChart({ data = [] }) {
  const [range, setRange] = useState('6m');

  const visibleData = useMemo(() => {
    if (range === '6m') {
      return data.slice(-6);
    }
    return data;
  }, [data, range]);

  const totalCollected = useMemo(
    () => visibleData.reduce((sum, d) => sum + d.collected, 0),
    [visibleData]
  );

  const totalExpected = useMemo(
    () => visibleData.reduce((sum, d) => sum + d.expected, 0),
    [visibleData]
  );

  const remainingVariance = Math.max(0, totalExpected - totalCollected);
  const recoveryRate =
    totalExpected > 0 ? ((totalCollected / totalExpected) * 100).toFixed(1) : '0.0';

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        action={
          <div className="inline-flex rounded-control border border-border bg-canvas p-0.5">
            {[
              { id: '6m', label: '6 months' },
              { id: '12m', label: '12 months' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRange(tab.id)}
                className={cn(
                  'rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors duration-150',
                  range === tab.id
                    ? 'bg-surface text-ink-primary shadow-card'
                    : 'text-ink-secondary hover:text-ink-primary'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      >
        <CardTitle>Collection analytics</CardTitle>
        <CardDescription>
          Collected vs expected monthly installments · {recoveryRate}% recovery over{' '}
          {range === '6m' ? '6 months' : '12 months'}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-5">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-brand" aria-hidden="true" />
            <span className="text-ink-secondary">Collected</span>
            <span className="font-semibold text-ink-primary tabular-nums">
              {formatCurrency(totalCollected)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-border-strong" aria-hidden="true" />
            <span className="text-ink-secondary">Expected</span>
            <span className="font-semibold text-ink-primary tabular-nums">
              {formatCurrency(totalExpected)}
            </span>
          </div>
        </div>

        <div className="min-h-[280px] flex-1 w-full">
          <ResponsiveContainer width="100%" height="100%" minHeight={280}>
            <BarChart
              data={visibleData}
              margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
              barGap={4}
            >
              <CartesianGrid stroke="#E5E9F0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="month"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#778397', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}
                dy={6}
              />
              <YAxis
                domain={[0, 1200000]}
                ticks={Y_TICKS}
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#778397', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                tickFormatter={(val) => (val === 0 ? '₹0' : `₹${val / 100000}L`)}
                width={48}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(236, 239, 244, 0.5)' }} />
              <Bar
                dataKey="collected"
                name="Collected"
                fill="#356AE6"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="expected"
                name="Expected"
                fill="#D0D7E2"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-border pt-4 text-xs">
          <div>
            <p className="text-ink-secondary">Period collected</p>
            <p className="mt-1 text-sm font-semibold text-ink-primary tabular-nums">
              {formatCurrency(totalCollected)}
            </p>
          </div>
          <div>
            <p className="text-ink-secondary">Period shortfall</p>
            <p className="mt-1 text-sm font-semibold text-ink-primary tabular-nums">
              {formatCurrency(remainingVariance)}
            </p>
          </div>
          <div>
            <p className="text-ink-secondary">Recovery ratio</p>
            <p className="mt-1 text-sm font-semibold text-status-success tabular-nums">
              {recoveryRate}%
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
