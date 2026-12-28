import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { groupAttendance } from '@/lib/meetings'
import { UNITS, type Meeting } from '@/lib/types'
import { errorText } from '@/lib/useApi'

/** 紀錄人代為登記出席，給沒帶手機或不會操作的住戶 */
export function AttendanceForm({ meeting, onChanged }: { meeting: Meeting; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function save(key: string, p: { unit?: string; userId?: string; present: boolean; proxyBy?: string }) {
    setBusy(key)
    setError('')
    try {
      await api('setAttendance', { id: meeting.id, ...p })
    } catch (err) {
      setError(errorText(err))
    }
    await onChanged()
    setBusy('')
  }

  const present = groupAttendance(meeting.attendance).map((a) => a.unit)
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="divide-y rounded-xl border bg-card">
        {meeting.type === 'general'
          ? UNITS.map((unit) => {
              const a = meeting.attendance.find((x) => x.unit === unit)
              const value = !a ? '' : a.proxyBy || 'self'
              return (
                <li key={unit} className="flex min-h-13 items-center gap-3 px-3">
                  <span className="flex-1 font-medium tabular-nums">{unit}</span>
                  {busy === unit && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                  <select
                    aria-label={`${unit} 出席`}
                    name={`att-${unit}`}
                    value={value}
                    disabled={!!busy}
                    onChange={(e) => save(unit, { unit, present: !!e.target.value, proxyBy: e.target.value === 'self' ? '' : e.target.value })}
                    className="h-10 rounded-lg border bg-background px-2 text-base"
                  >
                    <option value="">未出席</option>
                    <option value="self">親自出席</option>
                    {present
                      .filter((u) => u !== unit)
                      .map((u) => (
                        <option key={u} value={u}>
                          由 {u} 代理
                        </option>
                      ))}
                  </select>
                </li>
              )
            })
          : meeting.people.map((p) => (
              <li key={p.userId}>
                <label className="flex min-h-13 items-center gap-3 px-3">
                  <input
                    type="checkbox"
                    disabled={!!busy}
                    checked={meeting.attendance.some((a) => a.userId === p.userId)}
                    onChange={(e) => save(p.userId, { userId: p.userId, present: e.target.checked })}
                    className="size-5 accent-[var(--primary)]"
                  />
                  {p.unit} {p.name}
                </label>
              </li>
            ))}
      </ul>
    </div>
  )
}
