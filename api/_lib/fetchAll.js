const PAGE_SIZE = 1000

/**
 * PostgREST returns at most 1000 rows per request and silently drops the
 * rest. Aggregate/report queries must page or they under-report.
 *
 * Takes a ready query builder (filters + order already applied). `.range()`
 * overrides the offset/limit each pass, so the same builder is reused.
 * A stable order is required: callers should `.order('id')` (or any unique
 * column) before paging; `paged` appends `id` as a tiebreaker if needed.
 */
export async function fetchAllRows(builder, label = 'query') {
  const query = builder.order('id', { ascending: true })
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1)
    if (error) {
      // Never return a silent partial result: a failed page used to look like
      // "no rows", which sent reports and emails out showing zeros.
      console.error(`fetchAllRows(${label}) failed:`, error.message)
      throw new Error(`fetchAllRows(${label}) failed: ${error.message}`)
    }
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) break
  }
  return rows
}

/** Same as fetchAllRows but keeps the `{ data }` shape of a Supabase result. */
export async function paged(builder, label = 'query') {
  return { data: await fetchAllRows(builder, label) }
}
