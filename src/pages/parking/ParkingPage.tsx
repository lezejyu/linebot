import { useCallback, useEffect, useRef, useState } from 'react'
import { ParkingMap } from '@/components/ParkingMap'
import { Button, Card, Loading, Notice, Page, Section, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { mapToPng, spacesOf } from '@/lib/lottery'
import { cn } from '@/lib/utils'
import { UNITS, type Parking } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'
import { DrawPanel } from './DrawPanel'
import { Manage } from './Manage'
import { Swaps } from './Swaps'

/** 車位頁：抽籤進行中時抽籤並即時更新，平常顯示最新結果與交換 */
export default function ParkingPage() {
  const [year, setYear] = useState('')
  const { data, error, reload } = useApi('parking', { id: year })
  const live = !!data?.open

  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => document.visibilityState === 'visible' && void reload(), 6_000)
    return () => clearInterval(timer)
  }, [live, reload])

  if (!data) return <Page title="機車車位" back={false}>{error ? <Notice tone="error">{error}</Notice> : <Loading />}</Page>

  return (
    <Page title={data.open?.name ?? '機車車位'} subtitle={data.open ? '抽籤進行中，每戶抽一次，結果會即時更新。' : data.result?.name} back={false}>
      <div className="flex flex-col gap-8">
        {error && <Notice tone="error">{error}</Notice>}
        {data.open ? <OpenLottery data={data} reload={reload} /> : <Result data={data} reload={reload} />}
        <Manage data={data} onChanged={reload} />
        {!data.open && data.years.length > 1 && (
          <Select label="查看其他年度" name="lotteryYear" value={data.result?.id ?? ''} onChange={(e) => setYear(e.target.value)} options={data.years.map((y) => ({ value: y.id, label: y.name }))} />
        )}
      </div>
    </Page>
  )
}

function OpenLottery({ data, reload }: { data: Parking; reload: () => Promise<void> }) {
  const open = data.open!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const left = UNITS.length - open.lots.length

  async function close() {
    if (!confirm(left ? `還有 ${left} 戶沒抽，結束後會由系統隨機分配。確定結束抽籤？` : '確定結束抽籤？')) return
    setBusy(true)
    setError('')
    try {
      await api('closeLottery', { id: open.id })
    } catch (err) {
      setError(errorText(err))
    }
    await reload()
    setBusy(false)
  }

  return (
    <>
      <DrawPanel data={data} onDrawn={reload} />
      <Section title={`已抽 ${open.lots.length}／${UNITS.length} 戶`}>
        <Card className="p-3">
          <ParkingMap lots={open.lots} mine={data.unit} />
        </Card>
      </Section>
      {error && <Notice tone="error">{error}</Notice>}
      {data.can.manage && (
        <Button variant="primary" loading={busy} onClick={close}>
          結束抽籤
        </Button>
      )}
    </>
  )
}

function Result({ data, reload }: { data: Parking; reload: () => Promise<void> }) {
  const map = useRef<SVGSVGElement>(null)
  const tried = useRef('')
  const [imageError, setImageError] = useState('')
  const result = data.result
  const id = result?.needsImage ? result.id : ''
  const name = result?.name ?? ''

  const saveImage = useCallback(async () => {
    setImageError('')
    try {
      const image = await mapToPng(map.current!, `${name}結果`)
      await api('saveLotteryImage', { id, file: { mime: 'image/png', data: image } })
      await reload()
    } catch (err) {
      setImageError(errorText(err, '結果圖沒有存成功'))
    }
  }, [id, name, reload])

  // 主委按下結束後，自動把結果圖存成會議紀錄附件；等戶別的淡入動畫結束再擷取
  useEffect(() => {
    if (!id || tried.current === id) return
    tried.current = id
    const timer = setTimeout(() => void saveImage(), 800)
    return () => {
      clearTimeout(timer)
      tried.current = ''
    }
  }, [id, saveImage])

  if (!result) return <Notice>還沒有抽籤結果。抽籤會在年底的社區大會現場進行。</Notice>
  const mine = result.lots.find((l) => l.unit === data.unit)
  return (
    <>
      {mine && (
        <Card>
          <p className="text-sm text-muted-foreground">{data.unit} 的機車格</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">車位 {spacesOf(mine.lot)}</p>
          <p className="mt-1 text-sm text-muted-foreground">籤號 {mine.lot}</p>
        </Card>
      )}
      <Section title="車位圖">
        <Card className="p-3">
          <ParkingMap ref={map} lots={result.lots} mine={result.needsImage ? undefined : data.unit} />
        </Card>
        {imageError && (
          <div className="mt-3 flex flex-col gap-3">
            <Notice tone="error">{imageError}</Notice>
            <Button onClick={() => void saveImage()}>重新儲存結果圖</Button>
          </div>
        )}
      </Section>
      <Section title="各戶車位">
        <ul className="grid grid-cols-2 gap-x-6 rounded-xl border bg-card px-4 py-2">
          {result.lots.map((l) => (
            <li key={l.unit} className={cn('flex justify-between py-1.5 tabular-nums', l.unit === data.unit && 'font-semibold text-primary')}>
              <span>{l.unit}</span>
              <span>{spacesOf(l.lot)}</span>
            </li>
          ))}
        </ul>
      </Section>
      {result.isCurrent && <Swaps data={data} onChanged={reload} />}
      {data.changes.length > 0 && (
        <Section title="異動紀錄">
          <ul className="divide-y rounded-xl border bg-card">
            {data.changes.map((c, i) => (
              <li key={i} className="px-4 py-3">
                <p>
                  {c.unit} 改為車位 {spacesOf(c.lot)}
                </p>
                <p className="text-sm text-muted-foreground">{c.method === 'swap' ? '雙方同意交換，主委核准' : `主委修改：${c.reason}`}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}
