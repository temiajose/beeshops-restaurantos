import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

import { DEFAULT_KDS_STATIONS, isStationEnabled, parseKdsStations } from './kdsStations'

describe('parseKdsStations', () => {
  it('enables every station when nothing is stored', () => {
    const config = parseKdsStations(null)
    expect(config).toEqual(DEFAULT_KDS_STATIONS)
    for (const station of ['kitchen', 'bar', 'griller', 'mixologist'] as const) {
      expect(isStationEnabled(config, station)).toBe(true)
    }
  })

  it('reads disabled stations from the stored JSON', () => {
    const config = parseKdsStations(JSON.stringify({ mixologist: { enabled: false } }))
    expect(isStationEnabled(config, 'mixologist')).toBe(false)
    expect(isStationEnabled(config, 'bar')).toBe(true)
  })

  it('ignores malformed values and keeps defaults', () => {
    const config = parseKdsStations('{not json')
    expect(config).toEqual(DEFAULT_KDS_STATIONS)
  })

  it('ignores non-boolean enabled values', () => {
    const config = parseKdsStations(JSON.stringify({ bar: { enabled: 'no' } }))
    expect(isStationEnabled(config, 'bar')).toBe(true)
  })
})
