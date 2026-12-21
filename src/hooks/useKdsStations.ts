import { useEffect, useState } from 'react'
import {
  KDS_STATIONS_CHANGED,
  loadKdsStations,
  type KdsStationConfig,
  DEFAULT_KDS_STATIONS,
} from '../lib/kdsStations'

/**
 * Live view of the KDS station switches kept in the Back Office.
 * `ready` is false until the first load so a switched-off screen never flashes.
 */
export function useKdsStations(): { config: KdsStationConfig; ready: boolean } {
  const [config, setConfig] = useState<KdsStationConfig>(DEFAULT_KDS_STATIONS)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    const apply = (next: KdsStationConfig) => {
      if (!alive) return
      setConfig(next)
      setReady(true)
    }
    void loadKdsStations().then(apply)
    const onChange = () => {
      void loadKdsStations(true).then(apply)
    }
    window.addEventListener(KDS_STATIONS_CHANGED, onChange)
    return () => {
      alive = false
      window.removeEventListener(KDS_STATIONS_CHANGED, onChange)
    }
  }, [])

  return { config, ready }
}
