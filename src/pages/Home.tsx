import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { Bike, Building2, ChevronRight, CircleCheck, ClipboardList, ContactRound, DoorOpen, HandCoins, KeyRound, ReceiptText, Users, UserCog, UsersRound, type LucideIcon } from 'lucide-react'
import { EntryList } from '@/components/EntryList'
import { LinkRow } from '@/components/LinkRow'
import { ViewSwitch } from '@/components/ViewSwitch'
import { Badge, Card, Loading, Notice, Section } from '@/components/ui'
import { api, usingMockBackend } from '@/lib/api'
import { money } from '@/lib/finance'
import { when } from '@/lib/meetings'
import { canManageHouseholds, isCommittee, loadView, saveView, type View } from '@/lib/roles'
import { useMe } from '@/lib/session'
import { RELATION_LABEL, type FinanceHome, type Me, type Meetings, type Parking } from '@/lib/types'
import { useApi } from '@/lib/useApi'

const EASE = [0.22, 1, 0.36, 1] as const

function greeting(hour: number) {
  if (hour < 5) return '夜深了'
  if (hour < 11) return '早安'
  if (hour < 14) return '午安'
  if (hour < 18) return '下午好'
  return '晚安'
}

export default function Home() {
  const { me, liff } = useMe()
  const reduce = useReducedMotion()
  const [view, setView] = useState<View>(() => loadView(me))
  const [hello] = useState(() => greeting(new Date().getHours()))
  const finance = useApi('financeHome')
  const meetings = useApi('meetings')
  const parking = useApi('parking', { id: '' })
  const member = me.member!

  function changeView(next: View) {
    setView(next)
    saveView(next)
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pt-8 pb-28">
      <header>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <p className="text-sm font-medium text-primary">樂澤居</p>
          {isCommittee(me) && <ViewSwitch value={view} onChange={changeView} />}
        </div>
        <h1 className="mt-4 text-2xl font-semibold leading-tight text-balance">
          {hello}，{member.name}
        </h1>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge tone="primary">
            {member.unit}・{member.isHead ? '戶長' : RELATION_LABEL[member.relation]}
          </Badge>
          {me.positions.map((p) => (
            <Badge key={p} tone="accent">
              {p}
            </Badge>
          ))}
          {(liff.mock || usingMockBackend) && (
            <Badge>
              開發模式{liff.mock ? '・測試帳號' : ''}
              {usingMockBackend ? '・模擬資料' : ''}
            </Badge>
          )}
        </div>
      </header>

      <motion.div
        key={view}
        className="mt-8 flex flex-col gap-8"
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE }}
      >
        {(finance.error || meetings.error || parking.error) && <Notice tone="error">{finance.error || meetings.error || parking.error}</Notice>}
        {view === 'committee' ? <CommitteeHome me={me} home={finance.data} meetings={meetings.data} parking={parking.data} /> : <ResidentHome me={me} home={finance.data} meetings={meetings.data} parking={parking.data} />}
      </motion.div>
    </div>
  )
}

function NothingToDo() {
  return (
    <Card className="flex items-center gap-3">
      <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden />
      <p className="text-sm">目前沒有需要處理的事。</p>
    </Card>
  )
}

function QuickAction({ to, label, icon: Icon, soon, value }: { to: string; label: string; icon: LucideIcon; soon?: boolean; value?: string }) {
  return (
    <Link to={to} className="flex min-h-24 flex-col justify-between gap-2 rounded-xl border bg-card p-3.5 transition-transform active:scale-[0.98]">
      <span className="flex items-start justify-between">
        <Icon className="size-6 text-primary" strokeWidth={1.75} aria-hidden />
        {soon && <Badge>開發中</Badge>}
      </span>
      <span className="font-medium">
        {label}
        {value && <span className="block truncate text-lg font-semibold text-primary tabular-nums">{value}</span>}
      </span>
    </Link>
  )
}

function Balance({ home }: { home: FinanceHome | null }) {
  return (
    <Section title="公基金餘額">
      {!home ? (
        <Loading className="h-19" />
      ) : (
        <Link to="/finance" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 active:scale-[0.98]">
          {home.balance === null ? (
            <span className="text-sm text-muted-foreground">管委會尚未設定起始餘額</span>
          ) : (
            <span className="text-2xl font-semibold tabular-nums">{money(home.balance)}</span>
          )}
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      )}
    </Section>
  )
}

type HomeProps = { me: Me; home: FinanceHome | null; meetings: Meetings | null; parking: Parking | null }

/** 車位相關的待辦：抽籤進行中、輪到自己回覆或核准的交換 */
function parkingTodos(p: Parking) {
  const undrawn = p.open?.drawable.filter((u) => !p.open!.lots.some((l) => l.unit === u)) ?? []
  return [
    ...(p.open ? [{ title: '機車格抽籤進行中', desc: undrawn.length ? `${undrawn.join('、')} 還沒抽` : '查看即時結果' }] : []),
    ...p.swaps.filter((s) => s.can.respond).map((s) => ({ title: `${s.from} 想和你們交換機車格`, desc: '請回覆是否同意' })),
    ...p.swaps.filter((s) => s.can.decide).map((s) => ({ title: '機車格交換待核准', desc: `${s.from} ⇄ ${s.to}` })),
  ]
}

const needsAttention = (m: Meetings['rows'][number]) => m.needsMe || m.status === 'scheduled' || m.status === 'open'

/** 會議相關的待辦：就任、即將召開或進行中的會議、輪到自己審核的紀錄 */
function MeetingTodos({ meetings }: { meetings: Meetings }) {
  return (
    <>
      {meetings.offices.map((o) => (
        <LinkRow key={o.position} to={`/meetings/${o.meetingId}`} title={`你已當選${o.position}`} desc="點這裡完成就任" icon={UserCog} />
      ))}
      {meetings.rows
        .filter(needsAttention)
        .map((m) => (
          <LinkRow key={m.id} to={`/meetings/${m.id}`} title={m.title} desc={m.needsMe ? '會議紀錄待你審核' : m.status === 'open' ? '進行中，請到現場簽到' : `${when(m)}・${m.place}`} icon={UsersRound} />
        ))}
    </>
  )
}

const hasMeetingTodo = (m: Meetings) => m.offices.length > 0 || m.rows.some(needsAttention)

/** 柵門密碼直接顯示在首頁；還沒填寫或讀取失敗時只顯示名稱，點進去看說明 */
function GateCode() {
  const { data } = useApi('info')
  return <QuickAction to="/info/gate" label="柵門密碼" value={data?.gate.code} icon={DoorOpen} />
}

function ResidentHome({ me, home, meetings, parking }: HomeProps) {
  const unpaid = home?.periods.filter((p) => p.key <= home.currentPeriod && p.state === 'none') ?? []
  const inProgress = home?.mine.filter((e) => e.status === 'pending' || e.status === 'review' || e.status === 'paying') ?? []
  return (
    <>
      <Section title="待辦提醒">
        {!home || !meetings || !parking ? (
          <Loading className="h-19" />
        ) : unpaid.length || hasMeetingTodo(meetings) || parkingTodos(parking).length ? (
          <div className="flex flex-col gap-3">
            {parkingTodos(parking).map((t) => (
              <LinkRow key={t.title + t.desc} to="/parking" {...t} icon={Bike} />
            ))}
            <MeetingTodos meetings={meetings} />
            {unpaid.length > 0 && <LinkRow to="/finance/pay" title={unpaid.length > 1 ? `${unpaid.length} 期管理費尚未繳` : `${unpaid[0].label}管理費`} desc={`${money(home.fee * unpaid.length)}，匯款後請回報`} icon={ReceiptText} />}
          </div>
        ) : (
          <NothingToDo />
        )}
      </Section>

      <Section title="快捷功能">
        <div className="grid grid-cols-2 gap-3">
          <QuickAction to="/household" label="我的住戶" icon={Users} />
          <QuickAction to="/directory" label="住戶通訊錄" icon={ContactRound} />
          <QuickAction to="/finance/pay" label="繳款回報" icon={ReceiptText} soon={home?.open === false} />
          <QuickAction to="/finance/claim" label="請款申請" icon={HandCoins} soon={home?.open === false} />
          <GateCode />
          <QuickAction to="/parking" label="我的車位" icon={Bike} />
        </div>
      </Section>

      <Balance home={home} />

      {inProgress.length > 0 && (
        <Section title="我的申請進度">
          <EntryList entries={inProgress.slice(0, 3)} />
        </Section>
      )}

      <Section title="更多">
        <div className="flex flex-col gap-3">
          <LinkRow to="/info" title="社區資訊" desc="匯款帳戶、廠商窗口、委員聯絡" icon={Building2} />
          {me.isAdmin && !isCommittee(me) && (
            // 有職位的人從委員視角進入；沒有職位的系統管理員從這裡進入
            <>
              <LinkRow to="/admin/households" title="住戶登記管理" desc="發放登記碼、房屋買賣重設" icon={KeyRound} />
              <LinkRow to="/admin/positions" title="委員職位設定" desc="指定主委、財委、監委" icon={UserCog} />
            </>
          )}
        </div>
      </Section>
    </>
  )
}

function CommitteeHome({ me, home, meetings, parking }: HomeProps) {
  const canManage = canManageHouseholds(me)
  const reviews = meetings?.rows.filter((m) => m.needsMe) ?? []
  const todos = home
    ? [
        { label: '繳款待確認', count: home.todo.confirm.length },
        { label: '申請待審核', count: home.todo.review.length },
        { label: '款項待撥款', count: home.todo.pay.length },
      ].filter((t) => t.count)
    : []
  return (
    <>
      <Section title="待處理">
        <div className="flex flex-col gap-3">
          {(!home || !meetings || !parking) && <Loading className="h-19" />}
          {(parking ? parkingTodos(parking) : []).map((t) => (
            <LinkRow key={t.title + t.desc} to="/parking" {...t} icon={Bike} />
          ))}
          {reviews.map((m) => (
            <LinkRow key={m.id} to={`/meetings/${m.id}`} title="會議紀錄待審核" desc={m.title} icon={UsersRound} />
          ))}
          {todos.map((t) => (
            <LinkRow key={t.label} to="/finance" title={`${t.count} 筆${t.label}`} desc="到財務頁處理" icon={ReceiptText} />
          ))}
          {canManage && <RegistrationTodo />}
          {home && meetings && parking && !parkingTodos(parking).length && !todos.length && !reviews.length && !canManage && <NothingToDo />}
        </div>
      </Section>

      <Balance home={home} />

      <Section title="委員功能">
        <div className="flex flex-col gap-3">
          {canManage && <LinkRow to="/admin/households" title="住戶登記管理" desc="發放登記碼、房屋買賣重設" icon={KeyRound} />}
          {me.isAdmin && <LinkRow to="/admin/positions" title="委員職位設定" desc="指定主委、財委、監委" icon={UserCog} />}
          <LinkRow to="/finance" title="財務審核與撥款" desc="確認入帳、審核請款、撥款" icon={ReceiptText} />
          <LinkRow to="/finance/fees" title="各戶繳費狀況" desc="每期入帳情形、管理費金額" icon={ClipboardList} />
          <LinkRow to="/meetings" title="會議管理" desc="建立會議、紀錄定稿" icon={UsersRound} />
          <LinkRow to="/info" title="社區資訊" desc="更新柵門密碼、廠商、匯款帳戶" icon={Building2} />
          <LinkRow to="/parking" title="抽籤管理" desc="開始與結束抽籤、核准交換" icon={Bike} />
        </div>
      </Section>
    </>
  )
}

/** 主委的待處理：還有幾戶沒完成登記 */
function RegistrationTodo() {
  const [state, setState] = useState<{ total: number; pending: number } | 'loading' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    api('adminHouseholds')
      .then((rows) => alive && setState({ total: rows.length, pending: rows.filter((r) => !r.headName).length }))
      .catch(() => alive && setState('error'))
    return () => {
      alive = false
    }
  }, [])

  if (state === 'loading') return <div className="h-19 rounded-xl bg-muted motion-safe:animate-pulse" role="status" aria-label="載入中" />
  if (state === 'error') return <LinkRow to="/admin/households" title="無法讀取登記進度" desc="點這裡到住戶登記管理查看" icon={KeyRound} />
  if (state.pending === 0) return null
  return (
    <LinkRow
      to="/admin/households"
      title={`${state.pending} 戶尚未登記`}
      desc={`已完成 ${state.total - state.pending}／${state.total} 戶`}
      icon={KeyRound}
    />
  )
}
