import { useState } from 'react'
import { Button, Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { UNITS, type Meeting } from '@/lib/types'
import { errorText } from '@/lib/useApi'

/** 登記自己代理哪些戶；已經出席或被別人代理的戶不能選 */
export function ProxyForm({ meeting, onSaved }: { meeting: Meeting; onSaved: () => void | Promise<void> }) {
  const mine = meeting.me.unit
  const [units, setUnits] = useState(() => meeting.attendance.filter((a) => a.proxyBy === mine).map((a) => a.unit))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const taken = meeting.attendance.filter((a) => a.proxyBy !== mine).map((a) => a.unit)

  async function save() {
    setBusy(true)
    setError('')
    try {
      await api('setProxies', { id: meeting.id, units })
      await onSaved()
    } catch (err) {
      setError(errorText(err))
    }
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <p>你有代理其他戶出席嗎？請把委託書交給紀錄人保存。</p>
      <div className="grid grid-cols-3 gap-2">
        {UNITS.filter((u) => u !== mine).map((u) => (
          <button
            key={u}
            type="button"
            aria-pressed={units.includes(u)}
            disabled={taken.includes(u)}
            onClick={() => setUnits((x) => (x.includes(u) ? x.filter((v) => v !== u) : [...x, u]))}
            className={cn('h-12 rounded-lg border bg-card font-medium tabular-nums disabled:opacity-40', units.includes(u) && 'border-primary bg-secondary text-primary')}
          >
            {u}
          </button>
        ))}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <Button variant="primary" loading={busy} onClick={save}>
        {units.length ? `確定代理 ${units.length} 戶` : '儲存為沒有代理'}
      </Button>
    </div>
  )
}
