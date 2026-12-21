import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { requestPushPermission } from '../hooks/usePushNotifications'
import { useKdsStations } from '../hooks/useKdsStations'
import { isStationEnabled, type KdsStation } from '../lib/kdsStations'
import BrandLogo from './BrandLogo'
import {
  LayoutDashboard,
  ShoppingBag,
  TrendingUp,
  Package,
  BedDouble,
  Settings,
  LogOut,
  Beer,
  BellOff,
  Bell,
  CalendarDays,
  Users,
  BookOpen,
  Menu,
  X,
  BarChart2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

interface NavItem {
  label: string
  icon: LucideIcon
  path: string
}

const OWNER_NAV: NavItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/executive' },
  { label: 'Reports', icon: TrendingUp, path: '/reports' },
  { label: 'Analytics', icon: BarChart2, path: '/analytics' },
  { label: 'Back Office', icon: Settings, path: '/backoffice' },
  { label: 'Month End', icon: CalendarDays, path: '/month-end' },
  { label: 'Rooms', icon: BedDouble, path: '/apartment' },
]

const NAV_ITEMS: Record<string, NavItem[]> = {
  owner: OWNER_NAV,
  general_manager: OWNER_NAV,
  manager: [
    { label: 'Dashboard', icon: LayoutDashboard, path: '/management' },
    { label: 'POS', icon: ShoppingBag, path: '/pos' },
    { label: 'Reports', icon: TrendingUp, path: '/reports' },
    { label: 'Inventory', icon: Package, path: '/backoffice' },
    { label: 'Month End', icon: CalendarDays, path: '/month-end' },
  ],
  accountant: [
    { label: 'Accounting', icon: BookOpen, path: '/accounting' },
    { label: 'Reports', icon: TrendingUp, path: '/reports' },
    { label: 'Analytics', icon: BarChart2, path: '/analytics' },
    { label: 'Debtors', icon: Package, path: '/debtors' },
    { label: 'Month End', icon: CalendarDays, path: '/month-end' },
  ],
  auditor: [
    { label: 'Accounting', icon: BookOpen, path: '/accounting' },
    { label: 'Reports', icon: TrendingUp, path: '/reports' },
    { label: 'Analytics', icon: BarChart2, path: '/analytics' },
    { label: 'Debtors', icon: Package, path: '/debtors' },
    { label: 'Month End', icon: CalendarDays, path: '/month-end' },
  ],
  apartment_manager: [{ label: 'Rooms', icon: BedDouble, path: '/apartment' }],
  supervisor: [{ label: 'Supervisor', icon: LayoutDashboard, path: '/supervisor' }],
  mixologist: [{ label: 'Mixologist', icon: Beer, path: '/kds/mixologist' }],
}

const BARE_ROLES = ['kitchen', 'bar', 'griller', 'waitron', 'games_master', 'shisha_attendant']

function NavButton({
  item,
  active,
  onClick,
}: {
  item: NavItem
  active: boolean
  onClick: () => void
}) {
  const Icon = item.icon
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left
        ${active ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20' : 'text-gray-400 hover:text-white hover:bg-plum-800'}`}
    >
      <Icon size={16} className="flex-shrink-0" />
      <span>{item.label}</span>
    </button>
  )
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { profile, signOut } = useAuth()
  const role = profile?.role || ''
  const { config: kdsConfig } = useKdsStations()
  const navigate = useNavigate()
  const location = useLocation()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  )

  const handleEnableNotifications = async () => {
    if (!profile?.id) return
    const granted = await requestPushPermission(profile.id)
    setNotifPermission(granted ? 'granted' : 'denied')
  }
  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  if (!profile) return <>{children}</>

  const navItems = (NAV_ITEMS[role] || []).filter((item) => {
    const match = item.path.match(/^\/kds\/(\w+)/)
    if (!match) return true
    return isStationEnabled(kdsConfig, match[1] as KdsStation)
  })

  if (BARE_ROLES.includes(role))
    return (
      <div className="flex flex-col min-h-screen bg-plum-950">
        <div className="flex-1">{children}</div>
      </div>
    )

  return (
    <div className="app-shell-root flex flex-col h-screen bg-plum-950 overflow-hidden">
      <div className="app-shell-body flex flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="app-shell-sidebar hidden lg:flex flex-col w-56 xl:w-64 bg-plum-900 border-r border-plum-800 flex-shrink-0">
          <div className="px-4 py-4 border-b border-plum-800 flex items-center gap-3">
            <BrandLogo size={36} className="flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-white font-bold text-sm truncate">Beeshop's Place</p>
              <p className="text-brand-300/70 text-xs">The Hive of the Nobles</p>
            </div>
          </div>
          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            {navItems.map((item) => (
              <NavButton
                key={item.path}
                item={item}
                active={location.pathname === item.path}
                onClick={() => navigate(item.path)}
              />
            ))}
          </nav>
          <div className="px-3 py-3 border-t border-plum-800 space-y-2">
            {notifPermission !== 'granted' && (
              <button
                onClick={handleEnableNotifications}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-400 hover:bg-brand-500/20 transition-colors text-xs"
              >
                <BellOff size={13} />
                <span>Enable notifications</span>
              </button>
            )}
            <div className="flex items-center gap-2 px-3 py-2">
              <div className="w-7 h-7 rounded-full bg-plum-700 flex items-center justify-center flex-shrink-0">
                <Users size={14} className="text-gray-300" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white text-xs font-medium truncate">{profile.full_name}</p>
                <p className="text-brand-500 text-xs capitalize">{profile.role}</p>
              </div>
              <div className="flex items-center gap-1">
                {notifPermission === 'granted' && (
                  <Bell size={12} className="text-green-400" aria-label="Notifications enabled" />
                )}
                <button onClick={signOut} className="text-gray-500 hover:text-white p-1">
                  <LogOut size={14} />
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Tablet icon sidebar */}
        <aside className="app-shell-sidebar hidden md:flex lg:hidden flex-col w-16 bg-plum-900 border-r border-plum-800 flex-shrink-0 items-center py-4 gap-2">
          <div className="mb-2">
            <BrandLogo size={36} />
          </div>
          {navItems.map((item) => {
            const Icon = item.icon
            const active = location.pathname === item.path
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                title={item.label}
                className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors ${active ? 'bg-brand-500/10 text-brand-400' : 'text-gray-500 hover:text-white hover:bg-plum-800'}`}
              >
                <Icon size={18} />
              </button>
            )
          })}
          <div className="flex-1" />
          <button
            onClick={signOut}
            title="Sign out"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-gray-500 hover:text-white hover:bg-plum-800"
          >
            <LogOut size={16} />
          </button>
        </aside>

        {/* Main content */}
        <main id="main-scroll" className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="app-shell-topbar md:hidden flex items-center justify-between px-4 py-3 bg-plum-900 border-b border-plum-800 sticky top-0 z-30">
            <div className="flex items-center gap-2">
              <BrandLogo size={28} />
              <span className="text-white font-bold text-sm">Beeshop's Place</span>
            </div>
            <div className="flex items-center gap-2">
              {navItems.length > 1 && (
                <button
                  onClick={() => setDrawerOpen(true)}
                  className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-white"
                >
                  <Menu size={18} />
                </button>
              )}
            </div>
          </div>
          <div className="app-shell-main h-full">{children}</div>
        </main>
      </div>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} />
          <div className="relative bg-plum-900 rounded-t-2xl border-t border-plum-800 max-h-[85vh] flex flex-col">
            <div className="flex justify-center pt-3 pb-2 flex-shrink-0">
              <div className="w-10 h-1 rounded-full bg-plum-700" />
            </div>
            <div className="flex items-center justify-between px-5 pb-3 border-b border-plum-800 flex-shrink-0">
              <div>
                <p className="text-white font-semibold">{profile.full_name}</p>
                <p className="text-brand-500 text-xs capitalize">{profile.role}</p>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 flex items-center justify-center text-gray-400"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <nav className="px-3 py-3 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon
                  const active = location.pathname === item.path
                  return (
                    <button
                      key={item.path}
                      onClick={() => navigate(item.path)}
                      className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-xl text-base font-medium transition-colors text-left ${active ? 'bg-brand-500/10 text-brand-400' : 'text-gray-300 active:bg-plum-800'}`}
                    >
                      <Icon size={20} className="flex-shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  )
                })}
              </nav>
            </div>
            {/* end scrollable nav */}
            <div className="px-3 pb-6 space-y-2 flex-shrink-0 border-t border-plum-800 pt-3">
              {notifPermission !== 'granted' && (
                <button
                  onClick={async () => {
                    setDrawerOpen(false)
                    await handleEnableNotifications()
                  }}
                  className="w-full flex items-center gap-4 px-4 py-3.5 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-400 active:bg-brand-500/20"
                >
                  <BellOff size={20} className="flex-shrink-0" />
                  <span className="font-medium">Enable notifications</span>
                </button>
              )}
              {notifPermission === 'granted' && (
                <div className="flex items-center gap-4 px-4 py-3.5 rounded-xl bg-green-500/10 border border-green-500/20">
                  <Bell size={20} className="text-green-400 flex-shrink-0" />
                  <span className="text-green-400 font-medium text-sm">Notifications enabled</span>
                </div>
              )}
              <button
                onClick={signOut}
                className="w-full flex items-center gap-4 px-4 py-3.5 rounded-xl text-red-400 active:bg-red-950/30"
              >
                <LogOut size={20} />
                <span className="font-medium">Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
