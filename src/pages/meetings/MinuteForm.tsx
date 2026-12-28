import { useState, type FormEvent } from 'react'
import { Button, Field, Notice, Select, TextArea } from '@/components/ui'
import { api } from '@/lib/api'
import { digits } from '@/lib/finance'
import { POSITIONS, type Meeting, type Minute, type Position } from '@/lib/types'
import { errorText } from '@/lib/useApi'

const VOTE_SECTIONS = ['議題決議', '臨時動議']

/** 新增或修改一條紀錄；rotation 為 true 時是「管委會輪替」項目 */
export function MinuteForm({ meeting, minute, section: initial, rotation, onSaved }: { meeting: Meeting; minute?: Minute; section: string; rotation: boolean; onSaved: () => Promise<void> }) {
  const [section, setSection] = useState(minute?.section ?? initial)
  const [group, setGroup] = useState(minute?.group ?? '')
  const [content, setContent] = useState(minute?.content ?? '')
  const [yes, setYes] = useState(minute?.yes?.toString() ?? '')
  const [no, setNo] = useState(minute?.no?.toString() ?? '')
  const [people, setPeople] = useState(() => Object.fromEntries(POSITIONS.map((p) => [p, minute?.rotation.find((r) => r.position === p)?.userId ?? ''])) as Record<Position, string>)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canVote = meeting.type === 'general' && VOTE_SECTIONS.includes(section)
  const groups = [...new Set(meeting.minutes.map((m) => m.group).filter(Boolean))]

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!rotation && !content.trim()) return setError('請填寫內容')
    if (rotation && POSITIONS.some((p) => !people[p])) return setError('請選擇三位新任委員')
    setBusy(true)
    setError('')
    try {
      await api('saveMinute', { id: meeting.id, minuteId: minute?.id, section, group, content, yes: canVote ? yes : '', no: canVote ? no : '', rotation: rotation ? people : undefined })
      await onSaved()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {rotation ? (
        POSITIONS.map((p) => (
          <Select
            key={p}
            label={`新任${p}`}
            name={p}
            placeholder="請選擇"
            value={people[p]}
            onChange={(e) => setPeople((x) => ({ ...x, [p]: e.target.value }))}
            options={meeting.people.map((m) => ({ value: m.userId, label: `${m.unit} ${m.name}` }))}
          />
        ))
      ) : (
        <>
          <Select label="程序" name="section" value={section} onChange={(e) => setSection(e.target.value)} options={meeting.sections} />
          <Field label="分類（選填）" name="group" list="minute-groups" maxLength={40} placeholder="例如：向建商提議事項" value={group} onChange={(e) => setGroup(e.target.value)} />
          <datalist id="minute-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </>
      )}
      <TextArea label={rotation ? '說明（選填）' : '內容'} name="content" maxLength={2000} value={content} onChange={(e) => setContent(e.target.value)} />
      {canVote && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="同意票數" name="yes" inputMode="numeric" maxLength={2} placeholder="沒有表決就留空" value={yes} onChange={(e) => setYes(digits(e.target.value))} />
          <Field label="不同意票數" name="no" inputMode="numeric" maxLength={2} value={no} onChange={(e) => setNo(digits(e.target.value))} />
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>
        儲存
      </Button>
    </form>
  )
}
