import { useEffect, useState, type ChangeEvent } from 'react'
import { FileText, ImagePlus, X } from 'lucide-react'
import { Button, Notice, Section } from '@/components/ui'
import { api } from '@/lib/api'
import { prepareReceipt, receiptUrl } from '@/lib/receipts'
import type { Meeting } from '@/lib/types'

/** 附件與定稿 PDF。檔案由後端代為讀取，按了才下載 */
export function Attachments({ meeting, onChanged }: { meeting: Meeting; onChanged: () => Promise<void> }) {
  const [opened, setOpened] = useState<{ id: string; mime: string; url: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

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
      const f = await api('meetingFile', { id: meeting.id, attachmentId: id })
      setOpened({ id, mime: f.mime, url: receiptUrl(f.mime, f.data) })
    })

  function add(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    void run('add', async () => {
      await api('addAttachment', { id: meeting.id, name: file.name, file: await prepareReceipt(file) })
      await onChanged()
    })
  }

  const remove = (id: string, name: string) =>
    confirm(`確定移除「${name}」？`) &&
    void run(id, async () => {
      await api('removeAttachment', { id: meeting.id, attachmentId: id })
      await onChanged()
    })

  const files = [...(meeting.hasPdf ? [{ id: 'pdf', name: '會議紀錄 PDF', canRemove: false }] : []), ...meeting.attachments]
  if (!files.length && !meeting.can.record) return null

  return (
    <Section title={meeting.hasPdf ? '文件與附件' : '附件'}>
      <div className="flex flex-col gap-3">
        {files.map((f) => (
          <div key={f.id} className="flex flex-col gap-2">
            <div className="flex items-center gap-1">
              {opened?.id === f.id && opened.mime === 'application/pdf' ? (
                <a href={opened.url} target="_blank" rel="noreferrer" className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border text-sm font-medium text-primary">
                  <FileText className="size-4" aria-hidden /> 開啟 {f.name}
                </a>
              ) : (
                <Button className="min-w-0 flex-1" loading={busy === f.id} disabled={!!busy} onClick={() => open(f.id)}>
                  <span className="truncate">查看 {f.name}</span>
                </Button>
              )}
              {f.canRemove && (
                <button aria-label={`移除 ${f.name}`} disabled={!!busy} onClick={() => remove(f.id, f.name)} className="grid size-11 place-items-center text-muted-foreground">
                  <X className="size-5" />
                </button>
              )}
            </div>
            {opened?.id === f.id && opened.mime !== 'application/pdf' && <img src={opened.url} alt={f.name} className="w-full rounded-xl border" />}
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
