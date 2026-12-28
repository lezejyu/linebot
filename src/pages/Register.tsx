import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api, ApiError } from '@/lib/api'
import { canManageHouseholds } from '@/lib/roles'
import { useMe } from '@/lib/session'
import { Button, Field, Notice, Page } from '@/components/ui'

/** 戶長（屋主）第一次登記：輸入主委發的一次性登記碼 */
export default function Register() {
  const { me, setMe } = useMe()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  const [busy, setBusy] = useState(false)

  if (me.member) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (code.replace(/[^a-z0-9]/gi, '').length !== 6) next.code = '登記碼是 6 個英數字，例如 K7Q-4MZ'
    if (!name.trim()) next.name = '請輸入姓名'
    if (!/^09\d{8}$/.test(phone.replace(/[\s-]/g, ''))) next.phone = '請輸入 09 開頭的 10 碼手機號碼'
    setErrors(next)
    setServerError('')
    if (Object.keys(next).length) return

    setBusy(true)
    try {
      setMe(await api('register', { code, name, phone }))
      navigate('/', { replace: true })
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : '登記失敗，請稍後再試')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title="住戶登記" subtitle="屋主請輸入管委會發給你的登記碼。登記碼只能使用一次。" back={false}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field
          label="登記碼"
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="K7Q-4MZ"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          error={errors.code}
          className="font-mono tracking-widest"
        />
        <Field label="姓名" name="name" autoComplete="name" placeholder="王小明" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Field
          label="手機"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="0912345678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
          hint="登記後，你的姓名與電話會顯示在住戶通訊錄，方便鄰居聯絡。"
        />
        {serverError && <Notice tone="error">{serverError}</Notice>}
        <Button type="submit" variant="primary" loading={busy} className="mt-2">
          完成登記
        </Button>
      </form>

      <div className="mt-10 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">我是家人或租客</p>
        <p className="mt-1">請戶長在系統裡按「邀請成員」，把連結傳給你，打開就能加入，不需要登記碼。</p>
      </div>

      {canManageHouseholds(me) && (
        <Link to="/admin/households" className="mt-4 block rounded-xl border p-4 text-sm">
          <span className="font-medium">系統管理員</span>
          <span className="mt-1 block text-muted-foreground">前往住戶登記管理，先替自己這一戶產生登記碼。</span>
        </Link>
      )}

      <p className="mt-8 break-all text-center text-xs text-muted-foreground/70">LINE ID：{me.userId}</p>
    </Page>
  )
}
