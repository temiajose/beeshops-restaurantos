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

/** A Date whose UTC fields read as WAT wall-clock. */
function watFields(d) {
  return new Date(d.getTime() + WAT_OFFSET_MS)
}

/** Start (8am WAT) of the business day `daysAgo` days back from `from`. */
export function businessDayStart(daysAgo = 0, from = new Date()) {
  const wat = watFields(from)
  if (wat.getUTCHours() < 8) wat.setUTCDate(wat.getUTCDate() - 1)
  wat.setUTCHours(8, 0, 0, 0)
  wat.setUTCDate(wat.getUTCDate() - daysAgo)
  return new Date(wat.getTime() - WAT_OFFSET_MS)
}

/** Business-day key YYYY-MM-DD for a timestamp, using the 8am WAT boundary. */
export function businessDayKey(dateLike) {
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

/** Current 8am–8am session window plus its business-day key. */
export function sessionWindowWAT(from = new Date()) {
  const start = businessDayStart(0, from)
  const end = new Date(start.getTime() + DAY_MS)
  return { start, end, dateKey: businessDayKey(start.toISOString()) }
}
