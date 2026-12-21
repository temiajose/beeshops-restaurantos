import { useState, useEffect, useCallback } from 'react'
import { Users, LayoutGrid, Map, RefreshCw } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import TableGrid from '../pos/TableGrid'

interface TableRow {
  id: string
  name: string
  capacity: number | null
  status: string
  category_id: string | null
  table_categories?: { id: string; name: string } | null
}

const ZONE_STYLES: Record<string, { text: string; dot: string; soft: string }> = {
  Outdoor: { text: 'text-green-400', dot: 'bg-green-500', soft: 'bg-green-500/10' },
  Indoor: { text: 'text-blue-400', dot: 'bg-blue-500', soft: 'bg-blue-500/10' },
  'VIP Lounge': { text: 'text-brand-400', dot: 'bg-brand-500', soft: 'bg-brand-500/10' },
  'The Nook': { text: 'text-purple-400', dot: 'bg-purple-500', soft: 'bg-purple-500/10' },
}
const DEFAULT_ZONE = { text: 'text-gray-400', dot: 'bg-gray-500', soft: 'bg-gray-500/10' }

function statusBadge(status: string) {
  if (status === 'occupied') return 'bg-brand-500 text-plum-950'
  if (status === 'reserved') return 'bg-red-500/20 text-red-300'
  return 'bg-plum-800 text-gray-400'
}

export default function TablesOverview() {
  const { profile } = useAuth()
  const [tables, setTables] = useState<TableRow[]>([])
  const [staffByTable, setStaffByTable] = useState<Record<string, string>>({})
  const [zone, setZone] = useState('All')
  const [view, setView] = useState<'cards' | 'floor'>('cards')
  const [loading, setLoading] = useState(true)

  const fetchAll = useCallback(async () => {
    const [tablesRes, ordersRes] = await Promise.all([
      supabase
        .from('tables')
        .select('id, name, capacity, status, category_id, table_categories(id, name)')
        .order('name'),
      supabase.from('orders').select('table_id, profiles(full_name)').eq('status', 'open'),
    ])
    if (tablesRes.data) setTables(tablesRes.data as unknown as TableRow[])
    const staffMap: Record<string, string> = {}
    for (const o of (ordersRes.data || []) as {
      table_id: string | null
      profiles?: { full_name?: string } | null
    }[]) {
      if (o.table_id && o.profiles?.full_name) staffMap[o.table_id] = o.profiles.full_name
    }
    setStaffByTable(staffMap)
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchAll()
    const ch = supabase
      .channel('tables-overview')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tables' }, fetchAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchAll)
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [fetchAll])

  const zones = [
    'All',
    ...Array.from(new Set(tables.map((t) => t.table_categories?.name).filter(Boolean) as string[])),
  ]
  const shown = zone === 'All' ? tables : tables.filter((t) => t.table_categories?.name === zone)
  const occupied = tables.filter((t) => t.status === 'occupied').length
  const reserved = tables.filter((t) => t.status === 'reserved').length
  const available = tables.length - occupied - reserved

  return (
    <div className="min-h-full bg-plum-950 pb-16">
      <div className="sticky top-0 z-20 bg-plum-950/95 backdrop-blur border-b border-plum-800 px-4 md:px-6 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-white font-bold text-base md:text-lg">Tables</h1>
            <p className="text-gray-500 text-xs">
              {tables.length} configured · {occupied} occupied · {available} free
              {reserved > 0 ? ` · ${reserved} reserved` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setView(view === 'cards' ? 'floor' : 'cards')}
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border border-plum-700 bg-plum-800 text-gray-300 hover:text-white transition-colors"
            >
              {view === 'cards' ? <Map size={13} /> : <LayoutGrid size={13} />}
              {view === 'cards' ? 'Floor plan' : 'Cards'}
            </button>
            <button
              onClick={fetchAll}
              className="text-gray-400 hover:text-white p-2"
              title="Refresh"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {view === 'cards' && (
          <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
            {zones.map((z) => (
              <button
                key={z}
                onClick={() => setZone(z)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  zone === z ? 'bg-white text-black' : 'bg-plum-800 text-gray-400 hover:text-white'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        )}
      </div>

      {view === 'floor' ? (
        <div className="h-[calc(100dvh-8rem)]">
          <TableGrid
            tables={shown as unknown as Parameters<typeof TableGrid>[0]['tables']}
            onSelectTable={() => {}}
            selectedTable={null}
            assignedTableIds={null}
            currentRole={profile?.role || null}
          />
        </div>
      ) : (
        <div className="p-4 md:p-6">
          {shown.length === 0 && !loading ? (
            <p className="text-gray-500 text-sm text-center py-16">No tables configured yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {shown.map((t) => {
                const zoneName = t.table_categories?.name || 'Unassigned'
                const zs = ZONE_STYLES[zoneName] || DEFAULT_ZONE
                const staff = staffByTable[t.id]
                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl border border-plum-800 bg-plum-900 p-4 flex flex-col gap-3 ${
                      t.status === 'occupied' ? 'ring-1 ring-brand-500/30' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${zs.dot}`} />
                        <p className="text-white font-bold text-sm truncate">{t.name}</p>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full flex-shrink-0 ${statusBadge(t.status)}`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-400">
                      <span className="flex items-center gap-1">
                        <Users size={12} /> {t.capacity ?? '—'}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded-md ${zs.soft} ${zs.text}`}>
                        {zoneName}
                      </span>
                    </div>
                    {staff && (
                      <p className="text-[11px] text-brand-300 truncate">Served by {staff}</p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
