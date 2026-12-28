import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Field, Loading, Notice, Page, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { digits, FEE_STATE, money, today } from '@/lib/finance'
import { PAY_ITEMS, type FinanceHome } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

/** 繳款回報：匯款後填寫，由財委核對入帳 */
export default function Pay() {
  const { data, error } = useApi('financeHome')
  return (
    <Page title="繳款回報" subtitle="匯款完成後填寫，財委核對存簿後會通知你。">
      {error ? <Notice tone="error">{error}</Notice> : !data ? <Loading /> : !data.open ? <Notice>財務功能尚未啟用。</Notice> : <PayForm home={data} />}
    </Page>
  )
}

function PayForm({ home }: { home: FinanceHome }) {
  const navigate = useNavigate()
  const unpaid = home.periods.filter((p) => p.state === 'none')
  const [requestId] = useState(() => crypto.randomUUID())
  const [item, setItem] = useState(PAY_ITEMS[0])
  const [periods, setPeriods] = useState(() => unpaid.slice(0, 1).map((p) => p.key))
  const [amount, setAmount] = useState(() => (unpaid.length ? String(home.fee) : ''))
  const [paidOn, setPaidOn] = useState(today)
  const [last5, setLast5] = useState('')
  const [detail, setDetail] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)
  const isFee = item === '管理費'

  function toggle(key: string) {
    const next = periods.includes(key) ? periods.filter((k) => k !== key) : [...periods, key]
    setPeriods(next)
    setAmount(next.length ? String(home.fee * next.length) : '')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (isFee && !periods.length) next.periods = '請選擇繳費期別'
    if (!Number(amount)) next.amount = '請輸入金額'
    if (!paidOn || paidOn > today()) next.paidOn = '請選擇今天或之前的日期'
    if (last5.length !== 5) next.last5 = '請輸入 5 位數字'
    if (!isFee && !detail.trim()) next.detail = '請填寫繳款內容'
    setErrors(next)
    setServerError('')
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      const { id } = await api('submitPayment', { requestId, item, periods: isFee ? periods : [], amount, paidOn, last5, detail })
      navigate(`/finance/entry/${id}`, { replace: true })
    } catch (err) {
      setServerError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} onChange={(e) => setErrors((x) => ({ ...x, [(e.target as unknown as HTMLInputElement).name]: '' }))} className="flex flex-col gap-5" noValidate>
      <Select label="項目" name="item" value={item} onChange={(e) => setItem(e.target.value)} options={PAY_ITEMS} />
      {isFee && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">期別（可複選）</legend>
          <div className="divide-y rounded-lg border bg-card">
            {home.periods.map((p) => (
              <label key={p.key} className="flex min-h-12 items-center gap-3 px-3">
                <input
                  type="checkbox"
                  name="periods"
                  disabled={p.state !== 'none'}
                  checked={periods.includes(p.key)}
                  onChange={() => toggle(p.key)}
                  className="size-5 accent-[var(--primary)]"
                />
                <span className={p.state === 'none' ? 'flex-1' : 'flex-1 text-muted-foreground'}>{p.label}</span>
                {p.state !== 'none' && <span className="text-sm text-muted-foreground">{FEE_STATE[p.state].label}</span>}
              </label>
            ))}
          </div>
          {errors.periods && <p className="mt-1.5 text-sm text-destructive">{errors.periods}</p>}
        </fieldset>
      )}
      <Field
        label="金額"
        name="amount"
        inputMode="numeric"
        value={amount}
        onChange={(e) => setAmount(digits(e.target.value))}
        error={errors.amount}
        hint={isFee ? `你們這一戶每期 ${money(home.fee)}` : undefined}
      />
      <Field label="匯款日期" name="paidOn" type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} error={errors.paidOn} />
      <Field
        label="匯款帳號末五碼"
        name="last5"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        value={last5}
        onChange={(e) => setLast5(digits(e.target.value))}
        error={errors.last5}
        hint="財委用來核對存簿，其他住戶看不到。"
      />
      <Field label={isFee ? '備註（選填）' : '內容'} name="detail" maxLength={100} value={detail} onChange={(e) => setDetail(e.target.value)} error={errors.detail} />
      {serverError && <Notice tone="error">{serverError}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>
        送出回報
      </Button>
    </form>
  )
}
