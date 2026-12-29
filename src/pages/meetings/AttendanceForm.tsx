import { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { groupAttendance } from '@/lib/meetings'
import { UNITS, type Meeting } from '@/lib/types'
import { errorText } from '@/lib/useApi'

type Change = { unit?: string; userId?: string; present: boolean; proxyBy?: string }

/** 紀錄人代為登記出席，給沒帶手機或不會操作的住戶。點了立刻顯示，依序在背景儲存，可以連續點下一戶 */
export function AttendanceForm({ meeting, onFailed }: { meeting: Meeting; onFailed: () => Promise<void> }) {
  const [saving, setSaving] = useState<Record<string, Change>>({})
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())

  function save(key: string, change: Change) {
    setSaving((s) => ({ ...s, [key]: change }))
    setError('')
    queue.current = queue.current.then(async () => {
      try {
        await api('setAttendance', { id: meeting.id, ...change })
      } catch (err) {
        setError(`${change.unit ?? meeting.people.find((p) => p.userId === key)?.name ?? ''} 沒有儲存：${errorText(err)}`)
        await onFailed()
      }
      // 儲存期間又改了同一戶時，保留後來選的
      setSaving(({ [key]: current, ...rest }) => (current && current !== change ? { ...rest, [key]: current } : rest))
    })
  }

  const present = groupAttendance(meeting.attendance).map((a) => a.unit)
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="divide-y rounded-xl border bg-card">
        {meeting.type === 'general'
          ? UNITS.map((unit) => {
              const a = meeting.attendance.find((x) => x.unit === unit)
              const change = saving[unit]
              const value = change ? (change.present ? change.proxyBy || 'self' : '') : !a ? '' : a.proxyBy || 'self'
              return (
                <li key={unit} className="flex min-h-13 items-center gap-3 px-3">
                  <span className="flex-1 font-medium tabular-nums">{unit}</span>
                  {change && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                  <select
                    aria-label={`${unit} 出席`}
                    name={`att-${unit}`}
                    value={value}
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
                    checked={saving[p.userId]?.present ?? meeting.attendance.some((a) => a.userId === p.userId)}
                    onChange={(e) => save(p.userId, { userId: p.userId, present: e.target.checked })}
                    className="size-5 accent-[var(--primary)]"
                  />
                  <span className="flex-1">
                    {p.unit} {p.name}
                  </span>
                  {saving[p.userId] && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                </label>
              </li>
            ))}
      </ul>
    </div>
  )
}
