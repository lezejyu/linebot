import { useEffect, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { Bike, Building2, CircleCheck, ContactRound, DoorOpen, HandCoins, KeyRound, ReceiptText, Users, UsersRound, WalletCards, type LucideIcon } from 'lucide-react'
import { LinkRow } from '@/components/LinkRow'
import { ViewSwitch } from '@/components/ViewSwitch'
import { Badge, Card } from '@/components/ui'
import { api, usingMockBackend } from '@/lib/api'
import { canManageHouseholds, isCommittee, loadView, saveView, type View } from '@/lib/roles'
import { useMe } from '@/lib/session'
import { RELATION_LABEL, type Me } from '@/lib/types'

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
        {view === 'committee' ? <CommitteeHome me={me} /> : <ResidentHome me={me} />}
      </motion.div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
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

function QuickAction({ to, label, icon: Icon, soon }: { to: string; label: string; icon: LucideIcon; soon?: boolean }) {
  return (
    <Link to={to} className="flex min-h-24 flex-col justify-between rounded-xl border bg-card p-3.5 transition-transform active:scale-[0.98]">
      <span className="flex items-start justify-between">
        <Icon className="size-6 text-primary" strokeWidth={1.75} aria-hidden />
        {soon && <Badge>開發中</Badge>}
      </span>
      <span className="font-medium">{label}</span>
    </Link>
  )
}

/** 財務功能上線前的說明；上線後換成公基金餘額 */
function BalancePlaceholder({ children }: { children: ReactNode }) {
  return (
    <Section title="公基金餘額">
      <Card className="flex items-center gap-3 border-dashed bg-transparent">
        <WalletCards className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">{children}</p>
      </Card>
    </Section>
  )
}

function ResidentHome({ me }: { me: Me }) {
  return (
    <>
      <Section title="待辦提醒">
        <NothingToDo />
      </Section>

      <Section title="快捷功能">
        <div className="grid grid-cols-2 gap-3">
          <QuickAction to="/household" label="我的住戶" icon={Users} />
          <QuickAction to="/directory" label="住戶通訊錄" icon={ContactRound} />
          <QuickAction to="/finance" label="繳款回報" icon={ReceiptText} soon />
          <QuickAction to="/finance" label="請款申請" icon={HandCoins} soon />
          <QuickAction to="/info" label="柵門密碼" icon={DoorOpen} soon />
          <QuickAction to="/parking" label="我的車位" icon={Bike} soon />
        </div>
      </Section>

      <BalancePlaceholder>財務功能開發中，完成後這裡會顯示餘額和你的申請進度。</BalancePlaceholder>

      <Section title="更多">
        <div className="flex flex-col gap-3">
          <LinkRow to="/info" title="社區資訊" desc="通訊錄、車位表、廠商窗口" icon={Building2} />
          {/* 有職位的人從委員視角進入；沒有職位的系統管理員從這裡進入 */}
          {me.isAdmin && !isCommittee(me) && (
            <LinkRow to="/admin/households" title="住戶登記管理" desc="發放登記碼、房屋買賣重設" icon={KeyRound} />
          )}
        </div>
      </Section>
    </>
  )
}

function CommitteeHome({ me }: { me: Me }) {
  const canManage = canManageHouseholds(me)
  return (
    <>
      <Section title="待處理">{canManage ? <RegistrationTodo /> : <NothingToDo />}</Section>

      <BalancePlaceholder>財務功能開發中，完成後這裡會顯示餘額和待審核、待撥款的數量。</BalancePlaceholder>

      <Section title="委員功能">
        <div className="flex flex-col gap-3">
          {canManage && <LinkRow to="/admin/households" title="住戶登記管理" desc="發放登記碼、房屋買賣重設" icon={KeyRound} />}
          <LinkRow title="財務審核與撥款" desc="確認入帳、審核請款、撥款" icon={ReceiptText} />
          <LinkRow title="會議管理" desc="建立會議、紀錄定稿" icon={UsersRound} />
          <LinkRow title="抽籤管理" desc="開始與結束抽籤、核准交換" icon={Bike} />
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
  if (state.pending === 0) return <NothingToDo />
  return (
    <LinkRow
      to="/admin/households"
      title={`${state.pending} 戶尚未登記`}
      desc={`已完成 ${state.total - state.pending}／${state.total} 戶`}
      icon={KeyRound}
    />
  )
}
