import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Plus } from 'lucide-react'
import { Badge, Button, Card, Loading, Notice, Page, Section } from '@/components/ui'
import { api } from '@/lib/api'
import { MEETING_STATUS, when } from '@/lib/meetings'
import { useMe } from '@/lib/session'
import type { Meetings as Data, Position } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

export default function Meetings() {
  const { data, error, reload } = useApi('meetings')
  if (!data) return <Page title="會議" back={false}>{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Page>

  const current = data.rows.filter((m) => m.status !== 'final').reverse()
  const past = data.rows.filter((m) => m.status === 'final')
  return (
    <Page title="會議" back={false}>
      <div className="flex flex-col gap-8">
        {data.offices.map((o) => (
          <AcceptOffice key={o.position} {...o} onDone={reload} />
        ))}
        {data.canCreate && (
          <Link to="/meetings/new" className="flex h-11 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground active:scale-[0.98]">
            <Plus className="size-4" aria-hidden /> 建立會議
          </Link>
        )}
        <Section title="目前的會議">
          {current.length ? <MeetingList rows={current} /> : <p className="text-sm text-muted-foreground">目前沒有排定的會議。</p>}
        </Section>
        <Section title="會議紀錄">
          {past.length ? <MeetingList rows={past} /> : <p className="text-sm text-muted-foreground">定稿後的會議紀錄會公開在這裡。</p>}
        </Section>
      </div>
    </Page>
  )
}

function MeetingList({ rows }: { rows: Data['rows'] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {rows.map((m) => (
        <li key={m.id}>
          <Link to={`/meetings/${m.id}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{m.title}</span>
              <span className="block text-sm text-muted-foreground">
                {m.status === 'final' ? m.date.replaceAll('-', '/') : when(m)}・{m.place}
              </span>
            </span>
            {m.status !== 'final' && <Badge tone={m.needsMe ? 'danger' : MEETING_STATUS[m.status].tone}>{m.needsMe ? '待你審核' : MEETING_STATUS[m.status].label}</Badge>}
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** 新任委員就任：按下後前一任的權限同時移除 */
export function AcceptOffice({ meetingId, position, onDone }: { meetingId: string; position: Position; onDone: () => Promise<void> }) {
  const { setMe } = useMe()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function accept() {
    if (!confirm(`確定就任${position}？前一任的權限會同時移除。`)) return
    setBusy(true)
    setError('')
    try {
      setMe(await api('acceptPosition', { id: meetingId, position }))
    } catch (err) {
      setError(errorText(err))
    }
    await onDone()
    setBusy(false)
  }

  return (
    <Card className="flex flex-col gap-3">
      <p className="font-medium">你已當選{position}</p>
      <p className="text-sm text-muted-foreground">就任後就能使用{position}的功能。</p>
      {error && <Notice tone="error">{error}</Notice>}
      <Button variant="primary" loading={busy} onClick={accept}>
        就任{position}
      </Button>
    </Card>
  )
}
