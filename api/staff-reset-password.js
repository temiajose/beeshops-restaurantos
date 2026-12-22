import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.VITE_SUPABASE_URL
const anonKey = process.env.VITE_SUPABASE_ANON_KEY
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

const supabaseAdmin =
  supabaseUrl && serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null
const supabaseAuth = supabaseUrl && anonKey ? createClient(supabaseUrl, anonKey) : null

const PROFILE_FIELDS = [
  'full_name',
  'email',
  'phone',
  'role',
  'pin',
  'hire_date',
  'emergency_contact',
  'notes',
  'is_active',
]

const MANAGER_ROLES = ['owner', 'general_manager', 'manager']

// Same PBKDF2 format the client writes (see src/lib/pinHash.ts) so the
// login fallback can verify it until the PIN is migrated to bcrypt.
function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto
    .pbkdf2Sync(pin, Buffer.from(salt, 'hex'), 100_000, 32, 'sha256')
    .toString('hex')
  return `pbkdf2:100000:${salt}:${hash}`
}

/**
 * Staff administration for the Back Office.
 *
 * Email/password sessions are verified with their Supabase JWT. PIN sessions
 * have no JWT, so they authenticate with the internal API secret the same way
 * the other client-triggered endpoints do.
 *
 * Served at /api/staff-reset-password and, via vercel.json rewrite, at
 * /api/admin/staff (keeps the project under the Hobby function limit).
 */
async function authorize(req) {
  const internalSecret = req.headers['x-internal-secret']
  if (internalSecret && internalSecret === process.env.INTERNAL_API_SECRET) {
    return { ok: true }
  }

  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
  if (!token || !supabaseAuth) return { ok: false, status: 401, error: 'Unauthorized' }

  const { data: authData, error: authError } = await supabaseAuth.auth.getUser(token)
  if (authError || !authData?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session' }
  }

  const { data: callerProfile, error: callerError } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', authData.user.id)
    .single()

  if (callerError || !callerProfile) {
    return { ok: false, status: 403, error: 'Unable to verify caller permissions' }
  }
  if (!MANAGER_ROLES.includes(callerProfile.role)) {
    return {
      ok: false,
      status: 403,
      error: 'Only owners, general managers and managers can edit staff',
    }
  }
  return { ok: true }
}

function sanitizeProfile(input) {
  const profile = {}
  for (const field of PROFILE_FIELDS) {
    if (input[field] !== undefined) profile[field] = input[field]
  }
  if (typeof profile.pin === 'string' && profile.pin) {
    if (!/^\d{4}$/.test(profile.pin)) throw new Error('PIN must be exactly 4 digits')
    // Never store a PIN in the clear: the login RPC only verifies bcrypt and
    // the client fallback verifies pbkdf2, so a plaintext PIN can never log in.
    profile.pin = hashPin(profile.pin)
  }
  if (profile.full_name !== undefined && !String(profile.full_name).trim()) {
    throw new Error('Full name is required')
  }
  if (profile.role !== undefined && !String(profile.role).trim()) {
    throw new Error('Role is required')
  }
  return profile
}

async function resetPassword(res, { id, password }) {
  if (!id || !password) return res.status(400).json({ error: 'id and password are required' })
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' })
  }
  const { data: target, error: targetError } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name')
    .eq('id', id)
    .single()
  if (targetError || !target) return res.status(404).json({ error: 'Staff profile not found' })
  if (!target.email) {
    return res.status(400).json({ error: 'This staff member does not have an email login account' })
  }
  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { password })
  if (error) throw error
  return res
    .status(200)
    .json({ ok: true, message: `Password updated for ${target.full_name || target.email}` })
}

export default async function handler(req, res) {
  if (!supabaseAdmin) return res.status(500).json({ error: 'Server not configured' })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const auth = await authorize(req)
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error })

  const body = req.body || {}
  const action = body.action

  try {
    // Backwards-compatible payload of the original endpoint.
    if (!action && body.staffId && body.newPassword) {
      return await resetPassword(res, { id: body.staffId, password: body.newPassword })
    }

    if (action === 'save') {
      const input = body.profile || {}
      const profile = sanitizeProfile(input)
      const id = input.id || crypto.randomUUID()

      // Upsert keeps the old behaviour for office staff, whose auth account
      // may exist before their profile row does.
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .upsert({ id, ...profile })
        .select('id')
        .single()
      if (error) throw error
      return res.status(200).json({ ok: true, id: data.id })
    }

    if (action === 'toggle_active') {
      const { id, is_active } = body
      if (!id || typeof is_active !== 'boolean') {
        return res.status(400).json({ error: 'id and is_active are required' })
      }
      const { error } = await supabaseAdmin.from('profiles').update({ is_active }).eq('id', id)
      if (error) throw error
      return res.status(200).json({ ok: true })
    }

    if (action === 'reset_password') {
      return await resetPassword(res, { id: body.id, password: body.password })
    }

    if (action === 'save_role') {
      const roles = body.roles
      if (!Array.isArray(roles)) return res.status(400).json({ error: 'roles must be an array' })
      const { error } = await supabaseAdmin.from('settings').upsert(
        {
          id: 'staff_roles_custom',
          value: JSON.stringify(roles),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      if (error) throw error
      return res.status(200).json({ ok: true })
    }

    return res.status(400).json({ error: 'Unknown action' })
  } catch (err) {
    return res.status(400).json({ error: err?.message || String(err) })
  }
}
