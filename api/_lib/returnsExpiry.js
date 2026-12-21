/**
 * api/_lib/returnsExpiry.js
 * Shared server-side safety net for provisional returns.
 *
 * A station (bar / kitchen / grill) accepting a return only takes the item off
 * the waitron's bill provisionally — management has 24 hours to confirm.
 * Anything still unconfirmed after that goes back on the waitron's bill.
 *
 * Kept under api/_lib so it is bundled into an existing cron function instead
 * of consuming another Vercel Hobby serverless function slot.
 */

import { createClient } from '@supabase/supabase-js'
import { fetchAllRows } from './fetchAll.js'

const APPROVAL_WINDOW_MS = 24 * 60 * 60 * 1000
const STATION_ACCEPTED = ['bar_accepted', 'kitchen_accepted', 'griller_accepted']

export async function expireReturns() {
  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const cutoff = new Date(Date.now() - APPROVAL_WINDOW_MS).toISOString()

  const stale = await fetchAllRows(
    supabase
      .from('returns_log')
      .select('id, order_id, order_item_id, item_name, quantity, status, waitron_id')
      .in('status', STATION_ACCEPTED)
      .lt('resolved_at', cutoff)
      .order('resolved_at'),
    'stale returns'
  )

  if (stale.length === 0) return { expired: 0, orders: 0 }

  const orderIds = new Set()
  let expired = 0

  for (const row of stale) {
    const { error: itemErr } = await supabase
      .from('order_items')
      .update({
        return_accepted: false,
        return_requested: false,
        return_reason: null,
        return_accepted_at: null,
        return_requested_at: null,
      })
      .eq('id', row.order_item_id)
    if (itemErr) {
      console.error('returns-expiry: item restore failed', row.id, itemErr.message)
      continue
    }

    const { error: logErr } = await supabase
      .from('returns_log')
      .update({
        status: 'expired',
        reviewed: true,
        reviewed_by_name: 'Auto — not confirmed within 24h',
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', row.id)
    if (logErr) {
      console.error('returns-expiry: log update failed', row.id, logErr.message)
      continue
    }

    if (row.order_id) orderIds.add(row.order_id)
    expired++
  }

  // Recompute totals for the affected orders so the returned value is billable again
  for (const orderId of orderIds) {
    const { data: items, error: itemsErr } = await supabase
      .from('order_items')
      .select('total_price, extra_charge, status, return_accepted')
      .eq('order_id', orderId)
    if (itemsErr) {
      console.error('returns-expiry: total recalc failed', orderId, itemsErr.message)
      continue
    }
    const total = (items || [])
      .filter((i) => (i.status || '').toLowerCase() !== 'cancelled' && !i.return_accepted)
      .reduce((s, i) => s + (i.total_price || 0) + (i.extra_charge || 0), 0)
    const { error: orderErr } = await supabase
      .from('orders')
      .update({ total_amount: total, updated_at: new Date().toISOString() })
      .eq('id', orderId)
    if (orderErr) {
      console.error('returns-expiry: order total update failed', orderId, orderErr.message)
      continue
    }

    // Keep linked credit debtors in step with the restored total
    const { data: debtors } = await supabase
      .from('debtors')
      .select('id, amount_paid')
      .eq('order_id', orderId)
      .eq('debt_type', 'credit_order')
      .eq('is_active', true)
    for (const debtor of debtors || []) {
      const amountPaid = Number(debtor.amount_paid || 0)
      const currentBalance = Math.max(0, total - amountPaid)
      const status = currentBalance <= 0 ? 'paid' : amountPaid > 0 ? 'partial' : 'outstanding'
      const { error: debtorErr } = await supabase
        .from('debtors')
        .update({
          credit_limit: total,
          current_balance: currentBalance,
          status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', debtor.id)
      if (debtorErr) {
        console.error('returns-expiry: debtor update failed', debtor.id, debtorErr.message)
      }
    }
  }

  return { expired, orders: orderIds.size }
}
