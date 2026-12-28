import { useState } from 'react'
import { Button, Card, Loading, Notice, Page, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { useSession } from '@/lib/session'
import type { AdminPositions as Data, Position } from '@/lib/types'
import { errorText, useApi } from '@/lib/useApi'

/** 系統管理員：指定三個委員職位。會議模組完成後改由「管委會輪替」定稿觸發 */
export default function AdminPositions() {
  const { data, error, reload } = useApi('adminPositions')
  return (
    <Page title="委員職位設定" subtitle="只能選已經登記的住戶。儲存後，前一任的權限會立即移除。">
      {error && <Notice tone="error">{error}</Notice>}
      {!data ? (
        !error && <Loading />
      ) : (
        <div className="flex flex-col gap-4">
          {data.positions.map((p) => (
            <PositionCard key={p.position + p.userId} position={p.position} current={p.userId} members={data.members} onSaved={reload} />
          ))}
        </div>
      )}
    </Page>
  )
}

function PositionCard({ position, current, members, onSaved }: { position: Position; current: string; members: Data['members']; onSaved: () => Promise<void> }) {
  const { refresh } = useSession()
  const [userId, setUserId] = useState(members.some((m) => m.userId === current) ? current : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    const name = members.find((m) => m.userId === userId)
    if (!name || !confirm(`確定由 ${name.unit} ${name.name} 擔任${position}？`)) return
    setBusy(true)
    setError('')
    try {
      await api('adminSetPosition', { position, userId })
      await refresh() // 管理員改到自己的職位時，首頁要跟著更新
      await onSaved()
    } catch (err) {
      setError(errorText(err))
    }
    setBusy(false)
  }

  return (
    <Card>
      <Select
        label={position}
        name={position}
        placeholder="尚未指定"
        value={userId}
        onChange={(e) => setUserId(e.target.value)}
        options={members.map((m) => ({ value: m.userId, label: `${m.unit} ${m.name}` }))}
        error={error}
      />
      {userId !== current && userId && (
        <Button variant="primary" className="mt-3 w-full" loading={busy} onClick={save}>
          儲存
        </Button>
      )}
    </Card>
  )
}
