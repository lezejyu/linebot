import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { Copy, FileText } from 'lucide-react'
import { Badge, Button, Card, Field, Loading, Notice, Page } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { KIND_LABEL, money, STATUS } from '@/lib/finance'
import { receiptUrl } from '@/lib/receipts'
import type { EntryDetail } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

/** 單筆明細，也是委員審核、確認入帳、撥款的地方（推播連結會開到這裡） */
export default function EntryPage() {
  const { id = '' } = useParams()
  const { data, error, reload } = useApi('entryDetail', { id })
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const [rejecting, setRejecting] = useState(false)

  if (!data) return <Page title={id}>{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Page>

  async function run(name: string, work: () => Promise<unknown>) {
    setBusy(name)
    setActionError('')
    try {
      await work()
      setRejecting(false)
    } catch (err) {
      setActionError(errorText(err))
    }
    await reload()
    setBusy('')
  }

  const decide = (approve: boolean, reason = '') =>
    run(approve ? 'approve' : 'reject', () => api(data.can.confirm ? 'decidePayment' : 'reviewExpense', { id, approve, reason }))
  const canDecide = data.can.confirm || data.can.review
  const word = data.can.confirm ? '退回' : '駁回'

  return (
    <Page title={`${KIND_LABEL[data.kind]}　${data.item}`} subtitle={data.id}>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-3xl font-semibold tabular-nums">{money(data.amount)}</p>
          <Badge tone={STATUS[data.status].tone}>{STATUS[data.status].label}</Badge>
        </div>

        {data.reason && (
          <Notice tone="error">
            {data.status === 'returned' ? '退回' : '駁回'}理由：{data.reason}
          </Notice>
        )}

        <Card className="py-1">
          <dl className="divide-y">
            <Row label="戶別">{data.unit}</Row>
            <Row label="申請人">{data.name}</Row>
            {data.periods.length > 0 && <Row label="期別">{data.periods.map((p) => p.label).join('、')}</Row>}
            {data.detail && <Row label="內容">{data.detail}</Row>}
            <Row label={data.kind === 'RM' ? '匯款日期' : '付款日期'}>{data.date.replaceAll('-', '/')}</Row>
            {data.last5 && <Row label="帳號末五碼">{data.last5}</Row>}
            {data.accountHint && <Row label="匯款帳號">{data.accountHint}</Row>}
          </dl>
        </Card>

        {data.kind !== 'RM' && <Receipts entry={data} />}
        {data.can.pay && data.kind === 'CR' && <PayoutAccount id={id} />}
        {actionError && <Notice tone="error">{actionError}</Notice>}

        {canDecide && (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="danger" disabled={!!busy} onClick={() => setRejecting(true)}>
              {word}
            </Button>
            <Button variant="primary" loading={busy === 'approve'} disabled={!!busy} onClick={() => decide(true)}>
              {data.can.confirm ? '確認入帳' : '審核通過'}
            </Button>
          </div>
        )}
        {data.can.pay && (
          <Button
            variant="primary"
            loading={busy === 'pay'}
            onClick={() => confirm(`確定已匯出 ${money(data.amount)}？完成後會從公基金餘額扣除，不能復原。`) && void run('pay', () => api('completePayout', { id }))}
          >
            已完成匯款
          </Button>
        )}
        {data.can.cancel && (
          <Button variant="ghost" loading={busy === 'cancel'} disabled={!!busy} onClick={() => confirm('確定撤回這筆資料？') && void run('cancel', () => api('cancelEntry', { id }))}>
            撤回
          </Button>
        )}
      </div>

      <Sheet open={rejecting} onClose={() => setRejecting(false)} title={`${word}理由`}>
        <RejectForm word={word} busy={busy === 'reject'} onSubmit={(reason) => void decide(false, reason)} />
      </Sheet>
    </Page>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-6 py-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  )
}

function RejectForm({ word, busy, onSubmit }: { word: string; busy: boolean; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (reason.trim()) onSubmit(reason)
      }}
    >
      <Field label="申請人會收到這段說明" name="reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button type="submit" variant="danger" className="mt-4 w-full" disabled={!reason.trim()} loading={busy}>
        確定{word}
      </Button>
    </form>
  )
}

/** 收據由後端代為讀取，按了才下載 */
function Receipts({ entry }: { entry: EntryDetail }) {
  const [urls, setUrls] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(-1)
  const [error, setError] = useState('')

  useEffect(() => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), [urls])

  if (!entry.receipts.length) return <Notice>這筆申請沒有附收據。</Notice>

  async function open(index: number) {
    setLoading(index)
    setError('')
    try {
      const f = await api('receipt', { id: entry.id, index })
      setUrls({ [index]: receiptUrl(f.mime, f.data) })
    } catch (err) {
      setError(errorText(err, '收據讀取失敗'))
    } finally {
      setLoading(-1)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-semibold">收據</h2>
      {entry.receipts.map((f, i) =>
        urls[i] && f.mime !== 'application/pdf' ? (
          <img key={f.name} src={urls[i]} alt={`收據 ${i + 1}`} className="w-full rounded-xl border" />
        ) : urls[i] ? (
          <a key={f.name} href={urls[i]} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium text-primary">
            <FileText className="size-4" aria-hidden /> 開啟 PDF
          </a>
        ) : (
          <Button key={f.name} loading={loading === i} disabled={loading >= 0} onClick={() => open(i)}>
            查看收據 {i + 1}
          </Button>
        ),
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  )
}

/** 完整匯款帳號：財委按下才向後端取得，會留下查看紀錄 */
function PayoutAccount({ id }: { id: string }) {
  const [info, setInfo] = useState<{ bankName: string; bankCode: string; account: string; accountName: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function show() {
    setBusy(true)
    try {
      setInfo(await api('payoutInfo', { id }))
      setMessage('')
    } catch (err) {
      setMessage(errorText(err))
    }
    setBusy(false)
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('已複製帳號')
    } catch {
      setMessage('無法自動複製，請長按帳號複製')
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-semibold">匯款資料</h2>
      {info ? (
        <Card className="py-1">
          <dl className="divide-y">
            <Row label="銀行">
              {info.bankName}（{info.bankCode}）
            </Row>
            <Row label="帳號">
              <span className="font-mono select-all">{info.account}</span>
            </Row>
            <Row label="戶名">{info.accountName}</Row>
          </dl>
          <Button className="my-3 w-full" onClick={() => copy(info.account)}>
            <Copy className="size-4" aria-hidden /> 複製帳號
          </Button>
        </Card>
      ) : (
        <Button loading={busy} onClick={show}>
          顯示完整匯款帳號
        </Button>
      )}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </div>
  )
}
