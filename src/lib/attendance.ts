import { supabase } from './supabase'
import { businessDayKey } from './wat'

export interface AttendanceRow {
  id: string
  staff_id?: string
  clock_in?: string | null
  date?: string | null
}

/**
 * An open attendance row only counts for the current 8am–8am business day.
 * Before 8am that is still yesterday's key, so genuine overnight shifts stay
 * valid; after 8am a row from a previous day is stale and must not make a
 * waitron look clocked in (the 8am cron closes such shifts anyway).
 */
export function isCurrentShift(
  row: Pick<AttendanceRow, 'clock_in' | 'date'> | null | undefined,
  now: Date = new Date()
): boolean {
  if (!row) return false
  const key = businessDayKey(now)
  if (row.date) return row.date === key
  if (row.clock_in) return businessDayKey(row.clock_in) === key
  return false
}

/** Latest open shift for a staff member, if it belongs to the current business day. */
export async function getCurrentShift(
  staffId: string
): Promise<{ shift: AttendanceRow | null; error: Error | null }> {
  const { data, error } = await supabase
    .from('attendance')
    .select('id, staff_id, clock_in, date')
    .eq('staff_id', staffId)
    .or('clock_out.is.null')
    .order('clock_in', { ascending: false })
    .limit(10)
  if (error) return { shift: null, error: new Error(error.message) }
  const rows = (data || []) as AttendanceRow[]
  return { shift: rows.find((row) => isCurrentShift(row)) || null, error: null }
}
