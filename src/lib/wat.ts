// West African Time (WAT) = UTC+1, no DST.
// All business-day math must be done with this fixed offset: the
// `new Date(date.toLocaleString('en-US', { timeZone }))` round-trip parses WAT
// wall-clock as *device-local* time, which shifts the day on any non-WAT device.

export const WAT = 'Africa/Lagos'
export const WAT_OFFSET_MS = 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

// One-day New Year allowance (2027-01-01 WAT):
// Closed ~10:00am; unite Dec 31 sales through 2:00pm Jan 1, then start Jan 1 at 2:00pm.
const NY_ALLOWANCE_KEY = '2027-01-01'
const NY_ALLOWANCE_START_MS = Date.parse('2027-01-01T14:00:00+01:00') // 2:00pm WAT
const NY_ALLOWANCE_PREV_START_MS = Date.parse('2026-12-31T08:00:00+01:00')
const NY_ALLOWANCE_NEXT_END_MS = Date.parse('2027-01-02T08:00:00+01:00')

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
  const t = new Date(from).getTime()
  // New Year allowance: before 2pm WAT on 2027-01-01, "current" business day is
  // still the Dec-31 session (extended to 2pm). From 2pm, Jan-1 session starts.
  if (daysAgo === 0 && t >= NY_ALLOWANCE_PREV_START_MS && t < NY_ALLOWANCE_NEXT_END_MS) {
    if (t < NY_ALLOWANCE_START_MS) return new Date(NY_ALLOWANCE_PREV_START_MS)
    return new Date(NY_ALLOWANCE_START_MS)
  }
  const wat = watFields(from)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  wat.setUTCHours(8, 0, 0, 0)
  wat.setUTCDate(wat.getUTCDate() - daysAgo)
  // Extra hours of the extended Dec-31 session (Jan 1 08:00–14:00 WAT) still
  // belong to Dec 31, so earlier sessions shift back one day.
  if (daysAgo > 0 && t >= NY_ALLOWANCE_PREV_START_MS + DAY_MS && t < NY_ALLOWANCE_START_MS) {
    wat.setUTCDate(wat.getUTCDate() - 1)
  }
  const start = new Date(wat.getTime() - WAT_OFFSET_MS)
  // If we landed on the allowance day by daysAgo math, honor its custom start.
  if (start.getTime() === NY_ALLOWANCE_PREV_START_MS + DAY_MS) {
    // that's 2027-01-01 08:00 normal start -> shift to 14:00
    return new Date(NY_ALLOWANCE_START_MS)
  }
  return start
}

/** Business-day key YYYY-MM-DD for a timestamp, using the 8am WAT boundary. */
export function businessDayKey(date: string | Date): string {
  const t = new Date(date).getTime()
  // New Year allowance window: Dec 31 08:00 WAT -> Jan 1 14:00 WAT counts as Dec 31 business day.
  if (t >= NY_ALLOWANCE_PREV_START_MS && t < NY_ALLOWANCE_START_MS) return '2026-12-31'
  if (t >= NY_ALLOWANCE_START_MS && t < NY_ALLOWANCE_NEXT_END_MS) return NY_ALLOWANCE_KEY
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
  if (dateStr === '2026-12-31') {
    // New Year allowance: extend Dec 31 session to 2:00pm WAT Jan 1.
    return { start: new Date(NY_ALLOWANCE_PREV_START_MS), end: new Date(NY_ALLOWANCE_START_MS) }
  }
  if (dateStr === NY_ALLOWANCE_KEY) {
    // New Year allowance: Jan 1 session starts 2:00pm WAT, ends normal next 8:00am.
    return { start: new Date(NY_ALLOWANCE_START_MS), end: new Date(NY_ALLOWANCE_NEXT_END_MS) }
  }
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
  const t = start.getTime()
  let end: Date
  if (t === NY_ALLOWANCE_PREV_START_MS) end = new Date(NY_ALLOWANCE_START_MS)
  else if (t === NY_ALLOWANCE_START_MS) end = new Date(NY_ALLOWANCE_NEXT_END_MS)
  else end = new Date(t + DAY_MS)
  return { start, end, startISO: start.toISOString(), endISO: end.toISOString() }
}
