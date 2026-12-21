import { useEffect, useState } from 'react'
import { ArrowLeft, Loader2, MonitorOff, Save } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import {
  KDS_STATIONS,
  KDS_STATION_LABELS,
  isStationEnabled,
  loadKdsStations,
  saveKdsStations,
  sweepBypassedStations,
  type KdsStation,
  type KdsStationConfig,
} from '../../lib/kdsStations'

interface Props {
  onBack: () => void
}

const STATION_HINTS: Record<KdsStation, string> = {
  kitchen: 'Food from the kitchen. If switched off, kitchen items are marked ready immediately.',
  bar: 'Drinks and bar service. If switched off, bar items are marked ready immediately.',
  griller: 'Grill station. If switched off, grilled items are marked ready immediately.',
  mixologist:
    'Cocktails and mocktails. If switched off, mixed drinks are marked ready immediately.',
}

export default function KdsStations({ onBack }: Props) {
  const toast = useToast()
  const [config, setConfig] = useState<KdsStationConfig | null>(null)
  const [saving, setSaving] = useState(false)
  const [releasing, setReleasing] = useState(false)

  useEffect(() => {
    void loadKdsStations(true).then(setConfig)
  }, [])

  const toggle = (station: KdsStation) => {
    setConfig((prev) => (prev ? { ...prev, [station]: { enabled: !prev[station].enabled } } : prev))
  }

  const save = async () => {
    if (!config) return
    setSaving(true)
    try {
      await saveKdsStations(config)
      const released = await sweepBypassedStations(config)
      const total = Object.values(released).reduce((s, n) => s + n, 0)
      toast.success(
        'Saved',
        total > 0
          ? `Station switches saved. ${total} pending item(s) released.`
          : 'Station switches saved.'
      )
    } catch (err) {
      toast.error('Error', err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const releaseNow = async () => {
    setReleasing(true)
    try {
      const released = await sweepBypassedStations(config ?? undefined)
      const total = Object.values(released).reduce((s, n) => s + n, 0)
      toast.success(
        total > 0 ? 'Released' : 'Nothing to release',
        total > 0
          ? `${total} pending item(s) from switched-off stations are now ready.`
          : 'No pending items on switched-off stations.'
      )
    } catch (err) {
      toast.error('Error', err instanceof Error ? err.message : String(err))
    } finally {
      setReleasing(false)
    }
  }

  return (
    <div className="min-h-full bg-plum-950 p-6">
      <div className="max-w-2xl mx-auto">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-gray-400 hover:text-white text-sm mb-6"
        >
          <ArrowLeft size={16} /> Back
        </button>

        <h2 className="text-white text-2xl font-bold mb-1">KDS Stations</h2>
        <p className="text-gray-400 text-sm mb-6">
          Choose which kitchen displays are in use. A switched-off display is stripped from the app
          and its pending items are bypassed (marked ready) so orders never wait on a screen nobody
          mans.
        </p>

        {!config ? (
          <div className="text-gray-400 text-sm flex items-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Loading…
          </div>
        ) : (
          <div className="space-y-3">
            {KDS_STATIONS.map((station) => {
              const enabled = isStationEnabled(config, station)
              return (
                <button
                  key={station}
                  onClick={() => toggle(station)}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                    enabled ? 'bg-plum-900 border-plum-800' : 'bg-plum-900/50 border-red-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-white font-semibold flex items-center gap-2">
                        {KDS_STATION_LABELS[station]}
                        {!enabled && (
                          <span className="text-[10px] uppercase tracking-wide text-red-400 flex items-center gap-1">
                            <MonitorOff size={12} /> Off
                          </span>
                        )}
                      </div>
                      <p className="text-gray-400 text-xs mt-1">{STATION_HINTS[station]}</p>
                    </div>
                    <span
                      className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors ${
                        enabled ? 'bg-green-500' : 'bg-plum-700'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                          enabled ? 'left-[22px]' : 'left-0.5'
                        }`}
                      />
                    </span>
                  </div>
                </button>
              )
            })}

            <div className="flex flex-wrap gap-3 pt-3">
              <button
                onClick={save}
                disabled={saving}
                className="flex items-center gap-2 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white font-semibold px-4 py-2.5 rounded-xl text-sm"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Save switches
              </button>
              <button
                onClick={releaseNow}
                disabled={releasing}
                className="flex items-center gap-2 bg-plum-800 hover:bg-plum-700 disabled:opacity-50 text-gray-200 font-semibold px-4 py-2.5 rounded-xl text-sm"
              >
                {releasing ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <MonitorOff size={16} />
                )}
                Release pending items now
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
