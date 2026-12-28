import { useState } from 'react'
import { Badge, Button, Card, Field, Loading, Notice, Page, Select } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { digits, FEE_STATE, money, today } from '@/lib/finance'
import { useMe } from '@/lib/session'
import type { Opening } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

/** 委員：各戶繳費狀況、管理費金額、公基金起始餘額 */
export default function Fees() {
  const { me } = useMe()
  const canEdit = me.positions.includes('財務委員') || me.positions.includes('主任委員')
  const [period, setPeriod] = useState('')
  const { data, error, reload } = useApi('feeStatus', { period })
  const [editing, setEditing] = useState<{ unit: string; fee: number } | null>(null)
  const [openingForm, setOpeningForm] = useState(false)

  if (!data) return <Page title="各戶繳費狀況">{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Page>

  const paid = data.units.filter((u) => u.state === 'confirmed').length

  return (
    <Page title="各戶繳費狀況">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-col gap-6">
        {data.opening ? (
          <>
            <Select
              label="期別"
              name="period"
              value={data.period}
              onChange={(e) => setPeriod(e.target.value)}
              options={data.periods.map((p) => ({ value: p.key, label: p.label }))}
            />
            <p className="text-sm text-muted-foreground">已入帳 {paid}／{data.units.length} 戶</p>
          </>
        ) : (
          <Notice>還沒有設定公基金起始餘額，財務功能尚未啟用。</Notice>
        )}

        <ul className="divide-y rounded-xl border bg-card">
          {data.units.map((u) => (
            <li key={u.unit} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="w-10 font-mono font-medium">{u.unit}</span>
              <span className="flex-1 text-sm tabular-nums">{money(u.fee)}</span>
              {data.opening && <Badge tone={FEE_STATE[u.state].tone}>{FEE_STATE[u.state].label}</Badge>}
              {canEdit && (
                <button onClick={() => setEditing(u)} aria-label={`修改 ${u.unit} 管理費`} className="h-10 px-2 text-sm font-medium text-primary">
                  修改
                </button>
              )}
            </li>
          ))}
        </ul>

        <Card>
          <h2 className="font-semibold">公基金起始餘額</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.opening ? `${data.opening.date.replaceAll('-', '/')} 起算，${money(data.opening.amount)}` : '依存簿當天的餘額輸入。'}
          </p>
          {canEdit && (
            <Button variant={data.opening ? 'secondary' : 'primary'} className="mt-4 w-full" onClick={() => setOpeningForm(true)}>
              {data.opening ? '修改起始餘額' : '設定並啟用財務功能'}
            </Button>
          )}
        </Card>
      </div>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={`${editing?.unit ?? ''} 每期管理費`}>
        {editing && (
          <AmountForm
            initial={String(editing.fee)}
            onSave={async (amount) => {
              await api('setFee', { unit: editing.unit, amount })
              setEditing(null)
              await reload()
            }}
          />
        )}
      </Sheet>
      <Sheet open={openingForm} onClose={() => setOpeningForm(false)} title="公基金起始餘額">
        <OpeningForm
          opening={data.opening}
          onSaved={async () => {
            setOpeningForm(false)
            await reload()
          }}
        />
      </Sheet>
    </Page>
  )
}

function AmountForm({ initial, onSave }: { initial: string; onSave: (amount: string) => Promise<void> }) {
  const [amount, setAmount] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await onSave(amount)
        } catch (err) {
          setError(errorText(err))
          setBusy(false)
        }
      }}
    >
      <Field label="金額（4 個月）" name="fee" inputMode="numeric" value={amount} onChange={(e) => setAmount(digits(e.target.value))} error={error} />
      <Button type="submit" variant="primary" className="mt-4 w-full" disabled={!Number(amount)} loading={busy}>
        儲存
      </Button>
    </form>
  )
}

function OpeningForm({ opening, onSaved }: { opening: Opening | null; onSaved: () => Promise<void> }) {
  const [amount, setAmount] = useState(opening ? String(opening.amount) : '')
  const [date, setDate] = useState(opening?.date ?? today())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await api('setOpening', { amount, date })
          await onSaved()
        } catch (err) {
          setError(errorText(err))
          setBusy(false)
        }
      }}
    >
      <Field label="起算日期" name="openingDate" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} hint="從這天所在的期別開始收管理費。有資料後就不能再改日期。" />
      <Field label="當天的存簿餘額" name="openingAmount" inputMode="numeric" value={amount} onChange={(e) => setAmount(digits(e.target.value))} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" disabled={!amount || !date} loading={busy}>
        儲存
      </Button>
    </form>
  )
}
