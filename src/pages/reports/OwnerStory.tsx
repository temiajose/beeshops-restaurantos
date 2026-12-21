import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Telescope,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from 'lucide-react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/fetchAll'
import type { Report } from './Reports'

const COLORS = [
  '#f2a35e',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#f97316',
  '#84cc16',
]
const WAT_OFFSET_MS = 60 * 60 * 1000

const fmtN = (n: number) => '₦' + Math.round(n || 0).toLocaleString('en-NG')
const pct = (current: number, base: number) => (base > 0 ? ((current - base) / base) * 100 : null)

/** Business day key (8am–8am WAT) for a timestamp. */
function businessDayKey(iso: string): string {
  const wat = new Date(new Date(iso).getTime() + WAT_OFFSET_MS)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  return wat.toISOString().slice(0, 10)
}

function dayLabel(key: string): string {
  return new Date(`${key}T12:00:00+01:00`).toLocaleDateString('en-NG', {
    timeZone: 'Africa/Lagos',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

interface DayPoint {
  key: string
  label: string
  revenue: number
  orders: number
}

interface Props {
  report: Report
  /** ISO bounds of the report window (8am–8am WAT business days). */
  windowStart: string
  windowEnd: string
}

export default function OwnerStory({ report, windowStart, windowEnd }: Props) {
  const isWeekly = report.reportType === 'week'
  const periodWord = isWeekly ? 'This week' : 'Today'
  // One more week of history than the window itself, for the comparison
  const dayCount = isWeekly ? 14 : 8

  const [days, setDays] = useState<DayPoint[]>([])
  const [lowStock, setLowStock] = useState(0)
  const [openOrders, setOpenOrders] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const lastKey = businessDayKey(new Date(new Date(windowEnd).getTime() - 1).toISOString())
      const keys = Array.from({ length: dayCount }, (_, i) => {
        const d = new Date(`${lastKey}T08:00:00+01:00`)
        d.setDate(d.getDate() - (dayCount - 1 - i))
        return d.toISOString().slice(0, 10)
      })
      const from = new Date(`${keys[0]}T08:00:00+01:00`).toISOString()
      const [orderRows, stockRes, openRes] = await Promise.all([
        fetchAllRows<any>(
          (f, t) =>
            supabase
              .from('orders')
              .select(
                'id, closed_at, total_amount, order_items(total_price, return_accepted, status)'
              )
              .eq('status', 'paid')
              .gte('closed_at', from)
              .lt('closed_at', windowEnd)
              .order('id', { ascending: true })
              .range(f, t),
          'owner story orders'
        ),
        supabase.from('inventory').select('id, current_stock, minimum_stock').eq('is_active', true),
        supabase.from('orders').select('id').eq('status', 'open'),
      ])
      if (cancelled) return

      const map: Record<string, DayPoint> = {}
      for (const key of keys) map[key] = { key, label: dayLabel(key), revenue: 0, orders: 0 }
      for (const o of orderRows) {
        if (!o.closed_at) continue
        const key = businessDayKey(o.closed_at)
        if (!map[key]) continue
        const net = (o.order_items || [])
          .filter(
            (i: { return_accepted?: boolean; status?: string }) =>
              !i.return_accepted && (i.status || '').toLowerCase() !== 'cancelled'
          )
          .reduce((s: number, i: { total_price?: number }) => s + (i.total_price || 0), 0)
        map[key].revenue += net
        map[key].orders++
      }
      setDays(keys.map((k) => map[k]))
      setLowStock(
        (stockRes.data || []).filter(
          (i: { current_stock: number; minimum_stock: number }) =>
            i.current_stock <= i.minimum_stock
        ).length
      )
      setOpenOrders((openRes.data || []).length)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [windowStart, windowEnd, dayCount])

  const { prevTotal, currentTotal, weekAvg, prevAvgOrder, yesterdayRevenue } = useMemo(() => {
    const prev = days.slice(0, 7)
    const current = days.slice(7)
    const prevTotal = prev.reduce((s, d) => s + d.revenue, 0)
    const currentTotal = current.reduce((s, d) => s + d.revenue, 0)
    const prevOrders = prev.reduce((s, d) => s + d.orders, 0)
    return {
      prevTotal,
      currentTotal,
      weekAvg: prev.length ? prevTotal / prev.length : 0,
      prevAvgOrder: prevOrders ? prevTotal / prevOrders : 0,
      yesterdayRevenue: days[days.length - 2]?.revenue ?? 0,
    }
  }, [days])

  const vsYesterday = pct(report.totalRevenue, yesterdayRevenue)
  const vsPrev = isWeekly ? pct(currentTotal, prevTotal) : pct(report.totalRevenue, weekAvg)

  const paymentData = useMemo(
    () =>
      Object.entries(report.byPayment)
        .filter(([, v]) => v > 0)
        .map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }))
        .sort((a, b) => b.value - a.value),
    [report.byPayment]
  )
  const topPayment = paymentData[0]
  const topItem = report.topItems[0]
  const topCategory = report.byCategory[0]
  const topStaff = report.staffPerformance[0]
  const payoutsTotal = report.payouts.reduce(
    (s, p) => s + Number((p as { amount?: number }).amount || 0),
    0
  )

  const working: string[] = []
  const adjust: string[] = []

  if (report.cancelledOrders === 0 && report.returnedItems === 0)
    working.push(`No cancelled orders and no returned items ${isWeekly ? 'this week' : 'today'}.`)
  if (report.avgOrderValue > 0 && report.avgOrderValue >= prevAvgOrder)
    working.push(
      `Average order value is ${fmtN(report.avgOrderValue)} across ${report.paidOrdersCount} paid order${report.paidOrdersCount === 1 ? '' : 's'}${prevAvgOrder > 0 ? `, ahead of the ${fmtN(prevAvgOrder)} norm` : ''}.`
    )
  if (topItem)
    working.push(
      `Top seller: ${topItem.name} — ${topItem.quantity} served, ${fmtN(topItem.revenue)}.`
    )
  if (paymentData.length >= 3)
    working.push(
      `${paymentData.length} payment methods in use, so the business is not dependent on one channel.`
    )
  if (openOrders === 0)
    working.push('Every order was closed out — no open orders left on the floor.')
  if (topStaff)
    working.push(`${topStaff.name} led the floor with ${fmtN(topStaff.revenue)} in sales.`)

  if (lowStock > 0)
    adjust.push(
      `${lowStock} item${lowStock === 1 ? '' : 's'} at or below minimum stock — restock before the next service.`
    )
  if (report.totalDebtCreated > 0)
    adjust.push(
      `${fmtN(report.totalDebtCreated)} of new credit was extended; outstanding debt is ${fmtN(report.totalDebt)}.`
    )
  if (report.cancelledOrders > 0) adjust.push(`${report.cancelledOrders} order(s) cancelled.`)
  if (report.returnedItems > 0)
    adjust.push(`${report.returnedItems} item(s) returned worth ${fmtN(report.returnedValue)}.`)
  if (openOrders > 0) adjust.push(`${openOrders} order(s) still open at report time.`)
  if (payoutsTotal > 0) adjust.push(`${fmtN(payoutsTotal)} paid out.`)
  if (report.avgOrderValue > 0 && report.avgOrderValue < prevAvgOrder)
    adjust.push(
      `Average order value ${fmtN(report.avgOrderValue)} is below the ${fmtN(prevAvgOrder)} norm.`
    )
  if (vsPrev !== null && vsPrev < 0)
    adjust.push(
      `Revenue is ${Math.abs(vsPrev).toFixed(1)}% below ${isWeekly ? 'the previous week' : 'the 7-day average'}.`
    )
  if (adjust.length === 0) adjust.push('Nothing flagged — keep the current rhythm.')

  const trendWord = vsPrev === null ? 'flat' : vsPrev > 5 ? 'up' : vsPrev < -5 ? 'down' : 'flat'
  const trendRows = isWeekly ? report.dailyBreakdown : report.hourlyData

  return (
    <div className="space-y-4">
      {/* ── Narrative ─────────────────────────────────────────── */}
      <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
        <h2 className="text-white font-bold text-lg mb-1">
          {isWeekly ? "This Week's Story" : "Today's Story"}
        </h2>
        <p className="text-gray-500 text-xs mb-4">{report.period} · 8am–8am Lagos time</p>

        <div className="space-y-3 text-sm leading-relaxed text-gray-300">
          <p>
            {periodWord} the floor closed{' '}
            <strong className="text-white">{fmtN(report.totalRevenue)}</strong> in net revenue from{' '}
            <strong className="text-white">{report.paidOrdersCount}</strong> paid order
            {report.paidOrdersCount === 1 ? '' : 's'}
            {report.totalCovers > 0 ? (
              <>
                {' '}
                serving <strong className="text-white">{report.totalCovers}</strong> covers
              </>
            ) : null}
            , averaging <strong className="text-white">{fmtN(report.avgOrderValue)}</strong> per
            order.
            {openOrders > 0
              ? ` ${openOrders} order${openOrders === 1 ? ' is' : 's are'} still open on the floor.`
              : ' Every order was settled.'}
          </p>

          {topPayment && (
            <p>
              Most money came through <strong className="text-white">{topPayment.name}</strong> (
              {fmtN(topPayment.value)},{' '}
              {Math.round((topPayment.value / (report.totalRevenue || 1)) * 100)}% of{' '}
              {isWeekly ? 'the week' : 'the day'}).{' '}
              {topCategory ? (
                <>
                  The <strong className="text-white">{topCategory.name}</strong> category carried
                  the menu with {fmtN(topCategory.revenue)}.
                </>
              ) : null}
            </p>
          )}

          {(report.cancelledOrders > 0 || report.returnedItems > 0 || report.voids.length > 0) && (
            <p>
              The period wasn't spotless: {report.cancelledOrders} cancelled order
              {report.cancelledOrders === 1 ? '' : 's'}, {report.returnedItems} returned item
              {report.returnedItems === 1 ? '' : 's'} worth {fmtN(report.returnedValue)} and{' '}
              {report.voids.length} void{report.voids.length === 1 ? '' : 's'} recorded.
            </p>
          )}
        </div>
      </div>

      {/* ── What worked / adjust / outlook ────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-plum-900 border border-green-500/20 rounded-2xl p-5">
          <h3 className="flex items-center gap-2 text-green-400 font-semibold text-sm mb-3">
            <CheckCircle2 size={16} /> What is being done correctly
          </h3>
          <ul className="space-y-2">
            {working.map((w) => (
              <li key={w} className="text-gray-300 text-sm flex gap-2">
                <span className="text-green-400 mt-1">•</span>
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-plum-900 border border-brand-500/20 rounded-2xl p-5">
          <h3 className="flex items-center gap-2 text-brand-400 font-semibold text-sm mb-3">
            <AlertTriangle size={16} /> What could be adjusted
          </h3>
          <ul className="space-y-2">
            {adjust.map((w) => (
              <li key={w} className="text-gray-300 text-sm flex gap-2">
                <span className="text-brand-400 mt-1">•</span>
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="bg-plum-900 border border-plum-800 rounded-2xl p-5">
        <h3 className="flex items-center gap-2 text-white font-semibold text-sm mb-3">
          <Telescope size={16} className="text-blue-400" /> Outlook
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <DeltaCard
            label={isWeekly ? 'vs last week' : 'vs yesterday'}
            value={vsYesterday}
            base={yesterdayRevenue}
          />
          <DeltaCard
            label={isWeekly ? 'vs previous week' : 'vs 7-day average'}
            value={vsPrev}
            base={isWeekly ? prevTotal : weekAvg}
          />
          <div className="bg-plum-800 rounded-xl p-3">
            <p className="text-gray-400 text-xs">Debt outstanding</p>
            <p className="text-white font-bold text-lg">{fmtN(report.totalDebt)}</p>
            <p className="text-gray-500 text-[11px]">
              +{fmtN(report.totalDebtCreated)} extended in this period
            </p>
          </div>
        </div>
        <p className="text-sm text-gray-300 leading-relaxed">
          Revenue is trending <strong className="text-white">{trendWord}</strong>
          {vsPrev !== null
            ? ` (${vsPrev >= 0 ? '+' : ''}${vsPrev.toFixed(1)}% vs ${isWeekly ? 'the previous week' : 'the 7-day average'})`
            : ''}
          .{' '}
          {isWeekly ? (
            <>
              This week averaged{' '}
              <strong className="text-white">
                {fmtN(currentTotal / Math.max(1, days.slice(7).length))}
              </strong>{' '}
              a day against <strong className="text-white">{fmtN(weekAvg)}</strong> the week before.
            </>
          ) : (
            <>
              Over the last week you averaged{' '}
              <strong className="text-white">{fmtN(weekAvg)}</strong> a day; if the next days repeat
              today's pace the week lands near{' '}
              <strong className="text-white">{fmtN(weekAvg * 6 + report.totalRevenue)}</strong>.
            </>
          )}{' '}
          {lowStock > 0
            ? `${lowStock} item${lowStock === 1 ? '' : 's'} need restocking, which is the most likely risk to the next days of sales.`
            : 'Stock levels are healthy.'}{' '}
          {report.totalDebt > report.totalRevenue * 3 && report.totalDebt > 0
            ? 'Outstanding credit is now more than three times revenue for this period — worth a deliberate collection push.'
            : ''}
        </p>
      </div>

      {/* ── Payment mix pie + trend bars ──────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {paymentData.length > 0 && (
          <div className="bg-plum-900 border border-plum-800 rounded-2xl p-5">
            <h3 className="text-white font-semibold mb-3 text-sm">Where the money came from</h3>
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie
                  data={paymentData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={75}
                  innerRadius={35}
                  paddingAngle={2}
                >
                  {paymentData.map((entry, i) => (
                    <Cell key={entry.name} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: number) => [fmtN(v), 'Revenue']}
                  contentStyle={{
                    background: '#1b0f1e',
                    border: '1px solid #2a1830',
                    borderRadius: '8px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: '#9ca3af' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}

        {days.length > 0 && (
          <div className="bg-plum-900 border border-plum-800 rounded-2xl p-5">
            <h3 className="text-white font-semibold mb-3 text-sm">
              Last {days.length} business days (8am–8am)
            </h3>
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={days}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a1830" />
                <XAxis dataKey="label" tick={{ fill: '#6b7280', fontSize: 9 }} />
                <YAxis
                  tick={{ fill: '#6b7280', fontSize: 9 }}
                  tickFormatter={(v: number) => '₦' + (v / 1000).toFixed(0) + 'k'}
                />
                <Tooltip
                  formatter={(v: number) => [fmtN(v), 'Revenue']}
                  contentStyle={{
                    background: '#1b0f1e',
                    border: '1px solid #2a1830',
                    borderRadius: '8px',
                  }}
                />
                <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                  {days.map((d, i) => (
                    <Cell
                      key={d.key}
                      fill={i >= days.length - (isWeekly ? 7 : 1) ? '#f2a35e' : '#6b3a72'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* ── Detailed trend tables ─────────────────────────────── */}
      <div className="bg-plum-900 border border-plum-800 rounded-2xl p-5 overflow-x-auto">
        <h3 className="text-white font-semibold mb-3 text-sm">
          {isWeekly ? 'Daily trend' : 'Hourly trend'}
        </h3>
        {trendRows.length === 0 ? (
          <p className="text-gray-500 text-sm">No paid orders in this session yet.</p>
        ) : (
          <table className="w-full text-sm min-w-[420px]">
            <thead>
              <tr className="text-gray-500 text-xs uppercase tracking-wide">
                <th className="text-left py-2">{isWeekly ? 'Day' : 'Hour'}</th>
                <th className="text-right py-2">Orders</th>
                <th className="text-right py-2">Revenue</th>
                <th className="text-right py-2">Cumulative</th>
                <th className="text-right py-2">Share</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                let cumulative = 0
                const rowTotal = trendRows.reduce((s, h) => s + h.revenue, 0) || 1
                return trendRows.map((h) => {
                  cumulative += h.revenue
                  return (
                    <tr key={h.label} className="border-t border-plum-800">
                      <td className="py-1.5 text-gray-300">{h.label}</td>
                      <td className="py-1.5 text-right text-gray-400">{h.orders}</td>
                      <td className="py-1.5 text-right text-white">{fmtN(h.revenue)}</td>
                      <td className="py-1.5 text-right text-gray-400">{fmtN(cumulative)}</td>
                      <td className="py-1.5 text-right text-gray-500">
                        {((h.revenue / rowTotal) * 100).toFixed(0)}%
                      </td>
                    </tr>
                  )
                })
              })()}
            </tbody>
            <tfoot>
              <tr className="border-t border-plum-700 font-semibold">
                <td className="py-2 text-gray-300">Total</td>
                <td className="py-2 text-right text-gray-300">{report.paidOrdersCount}</td>
                <td className="py-2 text-right text-brand-400">{fmtN(report.totalRevenue)}</td>
                <td className="py-2" />
                <td className="py-2" />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      <div className="bg-plum-900 border border-plum-800 rounded-2xl p-5 overflow-x-auto">
        <h3 className="text-white font-semibold mb-3 text-sm">{days.length}-day trend</h3>
        <table className="w-full text-sm min-w-[420px]">
          <thead>
            <tr className="text-gray-500 text-xs uppercase tracking-wide">
              <th className="text-left py-2">Day</th>
              <th className="text-right py-2">Orders</th>
              <th className="text-right py-2">Revenue</th>
              <th className="text-right py-2">Avg order</th>
              <th className="text-right py-2">vs prev</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => {
              const prev = i > 0 ? days[i - 1].revenue : 0
              const delta = i > 0 ? pct(d.revenue, prev) : null
              const inWindow = i >= days.length - (isWeekly ? 7 : 1)
              return (
                <tr
                  key={d.key}
                  className={`border-t border-plum-800 ${inWindow ? 'bg-brand-500/5' : ''}`}
                >
                  <td className="py-1.5 text-gray-300">{d.label}</td>
                  <td className="py-1.5 text-right text-gray-400">{d.orders}</td>
                  <td className="py-1.5 text-right text-white">{fmtN(d.revenue)}</td>
                  <td className="py-1.5 text-right text-gray-400">
                    {d.orders ? fmtN(d.revenue / d.orders) : '—'}
                  </td>
                  <td className="py-1.5 text-right">
                    <DeltaInline value={delta} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function DeltaInline({ value }: { value: number | null }) {
  if (value === null) return <span className="text-gray-600">—</span>
  if (Math.abs(value) < 0.05) return <span className="text-gray-500">0%</span>
  const up = value > 0
  return (
    <span className={`inline-flex items-center gap-0.5 ${up ? 'text-green-400' : 'text-red-400'}`}>
      {up ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
      {Math.abs(value).toFixed(0)}%
    </span>
  )
}

function DeltaCard({ label, value, base }: { label: string; value: number | null; base?: number }) {
  return (
    <div className="bg-plum-800 rounded-xl p-3">
      <p className="text-gray-400 text-xs">{label}</p>
      <div className="flex items-center gap-1">
        {value === null ? (
          <Minus size={16} className="text-gray-500" />
        ) : value >= 0 ? (
          <ArrowUpRight size={16} className="text-green-400" />
        ) : (
          <ArrowDownRight size={16} className="text-red-400" />
        )}
        <p
          className={`font-bold text-lg ${value === null ? 'text-gray-500' : value >= 0 ? 'text-green-400' : 'text-red-400'}`}
        >
          {value === null ? 'no data' : `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`}
        </p>
      </div>
      {base !== undefined ? <p className="text-gray-500 text-[11px]">{fmtN(base)}</p> : null}
    </div>
  )
}
