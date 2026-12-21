import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

import { isCurrentShift } from './attendance'

describe('isCurrentShift', () => {
  it('accepts an open shift from the current business day', () => {
    expect(isCurrentShift({ date: '2026-12-22' }, new Date('2026-12-22T10:00:00+01:00'))).toBe(true)
  })

  it('rejects a previous business day after 8am', () => {
    expect(isCurrentShift({ date: '2026-12-21' }, new Date('2026-12-22T10:00:00+01:00'))).toBe(
      false
    )
  })

  it('keeps overnight shifts valid before 8am', () => {
    // 03:00 WAT still belongs to the 21st business day
    expect(isCurrentShift({ date: '2026-12-21' }, new Date('2026-12-22T03:00:00+01:00'))).toBe(true)
  })

  it('falls back to clock_in when date is missing', () => {
    expect(
      isCurrentShift(
        { clock_in: '2026-12-22T02:00:00+01:00' },
        new Date('2026-12-22T03:00:00+01:00')
      )
    ).toBe(true)
  })

  it('rejects empty rows', () => {
    expect(isCurrentShift(null)).toBe(false)
    expect(isCurrentShift({})).toBe(false)
  })
})
