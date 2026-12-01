import { useEffect, useState } from 'react'
import { Phone } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import type { DirectoryEntry } from '@/lib/types'
import { Notice, Page } from '@/components/ui'

/** 住戶通訊錄：每戶一位聯絡人，點電話直接撥打 */
export default function Directory() {
  const [rows, setRows] = useState<DirectoryEntry[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('directory')
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : '讀取失敗'))
  }, [])

  return (
    <Page title="住戶通訊錄" subtitle="每戶顯示一位聯絡人，由戶長設定。">
      {error && <Notice tone="error">{error}</Notice>}
      {!rows && !error ? (
        <div className="h-96 animate-pulse rounded-xl bg-muted" />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows?.map((r) => (
            <li key={r.unit} className="flex items-center gap-3 px-4 py-3">
              <span className="w-10 font-mono font-medium">{r.unit}</span>
              <span className={r.name ? 'flex-1' : 'flex-1 text-muted-foreground'}>{r.name || '尚未登記'}</span>
              {r.phone && (
                <a href={`tel:${r.phone}`} className="flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-sm text-primary">
                  <Phone className="size-3.5" />
                  {r.phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1-$2-$3')}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Page>
  )
}
