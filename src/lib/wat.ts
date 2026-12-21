// West African Time (WAT) = UTC+1, no DST.
// All business-day math must be done with this fixed offset: the
// `new Date(date.toLocaleString('en-US', { timeZone }))` round-trip parses WAT
// wall-clock as *device-local* time, which shifts the day on any non-WAT device.

export const WAT = 'Africa/Lagos'
export const WAT_OFFSET_MS = 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

export function watDate(date?: string | Date): Date {
  return date ? new Date(date) : new Date()
}

export function fmtWATTime(date: string | Date): string {
  return new Date(date).toLocaleTimeString('en-NG', {
    timeZone: WAT,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

export function fmtWATDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-NG', {
    timeZone: WAT,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function fmtWATDateTime(date: string | Date): string {
  return new Date(date).toLocaleString('en-NG', {
    timeZone: WAT,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

export function fmtWATDateFull(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-NG', {
    timeZone: WAT,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** A Date whose UTC fields read as WAT wall-clock. */
function watFields(date: Date): Date {
  return new Date(date.getTime() + WAT_OFFSET_MS)
}

/** Start (8am WAT) of the business day `daysAgo` days back. */
export function businessDayStart(daysAgo = 0, from = new Date()): Date {
  const wat = watFields(from)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  wat.setUTCHours(8, 0, 0, 0)
  wat.setUTCDate(wat.getUTCDate() - daysAgo)
  return new Date(wat.getTime() - WAT_OFFSET_MS)
}

/** Business-day key YYYY-MM-DD for a timestamp, using the 8am WAT boundary. */
export function businessDayKey(date: string | Date): string {
  const wat = watFields(new Date(date))
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  return wat.toISOString().slice(0, 10)
}

/** Human label for a business-day key. */
export function businessDayLabel(
  key: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }
): string {
  return new Date(`${key}T12:00:00+01:00`).toLocaleDateString('en-NG', {
    timeZone: WAT,
    ...opts,
  })
}

// For date-only strings used in DB queries — get today in WAT
export function todayWAT(): string {
  return businessDayKey(new Date())
}

// WAT start/end of day for DB range queries — 8am-to-8am trading day
export function watDayRange(dateStr?: string): { start: Date; end: Date } {
  const start = dateStr ? new Date(`${dateStr}T08:00:00+01:00`) : businessDayStart(0)
  const end = new Date(start.getTime() + DAY_MS)
  return { start, end }
}

// Shared 8am session window helper — used across the app
export function sessionWindowWAT(from = new Date()): {
  start: Date
  end: Date
  startISO: string
  endISO: string
} {
  const start = businessDayStart(0, from)
  const end = new Date(start.getTime() + DAY_MS)
  return { start, end, startISO: start.toISOString(), endISO: end.toISOString() }
}
