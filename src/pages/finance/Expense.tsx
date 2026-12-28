import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, ImagePlus, X } from 'lucide-react'
import { Button, Field, Loading, Notice, Page, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { digits, today } from '@/lib/finance'
import { prepareReceipt } from '@/lib/receipts'
import { EXPENSE_ITEMS, type ReceiptUpload } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

const MAX_FILES = 3

/** CR：住戶代墊後請款；RE：財委支付廠商款項 */
export default function Expense({ kind }: { kind: 'CR' | 'RE' }) {
  const { data, error } = useApi('financeHome')
  const isClaim = kind === 'CR'
  return (
    <Page
      title={isClaim ? '請款申請' : '出帳申請'}
      subtitle={isClaim ? '代墊社區費用後填寫。監委審核通過後，由財委匯款給你。' : '支付廠商款項前填寫，監委審核通過後再撥款。'}
    >
      {error ? <Notice tone="error">{error}</Notice> : !data ? <Loading /> : !data.open ? <Notice>財務功能尚未啟用。</Notice> : <ExpenseForm kind={kind} />}
    </Page>
  )
}

function ExpenseForm({ kind }: { kind: 'CR' | 'RE' }) {
  const navigate = useNavigate()
  const isClaim = kind === 'CR'
  const [requestId] = useState(() => crypto.randomUUID())
  const [form, setForm] = useState({ item: '', detail: '', amount: '', spentOn: today(), bankName: '', bankCode: '', account: '', accountName: '' })
  const [files, setFiles] = useState<(ReceiptUpload & { name: string })[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }))

  async function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const picked = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!picked.length) return
    if (files.length + picked.length > MAX_FILES) {
      setErrors((x) => ({ ...x, receipts: `最多 ${MAX_FILES} 個檔案` }))
      return
    }
    setReading(true)
    try {
      const ready = await Promise.all(picked.map(async (f) => ({ ...(await prepareReceipt(f)), name: f.name })))
      setFiles((prev) => [...prev, ...ready])
      setErrors((x) => ({ ...x, receipts: '' }))
    } catch (err) {
      setErrors((x) => ({ ...x, receipts: err instanceof Error ? err.message : '讀取檔案失敗' }))
    } finally {
      setReading(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.item) next.item = '請選擇項目'
    if (!form.detail.trim()) next.detail = '請填寫內容'
    if (!Number(form.amount)) next.amount = '請輸入金額'
    if (!form.spentOn || form.spentOn > today()) next.spentOn = '請選擇今天或之前的日期'
    if (isClaim) {
      if (!form.bankName.trim()) next.bankName = '請填寫銀行名稱'
      if (!/^\d{3,7}$/.test(form.bankCode)) next.bankCode = '3 到 7 位數字'
      if (!/^\d{8,16}$/.test(form.account)) next.account = '8 到 16 位數字'
      if (!form.accountName.trim()) next.accountName = '請填寫戶名'
    }
    setErrors(next)
    setServerError('')
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      const { id } = await api('submitExpense', { requestId, kind, ...form, receipts: files.map(({ mime, data }) => ({ mime, data })) })
      navigate(`/finance/entry/${id}`, { replace: true })
    } catch (err) {
      setServerError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} onChange={(e) => setErrors((x) => ({ ...x, [(e.target as unknown as HTMLInputElement).name]: '' }))} className="flex flex-col gap-5" noValidate>
      <Select label="項目" name="item" placeholder="請選擇" value={form.item} onChange={(e) => set('item', e.target.value)} options={EXPENSE_ITEMS} error={errors.item} />
      <Field label="內容" name="detail" maxLength={200} placeholder={isClaim ? '例如：購買社區垃圾袋' : '例如：1 月份清潔費'} value={form.detail} onChange={(e) => set('detail', e.target.value)} error={errors.detail} />
      <Field label="金額" name="amount" inputMode="numeric" value={form.amount} onChange={(e) => set('amount', digits(e.target.value))} error={errors.amount} />
      <Field label={isClaim ? '付款日期' : '請款單日期'} name="spentOn" type="date" max={today()} value={form.spentOn} onChange={(e) => set('spentOn', e.target.value)} error={errors.spentOn} />

      <div>
        <p className="mb-1.5 text-sm font-medium">收據或發票</p>
        {files.length > 0 && (
          <ul className="mb-2 flex flex-col gap-2">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-3 rounded-lg border bg-card p-2">
                {f.mime === 'application/pdf' ? (
                  <FileText className="m-2.5 size-7 text-muted-foreground" aria-hidden />
                ) : (
                  <img src={`data:${f.mime};base64,${f.data}`} alt="" className="size-12 rounded-md object-cover" />
                )}
                <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                <button type="button" aria-label={`移除 ${f.name}`} onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="grid size-10 place-items-center text-muted-foreground">
                  <X className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {files.length < MAX_FILES && (
          <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed text-sm font-medium text-primary focus-within:ring-3 focus-within:ring-ring/25">
            <ImagePlus className="size-5" aria-hidden /> {reading ? '處理中…' : '拍照或選擇檔案'}
            <input type="file" accept="image/*,application/pdf" multiple className="sr-only" disabled={reading} onChange={addFiles} />
          </label>
        )}
        <p className={errors.receipts ? 'mt-1.5 text-sm text-destructive' : 'mt-1.5 text-sm text-muted-foreground'}>
          {errors.receipts || `圖片或 PDF，最多 ${MAX_FILES} 個。沒有收據也能送出，審核時會標示。`}
        </p>
      </div>

      {isClaim && (
        <fieldset className="flex flex-col gap-5">
          <legend className="mb-4 font-semibold">匯款帳戶</legend>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Field label="銀行與分行" name="bankName" maxLength={40} value={form.bankName} onChange={(e) => set('bankName', e.target.value)} error={errors.bankName} />
            <Field label="銀行代號" name="bankCode" inputMode="numeric" maxLength={7} value={form.bankCode} onChange={(e) => set('bankCode', digits(e.target.value))} error={errors.bankCode} />
          </div>
          <Field
            label="帳號"
            name="account"
            inputMode="numeric"
            autoComplete="off"
            maxLength={16}
            value={form.account}
            onChange={(e) => set('account', digits(e.target.value))}
            error={errors.account}
            hint="完整帳號只有財委在撥款時看得到。"
          />
          <Field label="戶名" name="accountName" maxLength={30} value={form.accountName} onChange={(e) => set('accountName', e.target.value)} error={errors.accountName} />
        </fieldset>
      )}

      {serverError && <Notice tone="error">{serverError}</Notice>}
      <Button type="submit" variant="primary" loading={busy} disabled={reading}>
        {busy && files.length ? '上傳中' : '送出審核'}
      </Button>
    </form>
  )
}
