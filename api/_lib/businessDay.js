/**
 * 8am–8am WAT business-day helpers shared by every cron/report.
 *
 * Nigeria is UTC+1 all year (no DST), so the boundary is fixed:
 * 08:00 WAT === 07:00 UTC. Never build these dates with the
 * `new Date(date.toLocaleString('en-US', { timeZone }))` round-trip: on a UTC
 * server (Vercel) it parses WAT wall-clock as UTC and shifts everything by 1h.
 */

export const WAT_OFFSET_MS = 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

// One-day New Year allowance (2027-01-01 WAT):
// Closed ~10:00am; unite Dec 31 sales through 2:00pm Jan 1, then start Jan 1 at 2:00pm.
const NY_ALLOWANCE_KEY = '2027-01-01'
const NY_ALLOWANCE_START_MS = Date.parse('2027-01-01T14:00:00+01:00') // 2:00pm WAT
const NY_ALLOWANCE_PREV_START_MS = Date.parse('2026-12-31T08:00:00+01:00')
const NY_ALLOWANCE_NEXT_END_MS = Date.parse('2027-01-02T08:00:00+01:00')

/** A Date whose UTC fields read as WAT wall-clock. */
function watFields(d) {
  return new Date(d.getTime() + WAT_OFFSET_MS)
}

/** Start of the business day `daysAgo` days back from `from`. */
export function businessDayStart(daysAgo = 0, from = new Date()) {
  const t = new Date(from).getTime()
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
  if (start.getTime() === NY_ALLOWANCE_PREV_START_MS + DAY_MS) {
    return new Date(NY_ALLOWANCE_START_MS)
  }
  return start
}

/** Business-day key YYYY-MM-DD for a timestamp, using the 8am WAT boundary. */
export function businessDayKey(dateLike) {
  const t = new Date(dateLike).getTime()
  if (t >= NY_ALLOWANCE_PREV_START_MS && t < NY_ALLOWANCE_START_MS) return '2026-12-31'
  if (t >= NY_ALLOWANCE_START_MS && t < NY_ALLOWANCE_NEXT_END_MS) return NY_ALLOWANCE_KEY
  const wat = watFields(new Date(dateLike))
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  return wat.toISOString().slice(0, 10)
}

/** Label for a business-day key, e.g. "Monday, 21 December 2026". */
export function businessDayLabel(
  key,
  opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }
) {
  return new Date(`${key}T12:00:00+01:00`).toLocaleDateString('en-NG', {
    timeZone: 'Africa/Lagos',
    ...opts,
  })
}

/** Start/end of the business day key `YYYY-MM-DD` (8am–8am WAT, with the one-day allowance). */
export function watDayRange(dateStr) {
  if (dateStr === '2026-12-31') {
    return { start: new Date(NY_ALLOWANCE_PREV_START_MS), end: new Date(NY_ALLOWANCE_START_MS) }
  }
  if (dateStr === NY_ALLOWANCE_KEY) {
    return { start: new Date(NY_ALLOWANCE_START_MS), end: new Date(NY_ALLOWANCE_NEXT_END_MS) }
  }
  const start = new Date(`${dateStr}T08:00:00+01:00`)
  return { start, end: new Date(start.getTime() + DAY_MS) }
}

/** Current business-day session window plus its business-day key. */
export function sessionWindowWAT(from = new Date()) {
  const start = businessDayStart(0, from)
  let end
  if (start.getTime() === NY_ALLOWANCE_PREV_START_MS) end = new Date(NY_ALLOWANCE_START_MS)
  else if (start.getTime() === NY_ALLOWANCE_START_MS) end = new Date(NY_ALLOWANCE_NEXT_END_MS)
  else end = new Date(start.getTime() + DAY_MS)
  return { start, end, dateKey: businessDayKey(start.toISOString()) }
}

/** Last completed business-day session before `from`. */
export function previousSessionWindowWAT(from = new Date()) {
  const end = businessDayStart(0, from)
  const start = businessDayStart(1, from)
  return { start, end, dateKey: businessDayKey(start.toISOString()) }
}
