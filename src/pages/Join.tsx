import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, ApiError } from '@/lib/api'
import { useMe } from '@/lib/session'
import type { InviteInfo } from '@/lib/types'
import { Button, Field, Notice, Page } from '@/components/ui'
import { cn } from '@/lib/utils'

/** 家人或租客透過戶長的邀請連結加入 */
export default function Join({ token, onDone }: { token: string; onDone: () => void }) {
  const { setMe } = useMe()
  const navigate = useNavigate()
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [relation, setRelation] = useState<'family' | 'tenant'>('family')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('inviteInfo', { token })
      .then(setInfo)
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : '無法讀取邀請'))
  }, [token])

  function finish() {
    onDone()
    navigate('/', { replace: true })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = '請輸入姓名'
    const p = phone.replace(/[\s-]/g, '')
    if (p && !/^09\d{8}$/.test(p)) next.phone = '請輸入 09 開頭的 10 碼手機號碼，或留空'
    setErrors(next)
    setServerError('')
    if (Object.keys(next).length) return

    setBusy(true)
    try {
      setMe(await api('acceptInvite', { token, name, phone, relation }))
      finish()
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : '加入失敗，請稍後再試')
    } finally {
      setBusy(false)
    }
  }

  if (loadError) {
    return (
      <Page title="無法加入" back={false}>
        <Notice tone="error">{loadError}</Notice>
        <Button className="mt-6 w-full" onClick={finish}>
          回到首頁
        </Button>
      </Page>
    )
  }

  if (!info) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  if (info.alreadyMember) {
    return (
      <Page title="你已經是住戶成員" back={false}>
        <p className="text-muted-foreground">一個 LINE 帳號只能屬於一戶。如果要換戶，請先請原戶長把你移除。</p>
        <Button className="mt-6 w-full" onClick={finish}>
          回到首頁
        </Button>
      </Page>
    )
  }

  return (
    <Page
      title={`加入 ${info.unit}`}
      subtitle={info.headName ? `${info.headName} 邀請你加入 ${info.unit} 這一戶。` : `你受邀加入 ${info.unit} 這一戶。`}
      back={false}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div>
          <span className="mb-1.5 block text-sm font-medium">你是</span>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {(
              [
                ['family', '家人'],
                ['tenant', '租客'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={relation === value}
                onClick={() => setRelation(value)}
                className={cn(
                  'h-11 rounded-lg border text-sm font-medium transition-colors',
                  relation === value ? 'border-primary bg-secondary text-primary' : 'bg-card text-muted-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <Field label="姓名" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Field
          label="手機（選填）"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="0912345678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
          hint="戶長若把你設為通訊錄聯絡人，鄰居會看到這支電話。"
        />
        {relation === 'tenant' && (
          <Notice>租客開會時可以簽到，但依規定需要屋主的書面委託，出席會記為代理。</Notice>
        )}
        {serverError && <Notice tone="error">{serverError}</Notice>}
        <Button type="submit" variant="primary" loading={busy} className="mt-2">
          加入
        </Button>
      </form>
    </Page>
  )
}
