import { BookOpenText, ClipboardList, HandCoins, ReceiptText, Send } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EntryList } from '@/components/EntryList'
import { LinkRow } from '@/components/LinkRow'
import { Badge, Card, Loading, Notice, Page, Section } from '@/components/ui'
import { FEE_STATE, money } from '@/lib/finance'
import { isCommittee } from '@/lib/roles'
import { useMe } from '@/lib/session'
import { useApi } from '@/lib/useApi'

export default function Finance() {
  const { me } = useMe()
  const { data, error } = useApi('financeHome')
  const isFinance = me.positions.includes('財務委員')
  const canSetUp = isFinance || me.positions.includes('主任委員')

  if (!data) return <Page title="財務" back={false}>{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Page>

  if (!data.open) {
    return (
      <Page title="財務" back={false}>
        <Notice>財務功能尚未啟用。管委會設定公基金起始餘額後，就能回報繳款和申請請款。</Notice>
        {canSetUp && (
          <div className="mt-4">
            <LinkRow to="/finance/fees" title="設定起始餘額" desc="設定後立即啟用財務功能" icon={ClipboardList} />
          </div>
        )}
      </Page>
    )
  }

  const due = data.periods.filter((p) => p.key <= data.currentPeriod)
  const todos = [
    { title: '待確認入帳', rows: data.todo.confirm },
    { title: '待審核', rows: data.todo.review },
    { title: '待撥款', rows: data.todo.pay },
  ].filter((t) => t.rows.length)

  return (
    <Page title="財務" back={false}>
      <div className="flex flex-col gap-8">
        <Card>
          <p className="text-sm text-muted-foreground">公基金餘額</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{money(data.balance ?? 0)}</p>
          <Link to="/finance/ledger" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <BookOpenText className="size-4" aria-hidden /> 查看收支明細
          </Link>
        </Card>

        {todos.map((t) => (
          <Section key={t.title} title={`${t.title}（${t.rows.length}）`}>
            <EntryList entries={t.rows} showUnit />
          </Section>
        ))}

        {isCommittee(me) && (
          <Section title="委員功能">
            <div className="flex flex-col gap-3">
              {isFinance && <LinkRow to="/finance/expense" title="出帳申請" desc="支付廠商款項，送監委審核" icon={Send} />}
              <LinkRow to="/finance/fees" title="各戶繳費狀況" desc="每期入帳情形、管理費金額" icon={ClipboardList} />
            </div>
          </Section>
        )}

        <Section title={`${me.member!.unit} 管理費`}>
          <ul className="divide-y rounded-xl border bg-card">
            {due.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-3 px-4 py-3">
                <span>{p.label}</span>
                <Badge tone={FEE_STATE[p.state].tone}>{FEE_STATE[p.state].label}</Badge>
              </li>
            ))}
          </ul>
        </Section>

        <div className="grid grid-cols-2 gap-3">
          <ActionLink to="/finance/pay" label="繳款回報" icon={ReceiptText} />
          <ActionLink to="/finance/claim" label="請款申請" icon={HandCoins} />
        </div>

        <Section title="我們這一戶的紀錄">
          {data.mine.length ? <EntryList entries={data.mine} /> : <p className="text-sm text-muted-foreground">還沒有繳款或請款紀錄。</p>}
        </Section>
      </div>
    </Page>
  )
}

function ActionLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Send }) {
  return (
    <Link to={to} className="flex h-12 items-center justify-center gap-2 rounded-lg bg-primary font-medium text-primary-foreground active:scale-[0.98]">
      <Icon className="size-5" aria-hidden /> {label}
    </Link>
  )
}
