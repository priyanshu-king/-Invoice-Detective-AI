import React from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BarChart3, PieChart as PieIcon, TrendingUp } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'
import { formatCurrency, formatMonth } from '../../lib/format'
import type { Dashboard } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'

type OverviewChartsProps = {
  dashboard: Dashboard
}

const SEVERITY_COLORS: Record<string, string> = {
  high: '#c9563c',
  critical: '#b33822',
  medium: '#c99749',
  low: '#3f8a69',
}

export default function OverviewCharts({ dashboard }: OverviewChartsProps) {
  const { resolvedTheme } = useTheme()

  const currencies = React.useMemo(() => {
    const set = new Set<string>()
    dashboard.spend_by_month.forEach((row) => set.add(row.currency))
    return Array.from(set).sort()
  }, [dashboard.spend_by_month])

  const [selectedCurrency, setSelectedCurrency] = React.useState<string>('')

  React.useEffect(() => {
    if (!currencies.length) {
      setSelectedCurrency('')
    } else if (!selectedCurrency || !currencies.includes(selectedCurrency)) {
      setSelectedCurrency(currencies[0])
    }
  }, [currencies, selectedCurrency])

  const palette = resolvedTheme === 'dark'
    ? {
        grid: 'rgba(148, 163, 184, 0.1)',
        axis: '#94a3b8',
        forest: '#10b981',
        champagne: '#2dd4bf',
        tooltipBg: '#0b111c',
        tooltipBorder: 'rgba(148, 163, 184, 0.24)',
        tooltipText: '#f1f5f9',
      }
    : {
        grid: '#e2e8f0',
        axis: '#475569',
        forest: '#047857',
        champagne: '#0d9488',
        tooltipBg: '#ffffff',
        tooltipBorder: '#cbd5e1',
        tooltipText: '#0f172a',
      }

  const volumeData = React.useMemo(
    () =>
      dashboard.invoice_volume_by_month.map((row) => ({
        month: formatMonth(row.month),
        count: row.count,
      })),
    [dashboard.invoice_volume_by_month],
  )

  const spendData = React.useMemo(
    () =>
      dashboard.spend_by_month
        .filter((row) => !selectedCurrency || row.currency === selectedCurrency)
        .map((row) => ({
          month: formatMonth(row.month),
          amount: row.amount,
          currency: row.currency,
        })),
    [dashboard.spend_by_month, selectedCurrency],
  )

  const vendorData = React.useMemo(
    () =>
      dashboard.vendor_spend.slice(0, 8).map((row) => ({
        vendor: row.vendor.length > 18 ? `${row.vendor.slice(0, 17)}…` : row.vendor,
        fullVendor: `${row.vendor} (${row.currency})`,
        amount: row.amount,
        currency: row.currency,
        invoice_count: row.invoice_count,
      })),
    [dashboard.vendor_spend],
  )

  const severityData = React.useMemo(
    () =>
      Object.entries(dashboard.findings_by_severity)
        .map(([severity, count]) => ({
          name: severity.toUpperCase(),
          key: severity.toLowerCase(),
          value: count,
        }))
        .sort((a, b) => b.value - a.value),
    [dashboard.findings_by_severity],
  )

  const tooltipStyle = {
    backgroundColor: palette.tooltipBg,
    border: `1px solid ${palette.tooltipBorder}`,
    borderRadius: '10px',
    color: palette.tooltipText,
    fontSize: '0.8rem',
  }

  return (
    <section className="analytics-grid" aria-label="Financial analytics">
      <article className="surface-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">LAST 12 MONTHS</p>
            <h2>Monthly invoice activity</h2>
          </div>
          <span className="badge badge-neutral">
            {volumeData.reduce((sum, row) => sum + row.count, 0)} invoices
          </span>
        </div>
        {volumeData.length === 0 ? (
          <EmptyState
            icon={<BarChart3 size={20} />}
            title="No monthly volume yet"
            description="Monthly invoice activity will render here once invoices are recorded."
          />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={volumeData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fill: palette.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: palette.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: palette.grid }} />
                <Bar dataKey="count" name="Invoices" fill={palette.forest} radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </article>

      <article className="surface-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">RECORDED TOTALS</p>
            <h2>Spending trends</h2>
          </div>
          {currencies.length > 1 ? (
            <label className="field" style={{ width: '110px' }}>
              <span className="visually-hidden">Filter spend chart currency</span>
              <select
                className="select"
                style={{ minHeight: '34px', padding: '4px 8px', fontSize: '0.8rem' }}
                value={selectedCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value)}
              >
                {currencies.map((cur) => (
                  <option key={cur} value={cur}>{cur}</option>
                ))}
              </select>
            </label>
          ) : (
            <span className="badge badge-neutral">{selectedCurrency || 'All currencies'}</span>
          )}
        </div>
        {spendData.length === 0 ? (
          <EmptyState
            icon={<TrendingUp size={20} />}
            title="No spending totals yet"
            description="Monthly spend trends appear as soon as saved invoices include extracted totals."
          />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={spendData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="spendGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={palette.champagne} stopOpacity={0.38} />
                    <stop offset="95%" stopColor={palette.champagne} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fill: palette.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: palette.axis, fontSize: 11 }} axisLine={false} tickLine={false} width={64} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) => [
                    formatCurrency(Number(value ?? 0), selectedCurrency || 'INR'),
                    'Spend',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke={palette.champagne}
                  strokeWidth={2.5}
                  fill="url(#spendGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </article>

      <article className="surface-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">VENDOR ANALYTICS</p>
            <h2>Top vendors by spend</h2>
          </div>
          <span className="badge badge-neutral">Recorded totals</span>
        </div>
        {vendorData.length === 0 ? (
          <EmptyState
            icon={<BarChart3 size={20} />}
            title="No vendor breakdown yet"
            description="Top vendor analytics populate after invoices with vendor names and amounts are saved."
          />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={vendorData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} horizontal={false} />
                <XAxis type="number" tick={{ fill: palette.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  dataKey="vendor"
                  type="category"
                  width={120}
                  tick={{ fill: palette.axis, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown, _name, item) => {
                    const payload = item?.payload as { currency?: string; invoice_count?: number } | undefined
                    return [
                      `${formatCurrency(Number(value ?? 0), payload?.currency ?? 'INR')} (${payload?.invoice_count ?? 0} inv)`,
                      'Total',
                    ]
                  }}
                />
                <Bar dataKey="amount" fill={palette.forest} radius={[0, 6, 6, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </article>

      <article className="surface-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">AUDIT SIGNALS</p>
            <h2>Finding severity breakdown</h2>
          </div>
          <span className="badge badge-neutral">{dashboard.total_findings} total</span>
        </div>
        {severityData.length === 0 ? (
          <EmptyState
            icon={<PieIcon size={20} />}
            title="No audit findings recorded"
            description="Findings flag arithmetic mismatches, missing fields, or duplicate signals for human review."
          />
        ) : (
          <div className="severity-chart-layout">
            <div style={{ width: '100%', height: '220px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={severityData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {severityData.map((entry) => (
                      <Cell key={entry.key} fill={SEVERITY_COLORS[entry.key] ?? palette.forest} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
              {severityData.map((entry) => (
                <li
                  key={entry.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'var(--bg-elevated)',
                    fontSize: '0.84rem',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        background: SEVERITY_COLORS[entry.key] ?? palette.forest,
                      }}
                    />
                    {entry.name}
                  </span>
                  <strong className="tabular">{entry.value}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
      </article>
    </section>
  )
}
