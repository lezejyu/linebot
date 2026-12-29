import { useEffect, useState, type ChangeEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { PdfView } from '@/components/PdfView'
import { Button, Notice, Section } from '@/components/ui'
import { api } from '@/lib/api'
import { prepareReceipt, receiptUrl } from '@/lib/receipts'
import type { Meeting } from '@/lib/types'

/** 下載過的檔案留在記憶體，再次開啟不用等 */
const files = new Map<string, ReturnType<typeof download>>()
const download = (id: string, attachmentId: string) => api('meetingFile', { id, attachmentId })

function loadFile(id: string, attachmentId: string) {
  const key = `${id} ${attachmentId}`
  const job = files.get(key) ?? download(id, attachmentId)
  files.set(key, job)
  job.catch(() => files.delete(key))
  return job
}

/** 附件與定稿 PDF。檔案由後端代為讀取；附件按了才下載，會議紀錄 PDF 開啟頁面時先下載好 */
export function Attachments({ meeting }: { meeting: Meeting }) {
  const [opened, setOpened] = useState<{ id: string; mime: string; url: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!meeting.hasPdf) return
    void import('@/lib/pdf').catch(() => {})
    loadFile(meeting.id, 'pdf').catch(() => {})
  }, [meeting.id, meeting.hasPdf])

  useEffect(() => () => void (opened && URL.revokeObjectURL(opened.url)), [opened])

  async function run(key: string, work: () => Promise<void>) {
    setBusy(key)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失敗，請稍後再試')
    }
    setBusy('')
  }

  const open = (id: string) =>
    run(id, async () => {
      const f = await loadFile(meeting.id, id)
      setOpened({ id, mime: f.mime, url: receiptUrl(f.mime, f.data) })
    })

  function add(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    void run('add', async () => {
      await api('addAttachment', { id: meeting.id, name: file.name, file: await prepareReceipt(file) })
    })
  }

  const remove = (id: string, name: string) =>
    confirm(`確定移除「${name}」？`) &&
    void run(id, async () => {
      await api('removeAttachment', { id: meeting.id, attachmentId: id })
    })

  const list = [...(meeting.hasPdf ? [{ id: 'pdf', name: '會議紀錄 PDF', canRemove: false }] : []), ...meeting.attachments]
  if (!list.length && !meeting.can.record && !meeting.pdfPending) return null

  return (
    <Section title={meeting.hasPdf || meeting.pdfPending ? '文件與附件' : '附件'}>
      <div className="flex flex-col gap-3">
        {meeting.pdfPending && <Notice>會議紀錄 PDF 產生中，約需 1 分鐘，完成後會出現在這裡。</Notice>}
        {list.map((f) => (
          <div key={f.id} className="flex flex-col gap-2">
            <div className="flex items-center gap-1">
              <Button className="min-w-0 flex-1" aria-expanded={opened?.id === f.id} loading={busy === f.id} disabled={!!busy} onClick={() => (opened?.id === f.id ? setOpened(null) : open(f.id))}>
                <span className="truncate">
                  {opened?.id === f.id ? '收起' : '查看'} {f.name}
                </span>
              </Button>
              {f.canRemove && (
                <button aria-label={`移除 ${f.name}`} disabled={!!busy} onClick={() => remove(f.id, f.name)} className="grid size-11 place-items-center text-muted-foreground">
                  <X className="size-5" />
                </button>
              )}
            </div>
            {opened?.id === f.id && (opened.mime === 'application/pdf' ? <PdfView url={opened.url} name={f.name} /> : <img src={opened.url} alt={f.name} className="w-full rounded-xl border" />)}
          </div>
        ))}
        {meeting.can.record && (
          <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed text-sm font-medium text-primary focus-within:ring-3 focus-within:ring-ring/25">
            <ImagePlus className="size-5" aria-hidden /> {busy === 'add' ? '上傳中…' : '新增圖片或 PDF'}
            <input type="file" accept="image/*,application/pdf" className="sr-only" disabled={!!busy} onChange={add} />
          </label>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Section>
  )
}
