import { useNavigate } from 'react-router-dom'
import type { TrendDay } from './types'

interface Props {
  trendData: TrendDay[]
}

function fmtShort(n: number) {
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}m`
  if (n >= 1_000) return `₦${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`
  return `₦${Math.round(n)}`
}

export default function RevenueChart({ trendData }: Props) {
  const navigate = useNavigate()
  const maxRevenue = Math.max(...trendData.map((d) => d.revenue), 1)

  // Everything is drawn in a 0–100 box: the SVG stretches (preserveAspectRatio
  // none) while the dots and labels are HTML pinned by percentage, so text
  // stays legible at any screen width.
  const TOP = 12
  const BOTTOM = 6
  const xPct = (i: number) => (trendData.length > 1 ? (i / (trendData.length - 1)) * 100 : 50)
  const yPct = (value: number) => 100 - (BOTTOM + (value / maxRevenue) * (100 - TOP - BOTTOM))

  const points = trendData.map((d, i) => ({ x: xPct(i), y: yPct(d.revenue), ...d }))
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
  const area = points.length
    ? `${line} L${points[points.length - 1].x},100 L${points[0].x},100 Z`
    : ''

  return (
    <div className="bg-plum-900 border border-plum-800 rounded-2xl p-4 md:p-5 mb-8">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-white font-semibold text-sm md:text-base">
          Revenue Trend — Last 7 Days
        </h3>
        <button
          onClick={() => navigate('/reports?week=1')}
          className="text-brand-400 hover:text-brand-300 text-xs transition-colors"
        >
          Weekly report →
        </button>
      </div>
      <p className="text-gray-500 text-[11px] mb-4">8am–8am WAT business days</p>
      {trendData.length === 0 ? (
        <div className="text-center py-8 text-gray-600 text-sm">No revenue data yet</div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => navigate('/reports?week=1')}
            className="relative h-40 w-full cursor-pointer text-left"
            title="Open the weekly report"
          >
            {/* horizontal grid */}
            {[0, 0.5, 1].map((f) => (
              <div
                key={f}
                className="absolute inset-x-0 border-t border-plum-800/70"
                style={{ top: `${yPct(maxRevenue * f)}%` }}
              />
            ))}
            <svg
              className="absolute inset-0 w-full h-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f2a35e" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#f2a35e" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={area} fill="url(#revenue-fill)" />
              <path
                d={line}
                fill="none"
                stroke="#f2a35e"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {points.map((p) => (
              <div
                key={p.day}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
              >
                <div className="w-2.5 h-2.5 rounded-full bg-brand-400 ring-2 ring-plum-900" />
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-semibold text-white whitespace-nowrap">
                  {fmtShort(p.revenue)}
                </span>
              </div>
            ))}
          </button>
          <div className="grid grid-cols-7 mt-2">
            {points.map((p) => (
              <p key={p.day} className="text-gray-500 text-[10px] text-center truncate">
                {p.day}
              </p>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
