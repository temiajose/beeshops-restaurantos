import { useState, useEffect } from 'react'
import { Package, Smartphone, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import type { Stats } from './types'

interface Props {
  stats: Stats
  peakHour: string | null
  onNavigateLowStock: () => void
}

const inp =
  'w-full bg-plum-800 border border-plum-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-brand-500'

/** Owner dashboard toolbar: low-stock shortcut, peak hour and bank transfer accounts. */
export default function OwnerToolbar({ stats, peakHour, onNavigateLowStock }: Props) {
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {stats.lowStock > 0 && (
          <button
            onClick={onNavigateLowStock}
            className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 hover:bg-red-500/20 transition-colors"
          >
            <Package size={13} /> {stats.lowStock} Low Stock
          </button>
        )}

        {peakHour && (
          <div className="bg-brand-500/10 border border-brand-500/20 rounded-xl px-4 py-2">
            <p className="text-brand-400 text-xs">Peak Hour</p>
            <p className="text-white font-bold text-sm">{peakHour}</p>
          </div>
        )}
      </div>

      <BankAccountsManager />
    </>
  )
}

interface BankAccount {
  id: string
  bank_name: string
  account_number: string
  account_name: string
  is_active: boolean
}

function BankAccountsManager() {
  const [banks, setBanks] = useState<BankAccount[]>([])
  const [expanded, setExpanded] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [saving, setSaving] = useState(false)
  const [newBank, setNewBank] = useState({ bank_name: '', account_number: '', account_name: '' })

  useEffect(() => {
    supabase
      .from('bank_accounts')
      .select('id, bank_name, account_number, account_name, is_active')
      .eq('is_active', true)
      .order('created_at')
      .then(({ data }) => {
        if (data) setBanks(data as BankAccount[])
      })
  }, [])

  const addBank = async () => {
    if (!newBank.bank_name || !newBank.account_number || !newBank.account_name) return
    setSaving(true)
    const { data } = await supabase
      .from('bank_accounts')
      .insert({
        bank_name: newBank.bank_name,
        account_number: newBank.account_number,
        account_name: newBank.account_name,
        is_active: true,
      })
      .select('id, bank_name, account_number, account_name, is_active')
      .single()
    if (data) setBanks((prev) => [...prev, data as BankAccount])
    setNewBank({ bank_name: '', account_number: '', account_name: '' })
    setShowAdd(false)
    setSaving(false)
  }

  const removeBank = async (id: string) => {
    await supabase.from('bank_accounts').update({ is_active: false }).eq('id', id)
    setBanks((prev) => prev.filter((b) => b.id !== id))
  }

  return (
    <div className="bg-plum-900 border border-plum-800 rounded-2xl mb-4 overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-plum-800/50 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <Smartphone size={15} className="text-brand-400" />
          <span className="text-white font-semibold text-sm">Bank Transfer Accounts</span>
          <span className="text-gray-500 text-xs">
            · {banks.length} account{banks.length !== 1 ? 's' : ''}
          </span>
        </div>
        <span
          className={`text-gray-500 text-xs transition-transform ${expanded ? 'rotate-180' : ''}`}
        >
          ▼
        </span>
      </button>
      {expanded && (
        <div className="px-4 py-3 space-y-2 border-t border-plum-800">
          <div className="flex items-center justify-between mb-1">
            <p className="text-gray-500 text-xs">
              Waitrons choose which bank to display during transfer payment.
            </p>
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="flex items-center gap-1 text-brand-400 hover:text-brand-300 text-xs font-medium shrink-0 ml-2"
            >
              <Plus size={13} /> Add
            </button>
          </div>
          {banks.length === 0 && !showAdd && (
            <p className="text-gray-600 text-xs italic">No bank accounts added yet.</p>
          )}
          {banks.map((bank) => (
            <div
              key={bank.id}
              className="bg-plum-800 rounded-xl p-3 flex items-start justify-between gap-2"
            >
              <div>
                <p className="text-white text-sm font-semibold">{bank.bank_name}</p>
                <p className="text-brand-400 font-mono text-sm">{bank.account_number}</p>
                <p className="text-gray-400 text-xs">{bank.account_name}</p>
              </div>
              <button
                onClick={() => removeBank(bank.id)}
                className="text-gray-500 hover:text-red-400 transition-colors mt-1"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {showAdd && (
            <div className="bg-plum-800 rounded-xl p-3 space-y-2 border border-brand-500/30">
              <p className="text-brand-400 text-xs font-medium">New Bank Account</p>
              <input
                value={newBank.bank_name}
                onChange={(e) => setNewBank((p) => ({ ...p, bank_name: e.target.value }))}
                placeholder="Bank name (e.g. Moniepoint)"
                className={inp}
              />
              <input
                value={newBank.account_number}
                onChange={(e) => setNewBank((p) => ({ ...p, account_number: e.target.value }))}
                placeholder="Account number"
                className={inp}
              />
              <input
                value={newBank.account_name}
                onChange={(e) => setNewBank((p) => ({ ...p, account_name: e.target.value }))}
                placeholder="Account name"
                className={inp}
              />
              <div className="flex gap-2">
                <button
                  onClick={addBank}
                  disabled={saving}
                  className="flex-1 bg-brand-500 hover:bg-brand-400 disabled:bg-plum-700 text-black text-sm font-bold py-2 rounded-xl"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  onClick={() => setShowAdd(false)}
                  className="flex-1 bg-plum-700 text-white text-sm py-2 rounded-xl"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
