import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, Crown, MoreHorizontal, Phone, Send, UserPlus } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import { liffLink } from '@/lib/liff'
import { useMe } from '@/lib/session'
import { RELATION_LABEL, type Invite, type MemberView } from '@/lib/types'
import { Badge, Button, Card, Field, Notice, Page } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'

/** 我的住戶：成員列表、邀請成員、戶長管理、編輯自己的資料 */
export default function Household() {
  const { me, setMe, refresh } = useMe()
  const [members, setMembers] = useState<MemberView[] | null>(null)
  const [error, setError] = useState('')
  const [invite, setInvite] = useState<Invite | null>(null)
  const [inviting, setInviting] = useState(false)
  const [menuFor, setMenuFor] = useState<MemberView | null>(null)
  const [editing, setEditing] = useState(false)

  const unit = me.member!.unit
  const isHead = me.member!.isHead

  useEffect(() => {
    api('members')
      .then((r) => setMembers(r.members))
      .catch((err) => setError(err instanceof ApiError ? err.message : '讀取失敗'))
  }, [])

  async function act(fn: () => Promise<{ members: MemberView[] }>, after?: () => Promise<void>) {
    setError('')
    try {
      const r = await fn()
      setMembers(r.members)
      setMenuFor(null)
      if (after) await after()
    } catch (err) {
      setMenuFor(null)
      setError(err instanceof ApiError ? err.message : '操作失敗')
    }
  }

  async function createInvite() {
    setInviting(true)
    setError('')
    try {
      setInvite(await api('createInvite'))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '無法產生邀請')
    } finally {
      setInviting(false)
    }
  }

  return (
    <Page title={`${unit} 住戶`} subtitle={isHead ? '你是這一戶的戶長，可以邀請家人或租客加入。' : '成員由戶長管理。'}>
      {error && (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {isHead && (
        <Button variant="primary" className="mb-6 w-full" loading={inviting} onClick={createInvite}>
          <UserPlus className="size-4" /> 邀請成員
        </Button>
      )}

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">成員</h2>
      {!members ? (
        <div className="flex flex-col gap-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {members.map((m) => (
            <li key={m.userId}>
              <Card className="flex items-center gap-3 py-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary font-medium text-primary">{m.name.slice(0, 1)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{m.name}</span>
                    {m.userId === me.userId && <span className="text-xs text-muted-foreground">（你）</span>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge>{RELATION_LABEL[m.relation]}</Badge>
                    {m.isHead && <Badge tone="primary">戶長</Badge>}
                    {m.isContact && <Badge tone="accent">通訊錄聯絡人</Badge>}
                  </div>
                </div>
                {isHead && m.userId !== me.userId && (
                  <button aria-label={`管理 ${m.name}`} onClick={() => setMenuFor(m)} className="rounded-md p-2 text-muted-foreground hover:bg-muted">
                    <MoreHorizontal className="size-5" />
                  </button>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Button variant="ghost" className="mt-6 w-full" onClick={() => setEditing(true)}>
        編輯我的姓名與電話
      </Button>

      <Sheet open={!!invite} onClose={() => setInvite(null)} title="邀請成員">
        {invite && <InvitePanel invite={invite} />}
      </Sheet>

      <Sheet open={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.name ?? ''}>
        {menuFor && (
          <div className="flex flex-col gap-2">
            {!menuFor.isContact && (
              <Button onClick={() => act(() => api('setContact', { userId: menuFor.userId }))}>
                <Phone className="size-4" /> 設為通訊錄聯絡人
              </Button>
            )}
            <Button
              onClick={() => {
                if (confirm(`確定把戶長轉給 ${menuFor.name}？轉移後你就不能再管理成員。`))
                  void act(() => api('transferHead', { userId: menuFor.userId }), refresh)
              }}
            >
              <Crown className="size-4" /> 轉為戶長
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm(`確定把 ${menuFor.name} 移出 ${unit}？`)) void act(() => api('removeMember', { userId: menuFor.userId }))
              }}
            >
              移除成員
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet open={editing} onClose={() => setEditing(false)} title="我的資料">
        <ProfileForm
          name={me.member!.name}
          phone={me.member!.phone}
          onSaved={(next) => {
            setMe(next)
            setEditing(false)
            void api('members').then((r) => setMembers(r.members))
          }}
        />
      </Sheet>
    </Page>
  )
}

function InvitePanel({ invite }: { invite: Invite }) {
  const link = liffLink({ invite: invite.token })
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setQr)
  }, [link])

  const message = `邀請你加入樂澤居 ${invite.unit} 的住戶系統，用 LINE 打開這個連結：\n${link}`
  const expires = new Date(invite.expiresAt).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' })

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="rounded-xl bg-white p-3">{qr ? <img src={qr} alt="邀請 QR Code" className="size-52" /> : <div className="size-52" />}</div>
      <p className="text-center text-sm text-muted-foreground">
        對方用 LINE 掃描或打開連結即可加入。
        <br />
        這個邀請只能用一次，{expires} 前有效。
      </p>
      <div className="grid w-full grid-cols-2 gap-2">
        <Button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link)
              setCopied(true)
            } catch {
              prompt('複製這個連結', link)
            }
          }}
        >
          <Copy className="size-4" /> {copied ? '已複製' : '複製連結'}
        </Button>
        <Button variant="primary" onClick={() => window.open(`https://line.me/R/share?text=${encodeURIComponent(message)}`, '_blank')}>
          <Send className="size-4" /> 用 LINE 傳送
        </Button>
      </div>
    </div>
  )
}

function ProfileForm({ name: initialName, phone: initialPhone, onSaved }: { name: string; phone: string; onSaved: (me: Awaited<ReturnType<typeof api<'updateProfile'>>>) => void }) {
  const [name, setName] = useState(initialName)
  const [phone, setPhone] = useState(initialPhone)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError('')
        try {
          onSaved(await api('updateProfile', { name, phone }))
        } catch (err) {
          setError(err instanceof ApiError ? err.message : '儲存失敗')
        } finally {
          setBusy(false)
        }
      }}
    >
      <Field label="姓名" name="name" value={name} onChange={(e) => setName(e.target.value)} />
      <Field label="手機" name="phone" type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>
        儲存
      </Button>
    </form>
  )
}
