import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { businessDayKey, businessDayLabel, businessDayStart, DAY_MS } from '../../lib/wat'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import {
  ArrowLeft,
  TrendingUp,
  Users,
  ShoppingBag,
  Clock,
  Zap,
  AlertTriangle,
  CreditCard,
  RefreshCw,
  Loader2,
  Star,
  MapPin,
} from 'lucide-react'
import { HelpTooltip } from '../../components/HelpTooltip'

const AMBER = '#f59e0b',
  GREEN = '#10b981',
  RED = '#ef4444',
  BLUE = '#3b82f6',
  PURPLE = '#8b5cf6'
const PIE_COLORS = [AMBER, GREEN, BLUE, PURPLE, RED, '#ec4899', '#14b8a6']
const RANGES = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
]

interface ChartPoint {
  label?: string
  day?: string
  revenue: number
  orders: number
}
interface HeatmapRow {
  day: string
  [hour: number]: number
}
interface ItemStat {
  name: string
  category: string
  qty: number
  revenue: number
}
interface CatStat {
  name: string
  value: number
}
interface StaffStat {
  name: string
  orders: number
  revenue: number
}
interface ZoneStat {
  name: string
  value: number
}
interface KPIs {
  totalRevenue: number
  totalOrders: number
  avgOrder: number
  cancelRate: number | string
  debtExposure: number
  repeatRate: number | string
}
interface AnalyticsData {
  kpis: KPIs
  heatmap: HeatmapRow[]
  hours: number[]
  hourlyChart: ChartPoint[]
  bestSellers: ItemStat[]
  categorySplit: CatStat[]
  paymentBreakdown: CatStat[]
  staffPerf: StaffStat[]
  revenueByZone: ZoneStat[]
  revenueTrend: ChartPoint[]
}

function getRangeDates(range: string, custom: { from: string; to: string }) {
  // 8am–8am WAT business days, computed with the fixed UTC+1 offset so the
  // window is identical on every device timezone.
  const s = businessDayStart(0)
  const pad = (d: Date) => d.toISOString()
  if (range === 'today') {
    return { from: pad(s), to: pad(new Date(s.getTime() + DAY_MS)) }
  }
  // Ranges include today's session, matching the Reports page.
  if (range === 'week') {
    return {
      from: pad(new Date(s.getTime() - 6 * DAY_MS)),
      to: pad(new Date(s.getTime() + DAY_MS)),
    }
  }
  if (range === 'month') {
    const monthKey = businessDayKey(s).slice(0, 7)
    return {
      from: new Date(`${monthKey}-01T08:00:00+01:00`).toISOString(),
      to: pad(new Date(s.getTime() + DAY_MS)),
    }
  }
  if (range === 'custom' && custom.from && custom.to) {
    return {
      from: new Date(custom.from + 'T08:00:00+01:00').toISOString(),
      to: new Date(new Date(custom.to + 'T08:00:00+01:00').getTime() + DAY_MS).toISOString(),
    }
  }
  return { from: null, to: null }
}

type ColorKey = 'amber' | 'green' | 'red' | 'blue' | 'purple'
function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  color = 'amber',
}: {
  icon: React.ElementType
  label: string
  value: string | number
  sub?: string
  color?: ColorKey
}) {
  const colors: Record<ColorKey, string> = {
    amber: 'text-brand-400 bg-brand-500/10 border-brand-500/20',
    green: 'text-green-400 bg-green-500/10 border-green-500/20',
    red: 'text-red-400 bg-red-500/10 border-red-500/20',
    blue: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
    purple: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
  }
  const iconColors: Record<ColorKey, string> = {
    amber: 'text-brand-400',
    green: 'text-green-400',
    red: 'text-red-400',
    blue: 'text-blue-400',
    purple: 'text-purple-400',
  }
  return (
    <div className={`rounded-2xl border p-5 ${colors[color]}`}>
      <div className="flex items-center gap-3 mb-3">
        <Icon size={18} className={iconColors[color]} />
        <span className="text-gray-400 text-xs uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-white text-2xl font-bold">{value}</p>
      {sub && <p className="text-gray-500 text-xs mt-1">{sub}</p>}
    </div>
  )
}

const ANALYTICS_HELP_TIPS = [
  {
    id: 'ana-kpis',
    title: 'KPI Summary',
    description:
      'Six performance metrics for the selected period: total revenue, total orders, average order value, cancel rate, repeat customer rate, and debt exposure (outstanding credit balances). Use the date range selector to compare periods.',
  },
  {
    id: 'ana-hourly',
    title: 'Hourly Heatmap',
    description:
      'A 7-day × 24-hour grid showing revenue concentration by time of day. Darker cells = higher revenue. Use this to identify your true peak hours for staffing decisions.',
  },
  {
    id: 'ana-bestsellers',
    title: 'Top Selling Items',
    description:
      'Your highest-revenue menu items for the period — item name, units sold, and total revenue. Use this to ensure top sellers are always in stock and to inform menu decisions.',
  },
  {
    id: 'ana-waitrons',
    title: 'Waitron Performance',
    description:
      'Revenue, order count, and average order value per waitron for the period. Useful for identifying your strongest performers and any outliers that may need attention.',
  },
  {
    id: 'ana-daterange',
    title: 'Date Range',
    description:
      'Select any date range to filter all analytics to that period. Shorter ranges give more granular insight; longer ranges show trends. The default is the last 30 days.',
  },
]

export default function Analytics() {
  const navigate = useNavigate()
  const [range, setRange] = useState('week')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<AnalyticsData | null>(null)
  const fmt = (n: number) => '₦' + (n || 0).toLocaleString()

  const processData = useCallback(
    (
      orders: Record<string, unknown>[],
      items: Record<string, unknown>[],
      _staff: unknown[],
      debtors: { status?: string; current_balance?: number }[],
      _tables: unknown[]
    ) => {
      const paid = orders.filter((o) => o.status === 'paid')
      const cancelled = orders.filter((o) => o.status === 'void')
      // Net collected per order: billable items only (accepted returns and
      // cancelled items excluded), same formula as the weekly report.
      const netOf = (o: Record<string, unknown>) =>
        (
          (o.order_items as
            | { total_price?: number; return_accepted?: boolean; status?: string }[]
            | undefined) || []
        )
          .filter((i) => !i.return_accepted && (i.status || '').toLowerCase() !== 'cancelled')
          .reduce((s, i) => s + (i.total_price || 0), 0)
      const paidAt = (o: Record<string, unknown>) => new Date(o.closed_at as string)
      const totalOrders = paid.length
      const totalRevenue = paid.reduce((s, o) => s + netOf(o), 0)
      const avgOrder = totalOrders ? Math.round(totalRevenue / totalOrders) : 0
      const cancelRate = orders.length ? ((cancelled.length / orders.length) * 100).toFixed(1) : 0
      const debtExposure = (debtors || [])
        .filter((d) => d.status !== 'paid')
        .reduce((s, d) => s + (d.current_balance || 0), 0)

      const phoneMap: Record<string, number> = {}
      paid.forEach((o) => {
        if (o.customer_phone)
          phoneMap[o.customer_phone as string] = (phoneMap[o.customer_phone as string] || 0) + 1
      })
      const repeatCustomers = Object.values(phoneMap).filter((v) => v > 1).length
      const totalWithPhone = Object.keys(phoneMap).length
      const repeatRate = totalWithPhone ? ((repeatCustomers / totalWithPhone) * 100).toFixed(1) : 0

      const hourMapRaw: Record<string, number> = {}
      paid.forEach((o) => {
        const d = paidAt(o)
        const day = d.toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short' })
        const hour = parseInt(
          d.toLocaleTimeString('en-NG', {
            timeZone: 'Africa/Lagos',
            hour: 'numeric',
            hour12: false,
          })
        )
        hourMapRaw[`${day}-${hour}`] = (hourMapRaw[`${day}-${hour}`] || 0) + 1
      })
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      const hours = Array.from({ length: 18 }, (_, i) => i + 6)
      const heatmap: HeatmapRow[] = days.map((day) => {
        const row: HeatmapRow = { day }
        hours.forEach((h) => {
          row[h] = hourMapRaw[`${day}-${h}`] || 0
        })
        return row
      })

      const hourlyMap: Record<number, { hour: number; orders: number; revenue: number }> = {}
      paid.forEach((o) => {
        const h = parseInt(
          paidAt(o).toLocaleTimeString('en-NG', {
            timeZone: 'Africa/Lagos',
            hour: 'numeric',
            hour12: false,
          })
        )
        if (!hourlyMap[h]) hourlyMap[h] = { hour: h, orders: 0, revenue: 0 }
        hourlyMap[h].orders++
        hourlyMap[h].revenue += netOf(o)
      })
      const hourlyChart = Array.from({ length: 18 }, (_, i) => {
        const h = i + 6
        const label = h === 12 ? '12pm' : h > 12 ? `${h - 12}pm` : `${h}am`
        return { label, orders: hourlyMap[h]?.orders || 0, revenue: hourlyMap[h]?.revenue || 0 }
      })

      const itemMap: Record<string, ItemStat> = {}
      ;(
        items as {
          quantity?: number
          unit_price?: number
          menu_items?: { name?: string; menu_categories?: { name?: string } | null } | null
        }[]
      ).forEach((i) => {
        const row = i as { total_price?: number; return_accepted?: boolean; status?: string }
        if (row.return_accepted || (row.status || '').toLowerCase() === 'cancelled') return
        const name = i.menu_items?.name || 'Unknown',
          cat = i.menu_items?.menu_categories?.name || 'Other'
        if (!itemMap[name]) itemMap[name] = { name, category: cat, qty: 0, revenue: 0 }
        itemMap[name].qty += i.quantity || 0
        itemMap[name].revenue += row.total_price || (i.unit_price || 0) * (i.quantity || 0)
      })

      const catMap: Record<string, number> = {}
      ;(
        items as {
          unit_price?: number
          quantity?: number
          menu_items?: { menu_categories?: { name?: string } | null } | null
        }[]
      ).forEach((i) => {
        const row = i as { total_price?: number; return_accepted?: boolean; status?: string }
        if (row.return_accepted || (row.status || '').toLowerCase() === 'cancelled') return
        const cat = i.menu_items?.menu_categories?.name || 'Other'
        catMap[cat] =
          (catMap[cat] || 0) + (row.total_price || (i.unit_price || 0) * (i.quantity || 0))
      })

      const payMap: Record<string, number> = { cash: 0, card: 0, transfer: 0, credit: 0 }
      paid.forEach((o) => {
        const m = o.payment_method as string
        if (payMap[m] !== undefined) payMap[m] += netOf(o)
      })

      const staffMap: Record<string, StaffStat> = {}
      paid.forEach((o) => {
        const prof = o.profiles as { full_name?: string } | null
        const name = prof?.full_name || 'Unknown'
        if (!staffMap[name]) staffMap[name] = { name, orders: 0, revenue: 0 }
        staffMap[name].orders++
        staffMap[name].revenue += netOf(o)
      })

      const zoneMap: Record<string, number> = {}
      paid.forEach((o) => {
        const tbl = o.tables as { table_categories?: { name?: string } | null } | null
        const zone = tbl?.table_categories?.name || 'Unknown'
        zoneMap[zone] = (zoneMap[zone] || 0) + netOf(o)
      })

      // Key by business date (not a formatted label) so the trend is always
      // chronological and a day across a month boundary can't collide.
      const dayMap: Record<string, ChartPoint> = {}
      paid.forEach((o) => {
        const key = businessDayKey(paidAt(o))
        if (!dayMap[key]) {
          dayMap[key] = {
            day: businessDayLabel(key, { month: 'short', day: 'numeric' }),
            revenue: 0,
            orders: 0,
          }
        }
        dayMap[key].revenue += netOf(o)
        dayMap[key].orders++
      })

      setData({
        kpis: { totalRevenue, totalOrders, avgOrder, cancelRate, debtExposure, repeatRate },
        heatmap,
        hours,
        hourlyChart,
        bestSellers: Object.values(itemMap)
          .sort((a, b) => b.revenue - a.revenue)
          .slice(0, 10),
        categorySplit: Object.entries(catMap)
          .map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value),
        paymentBreakdown: [
          { name: 'Cash', value: payMap.cash },
          { name: 'POS/Card', value: payMap.card },
          { name: 'Transfer', value: payMap.transfer },
          { name: 'Credit', value: payMap.credit },
        ].filter((p) => p.value > 0),
        staffPerf: Object.values(staffMap)
          .sort((a, b) => b.revenue - a.revenue)
          .slice(0, 8),
        revenueByZone: Object.entries(zoneMap)
          .map(([name, value]) => ({ name, value }))
          .sort((a, b) => b.value - a.value),
        // Sorted by business date; show the whole selected range, not a slice
        revenueTrend: Object.keys(dayMap)
          .sort()
          .map((k) => dayMap[k]),
      })
    },
    []
  )

  const fetchData = useCallback(async () => {
    setLoading(true)
    const { from, to } = getRangeDates(range, custom)
    if (!from) {
      setLoading(false)
      return
    }
    const ordersSelect =
      'id, status, total_amount, payment_method, created_at, closed_at, order_type, customer_phone, table_id, staff_id, profiles(full_name), tables(name, table_categories(name)), order_items(total_price, return_accepted, status, quantity, unit_price, menu_items(name, menu_categories(name)))'
    // Paged: PostgREST caps one response at 1000 rows and a month easily
    // exceeds that, which silently under-reported monthly revenue.
    const fetchPaged = async <T,>(
      build: (
        fromIndex: number,
        toIndex: number
      ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
    ): Promise<T[]> => {
      const PAGE = 1000
      const rows: T[] = []
      for (let i = 0; ; i += PAGE) {
        const { data, error } = await build(i, i + PAGE - 1)
        if (error) {
          console.error('analytics page failed:', error.message)
          break
        }
        rows.push(...(data || []))
        if (!data || data.length < PAGE) break
      }
      return rows
    }
    // Paid sales are attributed by settlement time (closed_at), everything
    // else by when it was placed. Same rule as the Reports page.
    const [placedOrders, settledOrders] = await Promise.all([
      fetchPaged<Record<string, unknown>>((f, t) =>
        supabase
          .from('orders')
          .select(ordersSelect)
          .gte('created_at', from)
          .lte('created_at', to)
          .order('id', { ascending: true })
          .range(f, t)
      ),
      fetchPaged<Record<string, unknown>>((f, t) =>
        supabase
          .from('orders')
          .select(ordersSelect)
          .eq('status', 'paid')
          .gte('closed_at', from)
          .lt('closed_at', to)
          .order('id', { ascending: true })
          .range(f, t)
      ),
    ])
    const orders = [...placedOrders.filter((o) => o.status !== 'paid'), ...settledOrders]
    // Items come embedded in each order, so no giant `in(...)` URL
    const items = orders.flatMap(
      (o) =>
        (o.order_items as Record<string, unknown>[] | undefined)?.map((i) => ({
          ...i,
          order_id: o.id,
        })) || []
    )
    const { data: staff } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('is_active', true)
    const debtors = await fetchPaged<{ current_balance: number; status?: string }>((f, t) =>
      supabase
        .from('debtors')
        .select('current_balance, status')
        .eq('is_active', true)
        .order('id')
        .range(f, t)
    )
    const { data: tables } = await supabase
      .from('tables')
      .select('id, category_id, table_categories(name)')
    processData(orders, items, staff || [], debtors, tables || [])
    setLoading(false)
  }, [range, custom, processData])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const heatColor = (val: number, max: number) => {
    if (!val) return 'bg-plum-800'
    const i = val / max
    if (i < 0.25) return 'bg-brand-900/40'
    if (i < 0.5) return 'bg-brand-700/60'
    if (i < 0.75) return 'bg-brand-500/80'
    return 'bg-brand-400'
  }

  return (
    <div className="min-h-full bg-plum-950 text-white">
      <div className="bg-plum-900 border-b border-plum-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-white">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-white font-bold text-lg">Analytics</h1>
            <p className="text-gray-500 text-xs">Business intelligence</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <HelpTooltip storageKey="analytics" tips={ANALYTICS_HELP_TIPS} />
          <button onClick={fetchData} className="text-gray-400 hover:text-white">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      <div className="px-6 py-4 flex items-center gap-2 flex-wrap">
        {RANGES.map((r) => (
          <button
            key={r.id}
            onClick={() => setRange(r.id)}
            className={`px-4 py-1.5 rounded-xl text-sm font-medium transition-colors ${range === r.id ? 'bg-brand-500 text-black' : 'bg-plum-800 text-gray-400 hover:text-white'}`}
          >
            {r.label}
          </button>
        ))}
        {range === 'custom' && (
          <div className="flex items-center gap-2 ml-2">
            <input
              type="date"
              value={custom.from}
              onChange={(e) => setCustom((p) => ({ ...p, from: e.target.value }))}
              className="bg-plum-800 border border-plum-700 text-white text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-brand-500"
            />
            <span className="text-gray-500 text-xs">to</span>
            <input
              type="date"
              value={custom.to}
              onChange={(e) => setCustom((p) => ({ ...p, to: e.target.value }))}
              className="bg-plum-800 border border-plum-700 text-white text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-brand-500"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 size={32} className="animate-spin text-brand-500" />
        </div>
      ) : !data ? (
        <div className="flex items-center justify-center h-64 text-gray-500">
          No data for selected range
        </div>
      ) : (
        <div className="px-6 pb-12 space-y-8">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <StatCard
              icon={TrendingUp}
              label="Revenue"
              value={fmt(data.kpis.totalRevenue)}
              color="amber"
            />
            <StatCard
              icon={ShoppingBag}
              label="Orders"
              value={data.kpis.totalOrders}
              color="green"
            />
            <StatCard
              icon={CreditCard}
              label="Avg Order"
              value={fmt(data.kpis.avgOrder)}
              color="blue"
            />
            <StatCard
              icon={AlertTriangle}
              label="Cancel Rate"
              value={`${data.kpis.cancelRate}%`}
              color="red"
              sub="of all orders"
            />
            <StatCard
              icon={Users}
              label="Repeat Customers"
              value={`${data.kpis.repeatRate}%`}
              color="purple"
              sub="identified customers"
            />
            <StatCard
              icon={Zap}
              label="Debt Exposure"
              value={fmt(data.kpis.debtExposure)}
              color="red"
              sub="outstanding credit"
            />
          </div>

          {data.revenueTrend.length > 0 && (
            <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
              <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
                <TrendingUp size={16} className="text-brand-400" /> Revenue Trend
              </h2>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={data.revenueTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="day" tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <YAxis
                    tick={{ fill: '#6b7280', fontSize: 11 }}
                    tickFormatter={(v: number) => '₦' + (v / 1000).toFixed(0) + 'k'}
                  />
                  <Tooltip
                    formatter={(v: number) => ['₦' + v.toLocaleString(), 'Revenue']}
                    contentStyle={{
                      background: '#111827',
                      border: '1px solid #374151',
                      borderRadius: 8,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    stroke={AMBER}
                    strokeWidth={2}
                    dot={{ fill: AMBER, r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {data.hourlyChart && (
            <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
              <h2 className="text-white font-semibold mb-1 flex items-center gap-2">
                <Zap size={16} className="text-brand-400" /> Busiest Hours
              </h2>
              <p className="text-gray-500 text-xs mb-4">Orders and revenue by hour of day</p>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={data.hourlyChart}
                  margin={{ top: 0, right: 0, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="label" tick={{ fill: '#6b7280', fontSize: 10 }} interval={1} />
                  <YAxis yAxisId="left" tick={{ fill: '#6b7280', fontSize: 10 }} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fill: '#6b7280', fontSize: 10 }}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111827',
                      border: '1px solid #374151',
                      borderRadius: 8,
                    }}
                    labelStyle={{ color: '#f9fafb', fontSize: 12 }}
                    formatter={(value: number, name: string) => [
                      name === 'revenue' ? `₦${value.toLocaleString()}` : value,
                      name === 'revenue' ? 'Revenue' : 'Orders',
                    ]}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="orders"
                    fill="#f59e0b"
                    radius={[3, 3, 0, 0]}
                    name="orders"
                  />
                  <Bar
                    yAxisId="right"
                    dataKey="revenue"
                    fill="#10b981"
                    radius={[3, 3, 0, 0]}
                    name="revenue"
                    opacity={0.7}
                  />
                </BarChart>
              </ResponsiveContainer>
              <div className="flex items-center gap-4 mt-3 text-xs text-gray-500">
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded bg-brand-500 inline-block" /> Orders
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-3 rounded bg-green-500 inline-block" /> Revenue
                </span>
              </div>
            </div>
          )}

          <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
            <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
              <Clock size={16} className="text-brand-400" /> Peak Hours Heatmap
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-gray-500 text-left pr-3 pb-2 w-10">Day</th>
                    {data.hours.map((h) => (
                      <th key={h} className="text-gray-500 pb-2 text-center px-0.5 min-w-[28px]">
                        {h === 12 ? '12p' : h > 12 ? `${h - 12}p` : `${h}a`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.heatmap.map((row) => {
                    const max = Math.max(...data.hours.map((h) => row[h] || 0), 1)
                    return (
                      <tr key={row.day}>
                        <td className="text-gray-400 pr-3 py-1 font-medium">{row.day}</td>
                        {data.hours.map((h) => (
                          <td key={h} className="py-1 px-0.5">
                            <div
                              title={`${row[h] || 0} orders`}
                              className={`h-6 w-full rounded ${heatColor(row[h] || 0, max)}`}
                            />
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <div className="flex items-center gap-2 mt-3 text-xs text-gray-500">
                <span>Low</span>
                {[
                  'bg-plum-800',
                  'bg-brand-900/40',
                  'bg-brand-700/60',
                  'bg-brand-500/80',
                  'bg-brand-400',
                ].map((c) => (
                  <div key={c} className={`w-4 h-3 rounded ${c}`} />
                ))}
                <span>High</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
              <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
                <Star size={16} className="text-brand-400" /> Best Sellers
              </h2>
              {data.bestSellers.length === 0 ? (
                <p className="text-gray-500 text-sm">No data</p>
              ) : (
                <div className="space-y-3">
                  {data.bestSellers.slice(0, 8).map((item, i) => (
                    <div key={item.name + item.revenue} className="flex items-center gap-3">
                      <span className="text-gray-600 text-xs w-4">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between mb-1">
                          <span className="text-white text-xs truncate">{item.name}</span>
                          <span className="text-brand-400 text-xs ml-2 flex-shrink-0">
                            {fmt(item.revenue)}
                          </span>
                        </div>
                        <div className="h-1.5 bg-plum-800 rounded-full">
                          <div
                            className="h-1.5 bg-brand-500 rounded-full"
                            style={{
                              width: `${(item.revenue / data.bestSellers[0].revenue) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                      <span className="text-gray-500 text-xs w-10 text-right">{item.qty}x</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
              <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
                <ShoppingBag size={16} className="text-brand-400" /> Sales by Category
              </h2>
              {data.categorySplit.length === 0 ? (
                <p className="text-gray-500 text-sm">No data</p>
              ) : (
                <div className="flex items-center gap-4">
                  <ResponsiveContainer width="50%" height={180}>
                    <PieChart>
                      <Pie
                        data={data.categorySplit}
                        dataKey="value"
                        cx="50%"
                        cy="50%"
                        outerRadius={70}
                        strokeWidth={0}
                      >
                        {data.categorySplit.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v: number) => fmt(v)}
                        contentStyle={{
                          background: '#111827',
                          border: '1px solid #374151',
                          borderRadius: 8,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex-1 space-y-2">
                    {data.categorySplit.map((cat, i) => (
                      <div key={cat.name + cat.value} className="flex items-center gap-2">
                        <div
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                        />
                        <span className="text-gray-300 text-xs flex-1 truncate">{cat.name}</span>
                        <span className="text-white text-xs font-medium">{fmt(cat.value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
              <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
                <MapPin size={16} className="text-brand-400" /> Revenue by Zone
              </h2>
              {data.revenueByZone.length === 0 ? (
                <p className="text-gray-500 text-sm">No data</p>
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.revenueByZone} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fill: '#6b7280', fontSize: 10 }}
                      tickFormatter={(v: number) => '₦' + (v / 1000).toFixed(0) + 'k'}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={{ fill: '#9ca3af', fontSize: 11 }}
                      width={80}
                    />
                    <Tooltip
                      formatter={(v: number) => fmt(v)}
                      contentStyle={{
                        background: '#111827',
                        border: '1px solid #374151',
                        borderRadius: 8,
                      }}
                    />
                    <Bar dataKey="value" fill={AMBER} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
              <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
                <CreditCard size={16} className="text-brand-400" /> Payment Methods
              </h2>
              {data.paymentBreakdown.length === 0 ? (
                <p className="text-gray-500 text-sm">No data</p>
              ) : (
                <div className="flex items-center gap-4">
                  <ResponsiveContainer width="50%" height={180}>
                    <PieChart>
                      <Pie
                        data={data.paymentBreakdown}
                        dataKey="value"
                        cx="50%"
                        cy="50%"
                        outerRadius={70}
                        strokeWidth={0}
                      >
                        {data.paymentBreakdown.map((_, i) => (
                          <Cell key={i} fill={[GREEN, BLUE, PURPLE, RED][i % 4]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v: number) => fmt(v)}
                        contentStyle={{
                          background: '#111827',
                          border: '1px solid #374151',
                          borderRadius: 8,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex-1 space-y-3">
                    {data.paymentBreakdown.map((p, i) => {
                      const total = data.paymentBreakdown.reduce((s, x) => s + x.value, 0)
                      const pct = total ? ((p.value / total) * 100).toFixed(1) : 0
                      return (
                        <div key={p.name + p.value}>
                          <div className="flex justify-between mb-1">
                            <span className="text-gray-300 text-xs">{p.name}</span>
                            <span className="text-white text-xs font-medium">{pct}%</span>
                          </div>
                          <div className="h-1.5 bg-plum-800 rounded-full">
                            <div
                              className="h-1.5 rounded-full"
                              style={{
                                width: `${pct}%`,
                                background: [GREEN, BLUE, PURPLE, RED][i % 4],
                              }}
                            />
                          </div>
                          <p className="text-gray-500 text-xs mt-0.5">{fmt(p.value)}</p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="bg-plum-900 border border-plum-800 rounded-2xl p-6">
            <h2 className="text-white font-semibold mb-4 flex items-center gap-2">
              <Users size={16} className="text-brand-400" /> Staff Performance
            </h2>
            {data.staffPerf.length === 0 ? (
              <p className="text-gray-500 text-sm">
                No staff data available. This updates once orders are linked to staff accounts.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-plum-800">
                      <th className="text-left text-gray-500 text-xs uppercase tracking-wide pb-3">
                        Staff
                      </th>
                      <th className="text-right text-gray-500 text-xs uppercase tracking-wide pb-3">
                        Orders
                      </th>
                      <th className="text-right text-gray-500 text-xs uppercase tracking-wide pb-3">
                        Revenue
                      </th>
                      <th className="text-right text-gray-500 text-xs uppercase tracking-wide pb-3">
                        Avg/Order
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.staffPerf.map((s, i) => (
                      <tr key={s.name + i} className="border-b border-plum-800/50">
                        <td className="py-3 flex items-center gap-2">
                          <span>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '  '}</span>
                          <span className="text-white">{s.name}</span>
                        </td>
                        <td className="py-3 text-right text-gray-300">{s.orders}</td>
                        <td className="py-3 text-right text-brand-400 font-medium">
                          {fmt(s.revenue)}
                        </td>
                        <td className="py-3 text-right text-gray-400">
                          {s.orders ? fmt(Math.round(s.revenue / s.orders)) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
