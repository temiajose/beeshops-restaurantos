import { createClient } from '@supabase/supabase-js'

const supabaseUrl =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.PUBLIC_SUPABASE_URL

const anonKey = process.env.VITE_SUPABASE_ANON_KEY

const serviceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE ||
  process.env.SERVICE_ROLE_KEY

const supabaseAdmin =
  supabaseUrl && serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null
const supabaseAuth = supabaseUrl && anonKey ? createClient(supabaseUrl, anonKey) : null

function parseDataUrl(input) {
  const value = String(input || '')
  const match = value.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) return null
  const mime = match[1]
  const base64 = match[2]
  return { mime, base64 }
}

function extFromMime(mime) {
  const m = String(mime || '').toLowerCase()
  if (m.includes('png')) return 'png'
  if (m.includes('webp')) return 'webp'
  if (m.includes('gif')) return 'gif'
  return 'jpg'
}

async function resolveCaller(req) {
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
  if (token) {
    const { data: authData, error: authError } = await supabaseAuth.auth.getUser(token)
    if (!authError && authData?.user) {
      const { data: callerProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, role, is_active, full_name')
        .eq('id', authData.user.id)
        .single()
      if (callerProfile?.is_active) return callerProfile
    }
  }
  // PIN session fallback (no Supabase auth session)
  const pinId = req.headers['x-pin-user-id'] || req.body?.pinUserId
  if (pinId) {
    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('id, role, is_active, full_name')
      .eq('id', String(pinId))
      .eq('is_active', true)
      .single()
    if (callerProfile) return callerProfile
  }
  return null
}

export default async function handler(req, res) {
  if (!supabaseAdmin || !supabaseAuth) return res.status(500).json({ error: 'Server not configured' })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const callerProfile = await resolveCaller(req)
  if (!callerProfile) return res.status(401).json({ error: 'Invalid or expired session' })
  const body = req.body || {}
  const isStoreAction = body.action === 'approve_store_request' || body.action === 'reject_store_request'
  const allowed = isStoreAction
    ? ['owner', 'general_manager', 'manager', 'admin', 'supervisor']
    : ['owner', 'general_manager', 'manager']
  if (!allowed.includes(callerProfile.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' })
  }

  // Action: upsert zone prices (used by Back Office Zone Pricing, supports PIN logins)
  if (body.action === 'upsert_zone_prices') {
    const upserts = Array.isArray(body.upserts) ? body.upserts : []
    if (upserts.length === 0) return res.status(200).json({ ok: true, count: 0 })
    const cleaned = upserts.map((u) => ({
      menu_item_id: u.menu_item_id,
      category_id: u.category_id,
      price: parseFloat(String(u.price)),
      units_per_sale: Math.max(1, parseInt(String(u.units_per_sale ?? 1), 10) || 1),
    })).filter((u) => u.menu_item_id && u.category_id && Number.isFinite(u.price))
    const { error } = await supabaseAdmin
      .from('menu_item_zone_prices')
      .upsert(cleaned, { onConflict: 'menu_item_id,category_id' })
    if (error) return res.status(400).json({ error: error.message })
    return res.status(200).json({ ok: true, count: cleaned.length })
  }

  // Action: approve store request (supports PIN logins; avoids missing/anon-blocked RPC)
  if (body.action === 'approve_store_request') {
    if (!['owner', 'general_manager', 'manager', 'admin', 'supervisor'].includes(callerProfile.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    const reqId = body.reqId || body.req_id
    if (!reqId) return res.status(400).json({ error: 'reqId is required' })

    const { data: rec, error: recErr } = await supabaseAdmin
      .from('store_requests')
      .select('*')
      .eq('id', reqId)
      .single()
    if (recErr || !rec) return res.status(404).json({ error: 'Request not found', status: 'not_found' })
    if (rec.status !== 'pending') return res.status(200).json({ ok: true, status: rec.status })

    const approverName = body.approverName || body.approver_name || callerProfile.full_name || 'Manager'
    const { error: updErr } = await supabaseAdmin
      .from('store_requests')
      .update({
        status: 'approved',
        approved_by: callerProfile.id,
        approved_by_name: approverName,
        resolved_at: new Date().toISOString(),
      })
      .eq('id', reqId)
      .eq('status', 'pending')
    if (updErr) return res.status(400).json({ error: updErr.message })

    if (rec.inventory_id) {
      const { data: inv } = await supabaseAdmin
        .from('inventory')
        .select('current_stock')
        .eq('id', rec.inventory_id)
        .single()
      const current = Number(inv?.current_stock || 0)
      await supabaseAdmin
        .from('inventory')
        .update({ current_stock: current - Number(rec.quantity || 0) })
        .eq('id', rec.inventory_id)
    }

    return res.status(200).json({ ok: true, status: 'approved' })
  }

  // Action: reject store request
  if (body.action === 'reject_store_request') {
    if (!['owner', 'general_manager', 'manager', 'admin', 'supervisor'].includes(callerProfile.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    const reqId = body.reqId || body.req_id
    if (!reqId) return res.status(400).json({ error: 'reqId is required' })
    const reason = body.reason || 'Rejected'
    const approverName = body.approverName || body.approver_name || callerProfile.full_name || 'Manager'
    const { error } = await supabaseAdmin
      .from('store_requests')
      .update({
        status: 'rejected',
        approved_by: callerProfile.id,
        approved_by_name: approverName,
        reject_reason: reason,
        resolved_at: new Date().toISOString(),
      })
      .eq('id', reqId)
      .eq('status', 'pending')
    if (error) return res.status(400).json({ error: error.message })
    return res.status(200).json({ ok: true, status: 'rejected' })
  }

  // Default action: upload menu item image
  const { menuItemId, dataUrl } = body
  if (!menuItemId || !dataUrl) {
    return res.status(400).json({ error: 'menuItemId and dataUrl are required' })
  }

  const parsed = parseDataUrl(dataUrl)
  if (!parsed) return res.status(400).json({ error: 'Invalid dataUrl' })
  const ext = extFromMime(parsed.mime)

  let file
  try {
    file = Buffer.from(parsed.base64, 'base64')
  } catch {
    return res.status(400).json({ error: 'Invalid base64 payload' })
  }

  const bucket = 'menu-items'
  try {
    const { data: existing } = await supabaseAdmin.storage.getBucket(bucket)
    if (!existing) {
      await supabaseAdmin.storage.createBucket(bucket, { public: true })
    }
  } catch {
    // bucket might already exist; ignore
  }

  const path = `${menuItemId}.${ext}`

  const { error: uploadError } = await supabaseAdmin.storage.from(bucket).upload(path, file, {
    upsert: true,
    contentType: parsed.mime,
    cacheControl: '3600',
  })
  if (uploadError) return res.status(400).json({ error: uploadError.message })

  const { data: pub } = supabaseAdmin.storage.from(bucket).getPublicUrl(path)
  const imageUrl = `${pub.publicUrl}?v=${Date.now()}`

  const { error: updateError } = await supabaseAdmin
    .from('menu_items')
    .update({ image_url: imageUrl })
    .eq('id', menuItemId)

  if (updateError) return res.status(400).json({ error: updateError.message })

  return res.status(200).json({ ok: true, imageUrl })
}

