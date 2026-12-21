const PAGE_SIZE = 1000

interface PageResult<T> {
  data: T[] | null
  error: { message: string } | null
}

/**
 * PostgREST returns at most 1000 rows per request (Supabase default) and
 * silently drops the rest. Any query that feeds a total, a list or a report
 * must page through with .range() or it quietly under-reports.
 *
 * The builder MUST apply a stable .order(...) before .range(), otherwise rows
 * can repeat or vanish between pages:
 *
 *   const rows = await fetchAllRows((from, to) =>
 *     supabase.from('orders').select('*').gte('created_at', start)
 *       .order('id', { ascending: true }).range(from, to)
 *   , 'orders')
 */
export async function fetchAllRows<T>(
  build: (from: number, to: number) => PromiseLike<PageResult<T>>,
  label = 'query'
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1)
    if (error) {
      console.error(`fetchAllRows(${label}) failed:`, error.message)
      break
    }
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) break
  }
  return rows
}
