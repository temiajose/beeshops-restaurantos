import { useAuth } from '../../context/AuthContext'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/fetchAll'
import { HelpTooltip } from '../../components/HelpTooltip'
import { RefreshCw } from 'lucide-react'
import { useVisibilityInterval } from '../../hooks/useVisibilityInterval'

import StatCards from './exec/StatCards'
import RevenueChart from './exec/RevenueChart'
import QuickActions from './exec/QuickActions'
import RecentOrders from './exec/RecentOrders'
import OwnerToolbar from './exec/OwnerToolbar'

import type { Stats, TrendDay } from './exec/types'

function getGreeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'
}

// Nigeria is UTC+1 all year (no DST). Shifting by a fixed offset makes the
// 8am–8am WAT business day exact on any device timezone.
const WAT_OFFSET_MS = 60 * 60 * 1000

/** Start of the business day (8am WAT) `daysAgo` days back. */
function businessDayStart(daysAgo = 0, from = new Date()): Date {
  const wat = new Date(from.getTime() + WAT_OFFSET_MS)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  wat.setUTCHours(8, 0, 0, 0)
  wat.setUTCDate(wat.getUTCDate() - daysAgo)
  return new Date(wat.getTime() - WAT_OFFSET_MS)
}

/** Business-day key (YYYY-MM-DD) for a timestamp, using the 8am WAT boundary. */
function businessDayKey(iso: string): string {
  const wat = new Date(new Date(iso).getTime() + WAT_OFFSET_MS)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  return wat.toISOString().slice(0, 10)
}

function businessDayLabel(key: string): string {
  return new Date(`${key}T12:00:00+01:00`).toLocaleDateString('en-NG', {
    timeZone: 'Africa/Lagos',
    weekday: 'short',
    day: 'numeric',
  })
}

// Accounting session: 08:00 WAT previous day → 08:00 WAT current day
function getSessionWindow() {
  const sessionStart = businessDayStart()
  const sessionEnd = new Date(sessionStart.getTime() + 24 * 60 * 60 * 1000)
  return { sessionStart, sessionEnd, sessionStartIso: sessionStart.toISOString() }
}

const HELP_TIPS = [
  {
    id: 'exec-kpis',
    title: 'Live KPI Cards',
    description:
      "Six real-time metrics: today's revenue, open orders, occupied tables, occupied rooms, staff on duty, and low stock count. All cards refresh every 30 seconds and instantly on any database change. Staff on duty is deduplicated — one person always counts as one even if clocked in multiple times.",
  },
  {
    id: 'exec-bank',
    title: 'Bank Transfer Details',
    description:
      'Set the venue bank name, account number, and account name. These details appear on the POS payment screen whenever a customer selects Bank Transfer — your waitron can show it to the customer for instant transfer.',
  },
  {
    id: 'exec-lowstock',
    title: 'Low Stock Alert',
    description:
      'A red button appears when any inventory item is at or below its minimum threshold. Tap it to jump to Inventory in Back Office to restock. The count updates in real time.',
  },
  {
    id: 'exec-recentorders',
    title: 'Recent Open Orders',
    description:
      'Only orders that are still open right now — table name, assigned waitron, time and amount. An order leaves this list as soon as it is paid or cancelled.',
  },
  {
    id: 'exec-quickactions',
    title: 'Quick Actions',
    description:
      'Shortcut tiles to Accounting, Reports, Back Office, Management, Rooms, and Analytics. Use these instead of navigating through the sidebar.',
  },
  {
    id: 'exec-peak',
    title: 'Peak Hour',
    description:
      'Shows the hour of the day that generated the most revenue over the last 7 days. Use this to plan staffing — ensure your best waitrons are on during peak.',
  },
]

export default function Executive() {
  const { profile } = useAuth()
  const navigate = useNavigate()

  const [stats, setStats] = useState<Stats>({
    revenue: 0,
    openOrders: 0,
    occupiedTables: 0,
    totalTables: 0,
    occupiedRooms: 0,
    totalRooms: 0,
    staffOnDuty: 0,
    lowStock: 0,
  })
  const [recentOrders, setRecentOrders] = useState<Record<string, unknown>[]>([])
  const [trendData, setTrendData] = useState<TrendDay[]>([])
  const [loading, setLoading] = useState(true)

  const statsRefreshTimer = useRef<number | null>(null)
  const statsRefreshInFlight = useRef(false)
  const lastStatsFetchAt = useRef(0)

  const isVisible = () => document.visibilityState === 'visible'

  const fetchStats = useCallback(async () => {
    void supabase.rpc('free_orphaned_tables')
    const { sessionStart, sessionEnd } = getSessionWindow()
    const [
      openOrderRows,
      tablesRes,
      roomsRes,
      shiftsRes,
      stockRes,
      recentRes,
      revenueRows,
      trendRows,
    ] = await Promise.all([
      fetchAllRows(
        (f, t) => supabase.from('orders').select('id').eq('status', 'open').order('id').range(f, t),
        'open orders'
      ),
      supabase.from('tables').select('status'),
      supabase.from('rooms').select('status'),
      supabase.from('attendance').select('staff_id').or('clock_out.is.null'),
      supabase.from('inventory').select('id, current_stock, minimum_stock').eq('is_active', true),
      // Only orders that are still open right now
      supabase
        .from('orders')
        .select(
          'id, total_amount, status, order_type, created_at, tables(name), profiles(full_name)'
        )
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(10),
      fetchAllRows(
        (f, t) =>
          supabase
            .from('orders')
            .select(
              'total_amount, order_items(total_price, return_requested, return_accepted, status)'
            )
            .eq('status', 'paid')
            .gte('closed_at', sessionStart.toISOString())
            .lt('closed_at', sessionEnd.toISOString())
            .order('id')
            .range(f, t),
        'session revenue'
      ),
      // Seven 8am–8am WAT business days, today included
      fetchAllRows(
        (f, t) =>
          supabase
            .from('orders')
            .select(
              'closed_at, total_amount, order_items(total_price, status, return_requested, return_accepted)'
            )
            .eq('status', 'paid')
            .gte('closed_at', businessDayStart(6).toISOString())
            .order('closed_at', { ascending: true })
            .order('id')
            .range(f, t),
        '7-day trend'
      ),
    ])
    setStats({
      revenue: revenueRows.reduce((s: number, o: any) => {
        const net = (o.order_items || [])
          .filter((i: any) => !i.return_accepted && (i.status || '').toLowerCase() !== 'cancelled')
          .reduce((ss: number, i: any) => ss + (i.total_price || 0), 0)
        return s + net
      }, 0),
      openOrders: openOrderRows.length,
      occupiedTables: tablesRes.data?.filter((t) => t.status === 'occupied').length || 0,
      totalTables: tablesRes.data?.length || 0,
      occupiedRooms: roomsRes.data?.filter((r) => r.status === 'occupied').length || 0,
      totalRooms: roomsRes.data?.length || 0,
      staffOnDuty: new Set((shiftsRes.data || []).map((r: { staff_id: string }) => r.staff_id))
        .size,
      lowStock: stockRes.data?.filter((i) => i.current_stock <= i.minimum_stock).length || 0,
    })
    setRecentOrders((recentRes.data || []) as Record<string, unknown>[])
    const dayMap: Record<string, TrendDay> = {}
    // Pre-fill all seven business days so quiet days still show as zero points
    for (let i = 6; i >= 0; i--) {
      const key = businessDayKey(businessDayStart(i).toISOString())
      dayMap[key] = { day: businessDayLabel(key), revenue: 0, orders: 0 }
    }
    trendRows.forEach((o) => {
      const key = businessDayKey(o.closed_at)
      if (!dayMap[key]) return
      const net = (o.order_items || [])
        .filter((i: any) => !i.return_accepted && (i.status || '').toLowerCase() !== 'cancelled')
        .reduce((s: number, i: any) => s + (i.total_price || 0), 0)
      dayMap[key].revenue += net
      dayMap[key].orders++
    })
    setTrendData(Object.values(dayMap))
    setLoading(false)
  }, [])

  const scheduleFetchStats = useCallback(
    (maxFrequencyMs = 5000) => {
      if (!isVisible()) return
      if (statsRefreshTimer.current) return
      const now = Date.now()
      const earliest = lastStatsFetchAt.current + maxFrequencyMs
      const delay = Math.max(0, earliest - now)
      statsRefreshTimer.current = window.setTimeout(async () => {
        statsRefreshTimer.current = null
        if (!isVisible()) return
        if (statsRefreshInFlight.current) return
        statsRefreshInFlight.current = true
        try {
          await fetchStats()
          lastStatsFetchAt.current = Date.now()
        } finally {
          statsRefreshInFlight.current = false
        }
      }, delay)
    },
    [fetchStats]
  )

  useEffect(() => {
    scheduleFetchStats(0)
    const ch = supabase
      .channel('executive-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () =>
        scheduleFetchStats(8000)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tables' }, () =>
        scheduleFetchStats(8000)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, () =>
        scheduleFetchStats(8000)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, () =>
        scheduleFetchStats(8000)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_stays' }, () =>
        scheduleFetchStats(8000)
      )
      .subscribe()
    return () => {
      if (statsRefreshTimer.current) window.clearTimeout(statsRefreshTimer.current)
      supabase.removeChannel(ch)
    }
  }, [scheduleFetchStats])

  useVisibilityInterval(() => scheduleFetchStats(15000), 60_000, [scheduleFetchStats])

  const peakHour = (() => {
    const hourMap: Record<number, number> = {}
    recentOrders.forEach((o) => {
      const h = new Date(o.created_at as string).getHours()
      hourMap[h] = (hourMap[h] || 0) + 1
    })
    const peak = Object.entries(hourMap).sort((a, b) => Number(b[1]) - Number(a[1]))[0]
    if (!peak) return null
    const h = parseInt(peak[0])
    return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
  })()

  return (
    <div className="min-h-full bg-plum-950">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-plum-950/95 backdrop-blur border-b border-plum-800 px-4 md:px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-white font-bold text-sm md:text-base">Executive Dashboard</h1>
          <p className="text-gray-400 text-xs">
            Good {getGreeting()}, {profile?.full_name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <HelpTooltip storageKey="executive" tips={HELP_TIPS} />
          <button onClick={fetchStats} className="text-gray-400 hover:text-white">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="p-4 md:p-6">
        <OwnerToolbar
          stats={stats}
          peakHour={peakHour}
          onNavigateLowStock={() => navigate('/management?tab=mainstore&lowStock=true')}
        />

        <StatCards
          stats={stats}
          onLowStockClick={() => navigate('/management?tab=mainstore&lowStock=true')}
        />
        <RevenueChart trendData={trendData} />
        <QuickActions />
        <RecentOrders
          orders={recentOrders as unknown as Parameters<typeof RecentOrders>[0]['orders']}
        />
      </div>
    </div>
  )
}
