import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bike, CalendarDays, MapPin, Pencil, Plus, QrCode, UsersRound, type LucideIcon } from 'lucide-react'
import { Badge, Button, Card, Field, Loading, Notice, Page, Section } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { groupAttendance, MEETING_STATUS, QUORUM, TYPE_LABEL, when } from '@/lib/meetings'
import { cn } from '@/lib/utils'
import { UNITS, type Meeting, type Minute } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'
import { Attachments } from './Attachments'
import { AttendanceForm } from './AttendanceForm'
import { AcceptOffice } from './Meetings'
import { MinuteForm } from './MinuteForm'
import { ProxyForm } from './ProxyForm'

type Panel = { kind: 'attendance' } | { kind: 'proxy' } | { kind: 'return' } | { kind: 'next' } | { kind: 'void' } | { kind: 'minute'; minute?: Minute; section: string; rotation: boolean }

const PANEL_TITLE = { attendance: '登記出席', proxy: '代理出席', return: '退回理由', next: '下次會議時間', void: '刪除會議' }

/** 會議頁：依狀態和身分顯示簽到、紀錄、定稿（推播連結會開到這裡） */
export default function MeetingPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data, error, reload } = useApi('meeting', { id })
  const list = useApi('meetings')
  const [panel, setPanel] = useState<Panel | null>(null)
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const live = data?.status === 'open'

  const waitingPdf = !!data?.pdfPending

  // 進行中時定期更新出席與大家新增的紀錄，剛定稿時等文件產生；畫面在背景時不讀取
  useEffect(() => {
    if (!live && !waitingPdf) return
    const timer = setInterval(() => document.visibilityState === 'visible' && void reload(), waitingPdf ? 10_000 : 20_000)
    return () => clearInterval(timer)
  }, [live, waitingPdf, reload])

  if (!data) return <Page title="會議">{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Page>

  async function run(name: string, work: () => Promise<unknown>) {
    setBusy(name)
    setActionError('')
    try {
      await work() // 回應已附上更新後的會議，不用再讀一次
      setPanel(null)
    } catch (err) {
      setActionError(errorText(err))
      await reload()
    }
    setBusy('')
  }

  const saved = () => setPanel(null)
  const started = data.status !== 'scheduled'
  const canRead = data.status === 'final' || data.can.record || data.approvals.length > 0 || data.minutes.length > 0
  const offices = list.data?.offices.filter((o) => o.meetingId === id) ?? []

  return (
    <Page title={data.title} subtitle={TYPE_LABEL[data.type]}>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <div>
              <Badge tone={MEETING_STATUS[data.status].tone}>{MEETING_STATUS[data.status].label}</Badge>
            </div>
            <Info icon={CalendarDays}>{when(data)}</Info>
            <Info icon={MapPin}>{data.place}</Info>
            {data.recorders.length > 0 && <Info icon={Pencil}>紀錄：{data.recorders.map((r) => r.name).join('、')}</Info>}
            {data.agenda && <p className="border-t pt-3 whitespace-pre-wrap">{data.agenda}</p>}
          </Card>

          {offices.map((o) => (
            <AcceptOffice key={o.position} {...o} onDone={list.reload} />
          ))}
          {data.returned && (
            <Notice tone="error">
              {data.returned.position}退回：{data.returned.reason}
            </Notice>
          )}
          {live && !data.me.checkedIn && <Notice>還沒簽到。請用 LINE 的行動條碼掃描器，掃描會議現場的 QR Code。</Notice>}

          {data.status === 'scheduled' && data.can.manage && (
            <>
              <Button variant="primary" loading={busy === 'start'} disabled={!!busy} onClick={() => confirm('開始後就不能再修改時間和地點，確定開始會議？') && void run('start', () => api('startMeeting', { id }))}>
                開始會議
              </Button>
              <div className="grid grid-cols-2 gap-3">
                <Button disabled={!!busy} onClick={() => navigate(`/meetings/${id}/edit`)}>
                  修改
                </Button>
                <Button variant="danger" loading={busy === 'cancel'} disabled={!!busy} onClick={() => confirm('確定取消會議？會用 LINE 通知原本收到開會通知的人。') && void run('cancel', async () => { await api('cancelMeeting', { id }); navigate('/meetings', { replace: true }) })}>
                  取消會議
                </Button>
              </div>
            </>
          )}
        </div>

        {started && (
          <Section title="出席">
            <div className="flex flex-col gap-3">
              <AttendanceCard meeting={data} />
              {data.can.record && (
                <div className="grid grid-cols-2 gap-3">
                  <Link to={`/meetings/${id}/qr`} className="flex h-11 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground active:scale-[0.98]">
                    <QrCode className="size-4" aria-hidden /> 簽到 QR Code
                  </Link>
                  <Button onClick={() => setPanel({ kind: 'attendance' })}>登記出席</Button>
                </div>
              )}
              {live && data.type === 'general' && data.me.checkedIn && <Button onClick={() => setPanel({ kind: 'proxy' })}>我有代理其他戶</Button>}
            </div>
          </Section>
        )}

        {started && !canRead && <Notice>會議紀錄定稿後會公開在這裡。</Notice>}
        {started &&
          canRead &&
          data.sections.map((s) => (
            <Section key={s} title={s}>
              <div className="flex flex-col gap-3">
                <Minutes rows={data.minutes.filter((m) => m.section === s)} onEdit={(minute) => setPanel({ kind: 'minute', minute, section: s, rotation: minute.kind === 'rotation' })} />
                {data.can.record && (
                  <Button onClick={() => setPanel({ kind: 'minute', section: s, rotation: false })}>
                    <Plus className="size-4" aria-hidden /> 新增{s}
                  </Button>
                )}
                {data.can.record && s === '議題決議' && !data.minutes.some((m) => m.kind === 'rotation') && (
                  <Button variant="ghost" onClick={() => setPanel({ kind: 'minute', section: s, rotation: true })}>
                    <UsersRound className="size-4" aria-hidden /> 加入管委會輪替
                  </Button>
                )}
                {live && s === '議題決議' && (data.lottery === 'open' || (data.can.manage && !data.lottery)) && (
                  <Link to="/parking" className="flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium text-primary hover:bg-muted">
                    <Bike className="size-4" aria-hidden /> {data.lottery ? '機車格抽籤進行中，前往抽籤' : '進行機車格抽籤'}
                  </Link>
                )}
              </div>
            </Section>
          ))}

        {started && canRead && data.type === 'general' && (
          <Section title="下次會議時間">
            <div className="flex items-center justify-between gap-3">
              <p className={data.nextMeeting ? '' : 'text-muted-foreground'}>{data.nextMeeting || '另行通知'}</p>
              {data.can.record && <Button onClick={() => setPanel({ kind: 'next' })}>修改</Button>}
            </div>
          </Section>
        )}

        {started && <Attachments meeting={data} />}

        {data.approvals.length > 0 && (
          <Section title="定稿審核">
            <ul className="divide-y rounded-xl border bg-card">
              {data.approvals.map((a) => (
                <li key={a.position} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span>
                    {a.position} {a.name}
                  </span>
                  <Badge tone={a.decision ? 'primary' : 'muted'}>{a.decision ? '已通過' : '待審核'}</Badge>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {actionError && <Notice tone="error">{actionError}</Notice>}

        {data.can.decide && (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="danger" disabled={!!busy} onClick={() => setPanel({ kind: 'return' })}>
              退回
            </Button>
            <Button variant="primary" loading={busy === 'approve'} disabled={!!busy} onClick={() => confirm('確定通過這份會議紀錄？') && void run('approve', () => api('decideMeeting', { id, approve: true, reason: '' }))}>
              通過
            </Button>
          </div>
        )}

        {live && data.can.manage && (
          <div className="flex flex-col gap-3">
            <Button variant="primary" loading={busy === 'submit'} disabled={!!busy} onClick={() => confirm('送出後就不能修改紀錄，除非有委員退回。確定送出？') && void run('submit', () => api('submitMeeting', { id }))}>
              會議結束，送出審核
            </Button>
            <Button variant="ghost" onClick={() => navigate(`/meetings/${id}/edit`)}>
              更換紀錄人
            </Button>
          </div>
        )}
        {data.can.rebuild && !data.hasPdf && (
          <Button loading={busy === 'doc'} onClick={() => run('doc', () => api('rebuildMeetingDoc', { id }))}>
            重新產生會議紀錄文件
          </Button>
        )}
        {data.can.void && (
          <Button variant="ghost" className="text-destructive" onClick={() => setPanel({ kind: 'void' })}>
            刪除這場會議（系統管理員）
          </Button>
        )}
      </div>

      <Sheet open={!!panel} onClose={() => setPanel(null)} title={!panel ? '' : panel.kind === 'minute' ? (panel.rotation ? '管委會輪替' : panel.minute ? '修改紀錄' : '新增紀錄') : PANEL_TITLE[panel.kind]}>
        {panel?.kind === 'attendance' && <AttendanceForm meeting={data} onFailed={reload} />}
        {panel?.kind === 'proxy' && <ProxyForm meeting={data} onSaved={saved} />}
        {panel?.kind === 'minute' && (
          <>
            <MinuteForm meeting={data} minute={panel.minute} section={panel.section} rotation={panel.rotation} onSaved={saved} />
            {panel.minute && (
              <Button variant="ghost" className="mt-2 w-full text-destructive" loading={busy === 'delete'} onClick={() => confirm('確定刪除這一條？') && void run('delete', () => api('deleteMinute', { id, minuteId: panel.minute!.id }))}>
                刪除這一條
              </Button>
            )}
          </>
        )}
        {panel?.kind === 'return' && <TextForm label="委員和紀錄人會看到這段說明" button="確定退回" danger busy={busy === 'return'} onSubmit={(reason) => run('return', () => api('decideMeeting', { id, approve: false, reason }))} />}
        {panel?.kind === 'next' && <TextForm label="例如：117 年 6 月，留空表示另行通知" button="儲存" initial={data.nextMeeting} optional busy={busy === 'next'} onSubmit={(text) => run('next', () => api('setNextMeeting', { id, text }))} />}
        {panel?.kind === 'void' && (
          <>
            <p className="mb-4">用來清除測試會議。會議和當場的抽籤結果都會隱藏，不會通知住戶。</p>
            <TextForm label="理由" button="確定刪除" danger busy={busy === 'void'} onSubmit={(reason) => run('void', async () => { await api('adminVoidMeeting', { id, reason }); navigate('/meetings', { replace: true }) })} />
          </>
        )}
        {panel && actionError && (
          <div className="mt-3">
            <Notice tone="error">{actionError}</Notice>
          </div>
        )}
      </Sheet>
    </Page>
  )
}

function Info({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2.5">
      <Icon className="size-4.5 shrink-0 text-muted-foreground" aria-hidden /> <span>{children}</span>
    </p>
  )
}

function AttendanceCard({ meeting }: { meeting: Meeting }) {
  const rows = groupAttendance(meeting.attendance)
  const count = meeting.attendance.length
  if (meeting.type === 'committee') {
    return <Card>{count ? meeting.attendance.map((a) => `${a.name}（${a.unit}）`).join('、') : <span className="text-muted-foreground">還沒有人簽到</span>}</Card>
  }
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <p>
          <span className="text-3xl font-semibold tabular-nums">{count}</span>／{UNITS.length} 戶
        </p>
        <p className={cn('text-sm', count >= QUORUM ? 'font-medium text-primary' : 'text-muted-foreground')}>{count >= QUORUM ? '已達三分之二' : `三分之二還差 ${QUORUM - count} 戶`}</p>
      </div>
      <div className="relative mt-3 h-2 rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${(count / UNITS.length) * 100}%` }} />
        <div className="absolute -inset-y-1 w-0.5 bg-foreground/40" style={{ left: `${(QUORUM / UNITS.length) * 100}%` }} aria-hidden />
      </div>
      {rows.length > 0 && <p className="mt-3 text-sm">{rows.map((a) => a.unit + (a.proxies.length ? `（代 ${a.proxies.join('、')}）` : '')).join('、')}</p>}
    </Card>
  )
}

function Minutes({ rows, onEdit }: { rows: Minute[]; onEdit: (m: Minute) => void }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">沒有紀錄。</p>
  return (
    <>
      {[...new Set(rows.map((m) => m.group))].map((group) => (
        <div key={group} className="flex flex-col gap-2">
          {group && <h3 className="text-sm font-medium text-muted-foreground">{group}</h3>}
          {rows
            .filter((m) => m.group === group)
            .map((m) => (
              <Card key={m.id}>
                {m.kind === 'rotation' && (
                  <div className="mb-2">
                    <p className="font-medium">管委會輪替</p>
                    {m.rotation.map((r) => (
                      <p key={r.position}>
                        {r.position}：{r.name}（{r.unit}）
                      </p>
                    ))}
                  </div>
                )}
                {m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>}
                {(m.yes !== null || m.no !== null) && (
                  <p className="mt-2 text-sm font-medium tabular-nums">
                    同意 {m.yes ?? 0} 票、不同意 {m.no ?? 0} 票
                  </p>
                )}
                <div className="mt-1 flex min-h-8 items-center justify-between text-sm text-muted-foreground">
                  <span>{m.author} 紀錄</span>
                  {m.canEdit && (
                    <button onClick={() => onEdit(m)} className="-mr-2 h-9 px-2 font-medium text-primary">
                      修改
                    </button>
                  )}
                </div>
              </Card>
            ))}
        </div>
      ))}
    </>
  )
}

function TextForm({ label, button, initial = '', optional, danger, busy, onSubmit }: { label: string; button: string; initial?: string; optional?: boolean; danger?: boolean; busy: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState(initial)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (optional || text.trim()) onSubmit(text)
      }}
    >
      <Field label={label} name="text" maxLength={optional ? 100 : 200} value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" variant={danger ? 'danger' : 'primary'} className="mt-4 w-full" disabled={!optional && !text.trim()} loading={busy}>
        {button}
      </Button>
    </form>
  )
}
