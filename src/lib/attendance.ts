import { supabase } from './supabase'
import { businessDayKey, WAT_OFFSET_MS } from './wat'

export interface AttendanceRow {
  id: string
  staff_id?: string
  clock_in?: string | null
  date?: string | null
}

/** Regular 8am–8am WAT key for attendance rows (unaffected by the one-day sale allowance). */
function attendanceDayKey(date: string | Date): string {
  const wat = new Date(new Date(date).getTime() + WAT_OFFSET_MS)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  return wat.toISOString().slice(0, 10)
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
  const attKey = attendanceDayKey(now)
  const matches = (d: string | Date) => businessDayKey(d) === key || attendanceDayKey(d) === attKey
  if (row.date) return row.date === key || row.date === attKey
  if (row.clock_in) return matches(row.clock_in)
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
