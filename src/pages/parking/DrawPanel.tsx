import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Button, Card, Notice, Section } from '@/components/ui'
import { api } from '@/lib/api'
import { spacesOf } from '@/lib/lottery'
import type { Parking } from '@/lib/types'
import { errorText } from '@/lib/useApi'

const SHUFFLE_MS = 1400

/** 抽籤：自己這一戶和代理的戶各一張籤 */
export function DrawPanel({ data, onDrawn }: { data: Parking; onDrawn: () => Promise<void> }) {
  const open = data.open!
  if (!open.drawable.length) return <Notice>請先在會議現場用 LINE 掃描 QR Code 簽到，簽到後就能抽籤。沒有到場的戶，結束時由系統隨機分配。</Notice>
  return (
    <Section title="抽籤">
      <div className="flex flex-col gap-3">
        {open.drawable.map((unit) => (
          <Ticket key={unit} lotteryId={open.id} unit={unit} proxy={unit !== data.unit} drawn={open.lots.find((l) => l.unit === unit)?.lot ?? 0} onDrawn={onDrawn} />
        ))}
      </div>
    </Section>
  )
}

function Ticket({ lotteryId, unit, proxy, drawn, onDrawn }: { lotteryId: string; unit: string; proxy: boolean; drawn: number; onDrawn: () => Promise<void> }) {
  const reduce = useReducedMotion()
  const [result, setResult] = useState(0)
  const [rolling, setRolling] = useState(false)
  const [face, setFace] = useState(1)
  const [error, setError] = useState('')
  const lot = rolling ? 0 : result || drawn

  // 只是等待時的效果，真正的籤號由後端決定
  useEffect(() => {
    if (!rolling || reduce) return
    const timer = setInterval(() => setFace((n) => (n % 12) + 1), 70)
    return () => clearInterval(timer)
  }, [rolling, reduce])

  async function draw() {
    setRolling(true)
    setError('')
    try {
      const [r] = await Promise.all([api('drawLot', { id: lotteryId, unit }), new Promise((done) => setTimeout(done, reduce ? 0 : SHUFFLE_MS))])
      setResult(r.lot)
    } catch (err) {
      setError(errorText(err))
    }
    setRolling(false)
    await onDrawn()
  }

  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <p className="font-medium">
        {unit}
        {proxy && '（代理）'}
      </p>
      <div className="grid h-28 w-full place-items-center overflow-hidden rounded-xl bg-secondary" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {lot ? (
            <motion.div key="result" initial={reduce ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 12, stiffness: 220 }}>
              <p className="text-4xl font-bold text-primary tabular-nums">籤號 {lot}</p>
              <p className="mt-1 text-sm">車位 {spacesOf(lot)}</p>
            </motion.div>
          ) : rolling ? (
            <p key="rolling" className="text-4xl font-bold text-primary/60 tabular-nums" aria-label="抽籤中">
              {reduce ? '抽籤中…' : face}
            </p>
          ) : (
            <p key="ready" className="text-muted-foreground">
              還沒抽籤
            </p>
          )}
        </AnimatePresence>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {!lot && (
        <Button variant="primary" className="w-full" loading={rolling} onClick={draw}>
          {proxy ? `替 ${unit} 抽籤` : '抽籤'}
        </Button>
      )}
    </Card>
  )
}
