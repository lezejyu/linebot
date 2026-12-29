import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { Badge, Button, Card, Notice, Section, Select } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { spacesOf } from '@/lib/lottery'
import type { Parking } from '@/lib/types'
import { errorText } from '@/lib/useApi'

/** 交換車位：對方同意、主委核准後才生效 */
export function Swaps({ data, onChanged }: { data: Parking; onChanged: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const [unit, setUnit] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const result = data.result!
  const mine = data.swaps.some((s) => s.from === data.unit || s.to === data.unit)

  async function run(key: string, work: () => Promise<unknown>) {
    setBusy(key)
    setError('')
    try {
      await work()
      setAsking(false)
    } catch (err) {
      setError(errorText(err))
    }
    await onChanged()
    setBusy('')
  }

  return (
    <Section title="交換車位">
      <div className="flex flex-col gap-3">
        {data.swaps.map((s) => (
          <Card key={s.id} className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">
                  {s.from} ⇄ {s.to}
                </p>
                <p className="text-sm text-muted-foreground">
                  {s.from} 的車位 {spacesOf(s.fromLot)}，換 {s.to} 的車位 {spacesOf(s.toLot)}
                </p>
              </div>
              <Badge tone="accent">{s.status === 'asked' ? `等 ${s.to} 同意` : '等主委核准'}</Badge>
            </div>
            {s.can.respond && (
              <div className="grid grid-cols-2 gap-3">
                <Button variant="danger" disabled={!!busy} loading={busy === s.id + 'no'} onClick={() => run(s.id + 'no', () => api('respondSwap', { id: s.id, approve: false }))}>
                  不同意
                </Button>
                <Button variant="primary" disabled={!!busy} loading={busy === s.id + 'yes'} onClick={() => confirm('確定同意交換？主委核准後就會生效。') && void run(s.id + 'yes', () => api('respondSwap', { id: s.id, approve: true }))}>
                  同意交換
                </Button>
              </div>
            )}
            {s.can.decide && (
              <div className="grid grid-cols-2 gap-3">
                <Button variant="danger" disabled={!!busy} loading={busy === s.id + 'rej'} onClick={() => run(s.id + 'rej', () => api('decideSwap', { id: s.id, approve: false }))}>
                  不核准
                </Button>
                <Button variant="primary" disabled={!!busy} loading={busy === s.id + 'ok'} onClick={() => confirm(`確定核准 ${s.from} 和 ${s.to} 交換？會立即生效。`) && void run(s.id + 'ok', () => api('decideSwap', { id: s.id, approve: true }))}>
                  核准交換
                </Button>
              </div>
            )}
            {s.can.cancel && (
              <Button variant="ghost" disabled={!!busy} loading={busy === s.id + 'c'} onClick={() => confirm('確定撤回交換？') && void run(s.id + 'c', () => api('cancelSwap', { id: s.id }))}>
                撤回
              </Button>
            )}
          </Card>
        ))}
        {error && !asking && <Notice tone="error">{error}</Notice>}
        {!mine && (
          <Button onClick={() => { setError(''); setAsking(true) }}>
            <ArrowLeftRight className="size-4" aria-hidden /> 提出交換
          </Button>
        )}
      </div>
      <Sheet open={asking} onClose={() => setAsking(false)} title="提出交換">
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground">對方同意、主委核准後才會生效。兩格車位會一起交換。</p>
          <Select
            label="想和哪一戶交換"
            name="swapUnit"
            placeholder="請選擇"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            options={result.lots.filter((l) => l.unit !== data.unit).map((l) => ({ value: l.unit, label: `${l.unit}（車位 ${spacesOf(l.lot)}）` }))}
          />
          {error && <Notice tone="error">{error}</Notice>}
          <Button variant="primary" disabled={!unit} loading={busy === 'ask'} onClick={() => run('ask', () => api('requestSwap', { id: result.id, unit }))}>
            送出
          </Button>
        </div>
      </Sheet>
    </Section>
  )
}
