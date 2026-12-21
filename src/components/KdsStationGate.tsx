import type { ReactNode } from 'react'
import { MonitorOff } from 'lucide-react'
import { useKdsStations } from '../hooks/useKdsStations'
import { isStationEnabled, KDS_STATION_LABELS, type KdsStation } from '../lib/kdsStations'

interface Props {
  station: KdsStation
  children: ReactNode
}

/**
 * Strips a KDS that has been switched off in the Back Office: the screen is
 * not rendered and its pending items are bypassed (marked ready) elsewhere.
 */
export default function KdsStationGate({ station, children }: Props) {
  const { config, ready } = useKdsStations()

  if (!ready) {
    return (
      <div className="min-h-screen bg-plum-950 flex items-center justify-center">
        <div className="text-brand-500">Loading display…</div>
      </div>
    )
  }

  if (!isStationEnabled(config, station)) {
    return (
      <div className="min-h-screen bg-plum-950 flex items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <MonitorOff size={44} className="mx-auto text-gray-500 mb-4" />
          <h1 className="text-white text-xl font-bold mb-2">
            {KDS_STATION_LABELS[station]} is off
          </h1>
          <p className="text-gray-400 text-sm">
            This display has been switched off in the Back Office. Items for this station are
            released automatically, so orders can still be served and paid.
          </p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
