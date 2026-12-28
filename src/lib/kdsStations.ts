import { supabase } from './supabase'

export const KDS_STATIONS = ['kitchen', 'bar', 'griller', 'mixologist'] as const
export type KdsStation = (typeof KDS_STATIONS)[number]

export interface KdsStationSetting {
  enabled: boolean
}

export type KdsStationConfig = Record<KdsStation, KdsStationSetting>

export const KDS_STATIONS_SETTINGS_ID = 'kds_stations'
export const KDS_STATIONS_CHANGED = 'kds-stations-changed'

export const KDS_STATION_LABELS: Record<KdsStation, string> = {
  kitchen: 'Kitchen KDS',
  bar: 'Bar KDS',
  griller: 'Griller KDS',
  mixologist: 'Mixologist KDS',
}

/** Destination values each station's KDS claims (order_items.destination). */
export const KDS_STATION_DESTINATIONS: Record<KdsStation, string[]> = {
  kitchen: ['kitchen'],
  bar: ['bar'],
  griller: ['griller', 'grill', 'grilling'],
  mixologist: ['mixologist', 'mixology', 'mixo', 'cocktail', 'cocktails', 'mocktail', 'mocktails'],
}

export const DEFAULT_KDS_STATIONS: KdsStationConfig = {
  kitchen: { enabled: true },
  bar: { enabled: true },
  griller: { enabled: true },
  mixologist: { enabled: true },
}

let cache: KdsStationConfig | null = null

/** Parse the JSON stored in settings.value, falling back to "all enabled". */
export function parseKdsStations(value?: string | null): KdsStationConfig {
  const config: KdsStationConfig = {
    kitchen: { ...DEFAULT_KDS_STATIONS.kitchen },
    bar: { ...DEFAULT_KDS_STATIONS.bar },
    griller: { ...DEFAULT_KDS_STATIONS.griller },
    mixologist: { ...DEFAULT_KDS_STATIONS.mixologist },
  }
  if (!value) return config
  try {
    const raw = JSON.parse(value) as Partial<Record<KdsStation, Partial<KdsStationSetting>>>
    for (const station of KDS_STATIONS) {
      const entry = raw?.[station]
      if (entry && typeof entry.enabled === 'boolean') config[station].enabled = entry.enabled
    }
  } catch (err) {
    console.error('Invalid kds_stations setting, using defaults:', err)
  }
  return config
}

export function isStationEnabled(config: KdsStationConfig, station: KdsStation): boolean {
  return config[station]?.enabled !== false
}

export async function loadKdsStations(force = false): Promise<KdsStationConfig> {
  if (cache && !force) return cache
  const { data, error } = await supabase
    .from('settings')
    .select('value')
    .eq('id', KDS_STATIONS_SETTINGS_ID)
    .maybeSingle()
  if (error) {
    console.error('Failed to load KDS station settings:', error.message)
    return cache ?? DEFAULT_KDS_STATIONS
  }
  cache = parseKdsStations(data?.value)
  return cache
}

export async function saveKdsStations(config: KdsStationConfig): Promise<void> {
  const { error } = await supabase.from('settings').upsert({
    id: KDS_STATIONS_SETTINGS_ID,
    value: JSON.stringify(config),
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  cache = config
  window.dispatchEvent(new CustomEvent(KDS_STATIONS_CHANGED))
}

/**
 * Bypass a switched-off station: any item still pending/preparing for it is
 * marked ready, so orders are not stranded waiting on a screen nobody mans.
 * Returns how many items were released, per station.
 */
export async function sweepBypassedStations(
  config?: KdsStationConfig
): Promise<Record<KdsStation, number>> {
  const cfg = config ?? (await loadKdsStations())
  const released = { kitchen: 0, bar: 0, griller: 0, mixologist: 0 }
  // Don't auto-bypass items that were just placed — give waitrons time to
  // print the "Kitchen New" ticket before the station is bypassed.
  const cutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString()
  for (const station of KDS_STATIONS) {
    if (isStationEnabled(cfg, station)) continue
    const { data, error } = await supabase
      .from('order_items')
      .update({ status: 'ready' })
      .in('destination', KDS_STATION_DESTINATIONS[station])
      .in('status', ['pending', 'preparing'])
      .lt('created_at', cutoff)
      .select('id')
    if (error) {
      console.error(`Failed to bypass ${station} KDS items:`, error.message)
      continue
    }
    released[station] = data?.length || 0
  }
  return released
}
