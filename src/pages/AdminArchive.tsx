import { useEffect, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { Badge, Button, Card, Loading, Notice, Page } from '@/components/ui'
import { api } from '@/lib/api'
import { openExternal } from '@/lib/liff'
import type { ArchiveYear } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

const STATUS = {
  none: { label: '還沒歸檔', tone: 'muted' },
  running: { label: '歸檔中', tone: 'accent' },
  done: { label: '已歸檔', tone: 'primary' },
  failed: { label: '有項目失敗', tone: 'danger' },
} as const

const COUNTS = [
  ['payments', '筆收入'],
  ['expenses', '筆支出'],
  ['claims', '份住戶請款收據'],
  ['vendors', '份廠商請款資料'],
  ['meetings', '場會議'],
  ['lotteries', '次抽籤'],
  ['audit', '筆稽核紀錄'],
] as const

const roc = (year: string | number) => Number(year) - 1911
const time = (iso: string) => new Date(iso).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

/** 主委／系統管理員：看每年的歸檔結果，失敗或有補件時重新整理 */
export default function AdminArchive() {
  const { data, error, reload } = useApi('adminArchive')
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const running = !!data?.years.some((y) => y.status === 'running')

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => document.visibilityState === 'visible' && void reload(), 10_000)
    return () => clearInterval(timer)
  }, [running, reload])

  async function run(y: ArchiveYear) {
    const ongoing = Number(y.year) === new Date().getFullYear() ? '這一年還沒結束，先整理到目前為止的資料。' : ''
    if (!confirm(`${ongoing}收據和會議資料夾會移到歸檔資料夾，在系統裡照樣能看。確定整理 ${roc(y.year)} 年？`)) return
    setBusy(y.year)
    setActionError('')
    try {
      await api('adminRunArchive', { year: y.year })
    } catch (err) {
      setActionError(errorText(err))
    }
    await reload()
    setBusy('')
  }

  return (
    <Page title="年度歸檔" subtitle={data ? `每年 1 月自動整理前一年的資料，從 ${roc(data.firstAutoYear)} 年開始，也可以手動整理。` : undefined}>
      <div className="flex flex-col gap-4">
        {(actionError || error) && <Notice tone="error">{actionError || error}</Notice>}
        {!data
          ? !error && <Loading />
          : data.years.map((y) => (
              <Card key={y.year} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold">
                    {roc(y.year)} 年（{y.year}）
                  </h2>
                  <Badge tone={STATUS[y.status].tone}>{STATUS[y.status].label}</Badge>
                </div>
                {y.status === 'running' && <p className="text-sm text-muted-foreground">在背景整理，約需 1 到 5 分鐘，可以先離開這個頁面。</p>}
                {y.status !== 'running' && y.finishedAt && <p className="text-sm text-muted-foreground">上次整理：{time(y.finishedAt)}</p>}
                {y.status !== 'running' && y.counts && (
                  <p className="text-sm">
                    {COUNTS.filter(([k]) => y.counts?.[k])
                      .map(([k, label]) => `${y.counts?.[k]} ${label}`)
                      .join('、') || '這一年沒有資料'}
                  </p>
                )}
                {y.status === 'failed' && <Notice tone="error">沒有完成：{y.errors.join('、')}。請再整理一次，已完成的部分不會重複。</Notice>}
                {y.status !== 'running' && y.waiting.length > 0 && <Notice>還沒定稿或文件還沒產生，這次沒有歸檔：{y.waiting.join('、')}</Notice>}
                <div className="flex flex-wrap gap-3">
                  <Button className="flex-1" variant={y.status === 'failed' ? 'primary' : 'secondary'} loading={busy === y.year || y.status === 'running'} disabled={!!busy} onClick={() => run(y)}>
                    {y.status === 'none' ? '開始整理' : '再整理一次'}
                  </Button>
                  {y.url && (
                    <Button className="flex-1" onClick={() => openExternal(y.url)}>
                      <FolderOpen className="size-4" aria-hidden /> 開啟資料夾
                    </Button>
                  )}
                </div>
              </Card>
            ))}
        <p className="text-sm text-muted-foreground">資料夾裡有個人資料，只有登入社區公用 Google 帳號才打得開。</p>
      </div>
    </Page>
  )
}
