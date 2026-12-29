import { useState, type FormEvent } from 'react'
import { Button, Field, Notice, Section, Select } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { LOTS, spacesOf } from '@/lib/lottery'
import { UNITS, type Parking } from '@/lib/types'
import { errorText } from '@/lib/useApi'

const LOT_OPTIONS = LOTS.map((_, i) => ({ value: String(i + 1), label: `籤號 ${i + 1}（車位 ${spacesOf(i + 1)}）` }))
const thisYear = () => new Date().getFullYear()
const yearOptions = (years: number[]) => years.map((y) => ({ value: String(y), label: `${y - 1911} 年` }))

type Panel = 'start' | 'enter' | 'edit' | 'void'
const TITLE: Record<Panel, string> = { start: '開始抽籤', enter: '登記現有結果', edit: '修改登記', void: '作廢抽籤' }

/** 主委與系統管理員的操作 */
export function Manage({ data, onChanged }: { data: Parking; onChanged: () => Promise<void> }) {
  const [panel, setPanel] = useState<Panel | null>(null)
  const { can, open, result } = data
  const target = open ?? (result?.isCurrent ? result : null)
  const buttons: { key: Panel; label: string; primary?: boolean }[] = []
  if (can.start && !open) buttons.push({ key: 'start', label: '開始抽籤', primary: true })
  if (can.manage && result?.isCurrent && !open) buttons.push({ key: 'edit', label: '修改登記' })
  if (can.enter && !open) buttons.push({ key: 'enter', label: '登記現有結果' })
  if (can.void && target) buttons.push({ key: 'void', label: '作廢抽籤' })
  if (!buttons.length) return null

  const done = async () => {
    await onChanged()
    setPanel(null)
  }
  return (
    <Section title={can.manage ? '主委操作' : '管理員操作'}>
      <div className="flex flex-col gap-3">
        {can.manage && !can.start && !open && <p className="text-sm text-muted-foreground">要抽籤時，請先開始社區大會，再回到這裡。</p>}
        {buttons.map((b) => (
          <Button key={b.key} variant={b.primary ? 'primary' : 'secondary'} onClick={() => setPanel(b.key)}>
            {b.label}
          </Button>
        ))}
      </div>
      <Sheet open={!!panel} onClose={() => setPanel(null)} title={panel ? TITLE[panel] : ''}>
        {panel === 'start' && <StartForm meetingId={can.start} onDone={done} />}
        {panel === 'enter' && <EnterForm onDone={done} />}
        {panel === 'edit' && result && <EditForm result={result} onDone={done} />}
        {panel === 'void' && target && <VoidForm id={target.id} name={target.name} onDone={done} />}
      </Sheet>
    </Section>
  )
}

function useSubmit(work: () => Promise<unknown>, onDone: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await work()
      await onDone()
    } catch (err) {
      setError(errorText(err))
    }
    setBusy(false)
  }
  return { busy, error, submit }
}

function StartForm({ meetingId, onDone }: { meetingId: string; onDone: () => Promise<void> }) {
  const now = thisYear()
  const [year, setYear] = useState(String(new Date().getMonth() >= 6 ? now + 1 : now))
  const { busy, error, submit } = useSubmit(() => api('startLottery', { meetingId, year }), onDone)
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Select label="抽哪一年的車位" name="year" value={year} onChange={(e) => setYear(e.target.value)} options={yearOptions([now, now + 1])} />
      <p className="text-sm text-muted-foreground">已簽到的住戶會收到 LINE 通知，用自己的手機抽。每戶只能抽一次。</p>
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>
        開始抽籤
      </Button>
    </form>
  )
}

function EnterForm({ onDone }: { onDone: () => Promise<void> }) {
  const now = thisYear()
  const [year, setYear] = useState(String(now))
  const [lots, setLots] = useState<Record<string, string>>({})
  const used = Object.values(lots)
  const { busy, error, submit } = useSubmit(() => api('enterLottery', { year, lots }), onDone)
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">把系統上線前抽好的結果登記進來，不用重抽。</p>
      <Select label="年度" name="year" value={year} onChange={(e) => setYear(e.target.value)} options={yearOptions([now - 1, now, now + 1])} />
      {UNITS.map((u) => (
        <Select
          key={u}
          label={u}
          name={`lot-${u}`}
          placeholder="請選擇籤號"
          value={lots[u] ?? ''}
          onChange={(e) => setLots((x) => ({ ...x, [u]: e.target.value }))}
          options={LOT_OPTIONS.filter((o) => o.value === lots[u] || !used.includes(o.value))}
        />
      ))}
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" disabled={used.length < UNITS.length} loading={busy}>
        儲存結果
      </Button>
    </form>
  )
}

function EditForm({ result, onDone }: { result: NonNullable<Parking['result']>; onDone: () => Promise<void> }) {
  const [unit, setUnit] = useState('')
  const [other, setOther] = useState('')
  const [reason, setReason] = useState('')
  const options = result.lots.map((l) => ({ value: l.unit, label: `${l.unit}（籤號 ${l.lot}，車位 ${spacesOf(l.lot)}）` }))
  const { busy, error, submit } = useSubmit(() => api('setLot', { id: result.id, unit, lot: result.lots.find((l) => l.unit === other)!.lot, reason }), onDone)
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">兩戶的籤號會直接對調並通知他們。理由會公開給所有住戶。</p>
      <Select label="第一戶" name="editUnit" placeholder="請選擇" value={unit} onChange={(e) => setUnit(e.target.value)} options={options.filter((o) => o.value !== other)} />
      <Select label="和哪一戶對調" name="editOther" placeholder="請選擇" value={other} onChange={(e) => setOther(e.target.value)} options={options.filter((o) => o.value !== unit)} />
      <Field label="理由" name="reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" disabled={!unit || !other || !reason.trim()} loading={busy}>
        儲存修改
      </Button>
    </form>
  )
}

function VoidForm({ id, name, onDone }: { id: string; name: string; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('')
  const { busy, error, submit } = useSubmit(() => api('voidLottery', { id, reason }), onDone)
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p>
        「{name}」的結果會全部失效，同一年度可以重新抽。<strong>系統會把理由通知所有住戶。</strong>
      </p>
      <Field label="理由" name="reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="danger" disabled={!reason.trim()} loading={busy}>
        確定作廢
      </Button>
    </form>
  )
}
