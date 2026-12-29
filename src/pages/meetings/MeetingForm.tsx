import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Field, Loading, Notice, Page, Select, TextArea } from '@/components/ui'
import { api } from '@/lib/api'
import { today } from '@/lib/finance'
import { TYPE_LABEL } from '@/lib/meetings'
import type { Meeting, MeetingType, Person } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

export function NewMeeting() {
  const { data, error } = useApi('meetingPeople')
  return (
    <Page title="建立會議" subtitle="建立後會立即用 LINE 通知。社區大會通知所有住戶，內部會議只通知委員和紀錄人。">
      {data ? <Form people={data} /> : error ? <Notice tone="error">{error}</Notice> : <Loading />}
    </Page>
  )
}

export function EditMeeting() {
  const { id = '' } = useParams()
  const { data, error } = useApi('meeting', { id }, { fresh: true })
  return (
    <Page title="修改會議" subtitle={data?.title}>
      {!data ? error ? <Notice tone="error">{error}</Notice> : <Loading /> : data.can.manage ? <Form people={data.people} meeting={data} /> : <Notice>這場會議已經不能修改。</Notice>}
    </Page>
  )
}

function Form({ people, meeting }: { people: Person[]; meeting?: Meeting }) {
  const navigate = useNavigate()
  const [requestId] = useState(() => crypto.randomUUID())
  const [type, setType] = useState<MeetingType>(meeting?.type ?? 'general')
  const [form, setForm] = useState({ date: meeting?.date ?? '', time: meeting?.time ?? '19:30', place: meeting?.place ?? '', agenda: meeting?.agenda ?? '' })
  const [recorders, setRecorders] = useState(() => meeting?.recorders.map((r) => r.userId) ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const started = meeting?.status === 'open'
  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((x) => ({ ...x, [k]: '' }))
  }
  const daysLeft = form.date ? Math.round((Date.parse(form.date) - Date.parse(today())) / 864e5) : null
  const shortNotice = type === 'general' && !started && daysLeft !== null && daysLeft >= 0 && daysLeft < 10

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.date || (form.date < today() && form.date !== meeting?.date)) next.date = '請選擇今天或之後的日期'
    if (!form.time) next.time = '請選擇時間'
    if (!form.place.trim()) next.place = '請填寫會議地點'
    setErrors(started ? {} : next)
    setServerError('')
    if (!started && Object.keys(next).length) return
    setBusy(true)
    try {
      if (meeting) {
        await api('updateMeeting', { id: meeting.id, ...form, recorders })
        navigate(-1)
      } else {
        const { id } = await api('createMeeting', { requestId, type, ...form, recorders })
        navigate(`/meetings/${id}`, { replace: true })
      }
    } catch (err) {
      setServerError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {!meeting && (
        <Select label="會議類型" name="type" value={type} onChange={(e) => setType(e.target.value as MeetingType)} options={Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
      )}
      {!started && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="日期" name="date" type="date" min={today()} value={form.date} onChange={(e) => set('date', e.target.value)} error={errors.date} />
            <Field label="時間" name="time" type="time" value={form.time} onChange={(e) => set('time', e.target.value)} error={errors.time} />
          </div>
          {shortNotice && <Notice>社區大會依法要在 10 天前通知，這個日期不到 10 天。只有緊急的臨時會可以縮短。</Notice>}
          <Field label="地點" name="place" maxLength={60} placeholder="例如：一樓大廳" value={form.place} onChange={(e) => set('place', e.target.value)} error={errors.place} />
          <TextArea
            label="開會內容"
            name="agenda"
            maxLength={1000}
            value={form.agenda}
            onChange={(e) => set('agenda', e.target.value)}
            hint={type === 'general' ? '住戶會在會議頁看到。要改選委員時，必須先寫在這裡，不能用臨時動議提出。' : '委員會在會議頁看到。'}
          />
        </>
      )}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">紀錄人（可複選）</legend>
        <div className="max-h-72 divide-y overflow-y-auto rounded-lg border bg-card">
          {people.map((p) => (
            <label key={p.userId} className="flex min-h-12 items-center gap-3 px-3">
              <input
                type="checkbox"
                checked={recorders.includes(p.userId)}
                onChange={() => setRecorders((r) => (r.includes(p.userId) ? r.filter((x) => x !== p.userId) : [...r, p.userId]))}
                className="size-5 accent-[var(--primary)]"
              />
              {p.unit} {p.name}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">紀錄人可以寫紀錄、代住戶簽到。主委不用勾選就有權限。</p>
      </fieldset>
      {serverError && <Notice tone="error">{serverError}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>
        {meeting ? '儲存' : '建立並通知'}
      </Button>
    </form>
  )
}
