import { useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, Phone } from 'lucide-react'
import { Navigate, useParams } from 'react-router-dom'
import { Button, Card, Loading, Notice, Page } from '@/components/ui'
import { CarMap } from '@/components/CarMap'
import { INFO_TITLE, isEditable, isEmpty, isInfoKey, telHref, type InfoKey } from '@/lib/info'
import { useMe } from '@/lib/session'
import { UNITS, type Info } from '@/lib/types'
import { useApi } from '@/lib/useApi'
import { InfoForm } from './InfoForm'

/** 社區資訊的單一項目：住戶查看，委員可以更新 */
export default function InfoPage() {
  const { section } = useParams()
  const { data, error, reload } = useApi('info')
  const [editing, setEditing] = useState(false)
  const [opening, setOpening] = useState(false)
  if (!isInfoKey(section)) return <Navigate to="/info" replace />

  /** 先讀到最新內容再開表單，避免用舊內容蓋掉別人剛更新的 */
  async function edit() {
    setOpening(true)
    await reload()
    setOpening(false)
    setEditing(true)
  }

  const canEdit = !!data && isEditable(section) && (section === 'bank' ? data.can.bank : data.can.edit)
  return (
    <Page title={INFO_TITLE[section]}>
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <Loading />}
      {data &&
        (editing && isEditable(section) ? (
          <InfoForm
            section={section}
            info={data}
            onCancel={() => setEditing(false)}
            onSaved={async () => {
              await reload()
              setEditing(false)
            }}
          />
        ) : (
          <div className="flex flex-col gap-6">
            {isEmpty(data, section) ? <Notice>{canEdit ? '還沒有內容，請按下方按鈕填寫。' : '管委會還沒有填寫這一項。'}</Notice> : <View section={section} info={data} />}
            {canEdit && <Button loading={opening} onClick={edit}>更新{INFO_TITLE[section]}</Button>}
            {section === 'bank' && data.can.edit && !data.can.bank && <p className="text-sm text-muted-foreground">匯款帳戶只有主委和財委可以更新。</p>}
          </div>
        ))}
    </Page>
  )
}

function View({ section, info }: { section: InfoKey; info: Info }) {
  const unit = useMe().me.member?.unit
  switch (section) {
    case 'gate':
      return (
        <Card className="flex flex-col gap-3">
          <p className="text-3xl font-semibold tracking-wide break-all tabular-nums">{info.gate.code}</p>
          <Note>{info.gate.note}</Note>
          <p className="text-sm text-muted-foreground">請不要轉傳給社區以外的人。</p>
        </Card>
      )
    case 'bank':
      return (
        <Card className="flex flex-col gap-4">
          <Line label="銀行">
            {info.bank.bankName}（{info.bank.bankCode}）
          </Line>
          <Line label="帳號">
            <span className="text-xl font-semibold break-all tabular-nums">{info.bank.account}</span>
          </Line>
          <Line label="戶名">{info.bank.accountName}</Line>
          <Note>{info.bank.note}</Note>
          <CopyButton text={info.bank.account} />
        </Card>
      )
    case 'lock':
      return (
        <Card className="flex flex-col gap-4">
          {info.lock.text && <p className="whitespace-pre-wrap break-words">{info.lock.text}</p>}
          {info.lock.url && (
            <a href={info.lock.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-secondary px-4 text-sm font-medium text-primary">
              <ExternalLink className="size-4" aria-hidden /> 開啟說明連結
            </a>
          )}
        </Card>
      )
    case 'vendors':
      return (
        <ul className="divide-y rounded-xl border bg-card">
          {info.vendors.map((v, i) => (
            <Contact key={i} label={v.type} name={v.name} detail={[v.contact, v.note].filter(Boolean).join('・')} phone={v.phone} />
          ))}
        </ul>
      )
    case 'officers':
      return (
        <ul className="divide-y rounded-xl border bg-card">
          {info.officers.map((o) => (
            <Contact key={o.position} label={o.position} name={o.name || '尚未設定'} detail={o.unit} phone={o.phone} />
          ))}
        </ul>
      )
    case 'cars':
      return (
        <Card className="flex flex-col gap-4">
          {unit && info.cars[unit] && (
            <p className="text-lg font-semibold">
              {unit} 的車位是 {info.cars[unit]} 號
            </p>
          )}
          <CarMap cars={info.cars} mine={unit} />
        </Card>
      )
    case 'areas':
      return (
        <ul className="divide-y rounded-xl border bg-card">
          {UNITS.map((u) => (
            <li key={u} className="flex justify-between px-4 py-3 tabular-nums">
              <span className="font-medium">{u}</span>
              <span>{info.areas[u]} 坪</span>
            </li>
          ))}
        </ul>
      )
  }
}

const Note = ({ children }: { children: string }) => (children ? <p className="whitespace-pre-wrap break-words text-sm">{children}</p> : null)

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p>{children}</p>
    </div>
  )
}

function Contact({ label, name, detail, phone }: { label: string; name: string; detail: string; phone: string }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-medium break-words">{name}</p>
        {detail && <p className="text-sm break-words text-muted-foreground">{detail}</p>}
      </div>
      {phone && (
        <a href={telHref(phone)} aria-label={`打電話給${name}`} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-secondary px-3 text-sm text-primary tabular-nums">
          <Phone className="size-3.5" aria-hidden />
          {phone.replace(/^(09\d{2})(\d{3})(\d{3})$/, '$1-$2-$3')}
        </a>
      )}
    </li>
  )
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'' | 'done' | 'failed'>('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('done')
    } catch {
      setState('failed')
    }
  }
  return (
    <Button onClick={copy}>
      {state === 'done' ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{state === 'done' ? '已複製帳號' : state === 'failed' ? '無法複製，請長按帳號' : '複製帳號'}</span>
    </Button>
  )
}
