import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { Button, Card, Field, Notice, Select, TextArea } from '@/components/ui'
import { api } from '@/lib/api'
import { VENDOR_TYPES, type SectionKey } from '@/lib/info'
import { UNITS, type Info, type InfoSections, type Vendor } from '@/lib/types'
import { errorText } from '@/lib/useApi'

type Props = { section: SectionKey; info: Info; onCancel: () => void; onSaved: () => Promise<void> }

const BLANK: Vendor = { type: '', name: '', contact: '', phone: '', note: '' }

/** 委員更新社區資訊的表單 */
export function InfoForm({ section, info, onCancel, onSaved }: Props) {
  const [draft, setDraft] = useState<InfoSections>({ gate: info.gate, vendors: info.vendors.length ? info.vendors : [BLANK], bank: info.bank, areas: info.areas, lock: info.lock, cars: info.cars })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (section === 'bank' && !confirm(`請核對帳號：${draft.bank.account}\n住戶會依照這個帳號匯款，確定更新？`)) return
    setBusy(true)
    setError('')
    try {
      await api('saveInfo', { section, value: draft[section] })
      await onSaved()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  /** 綁定一個欄位；K 是物件型的項目 */
  function bind<K extends Exclude<SectionKey, 'vendors'>>(key: K, name: string) {
    const values = draft[key] as Record<string, string>
    return {
      name,
      value: values[name] ?? '',
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = e.target.value
        setDraft((d) => ({ ...d, [key]: { ...d[key], [name]: value } }))
      },
    }
  }

  const setVendor = (index: number, changes: Partial<Vendor>) => setDraft((d) => ({ ...d, vendors: d.vendors.map((v, i) => (i === index ? { ...v, ...changes } : v)) }))

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {section === 'gate' && (
        <>
          <Field label="柵門密碼" required maxLength={60} autoComplete="off" {...bind('gate', 'code')} />
          <TextArea label="說明（選填）" maxLength={200} placeholder="例如：輸入後按 #" {...bind('gate', 'note')} />
        </>
      )}
      {section === 'bank' && (
        <>
          <Field label="銀行名稱" required maxLength={30} {...bind('bank', 'bankName')} />
          <Field label="銀行代碼" required inputMode="numeric" maxLength={3} hint="3 碼數字" {...bind('bank', 'bankCode')} />
          <Field label="帳號" required inputMode="numeric" maxLength={24} {...bind('bank', 'account')} />
          <Field label="戶名" required maxLength={50} {...bind('bank', 'accountName')} />
          <TextArea label="說明（選填）" maxLength={200} {...bind('bank', 'note')} />
        </>
      )}
      {section === 'lock' && (
        <>
          <TextArea label="設定步驟" rows={10} maxLength={2000} {...bind('lock', 'text')} />
          <Field label="影片或文件連結（選填）" type="url" placeholder="https://" {...bind('lock', 'url')} />
        </>
      )}
      {(section === 'areas' || section === 'cars') && (
        <>
          {section === 'cars' && <p className="text-sm text-muted-foreground">填車位編號，還不確定的可以先留空。</p>}
          <div className="grid grid-cols-3 gap-3">
            {UNITS.map((u) => (
              <Field key={u} label={u} required={section === 'areas'} inputMode={section === 'areas' ? 'decimal' : undefined} maxLength={section === 'areas' ? 6 : 10} {...bind(section, u)} />
            ))}
          </div>
        </>
      )}
      {section === 'vendors' && (
        <>
          {draft.vendors.map((v, i) => (
            <Card key={i} className="flex flex-col gap-3">
              <Select label="類別" name={`type-${i}`} required placeholder="請選擇" options={VENDOR_TYPES} value={v.type} onChange={(e) => setVendor(i, { type: e.target.value })} />
              <Field label="廠商名稱" name={`name-${i}`} required maxLength={40} value={v.name} onChange={(e) => setVendor(i, { name: e.target.value })} />
              <Field label="聯絡人（選填）" name={`contact-${i}`} maxLength={30} value={v.contact} onChange={(e) => setVendor(i, { contact: e.target.value })} />
              <Field label="電話（選填）" name={`phone-${i}`} type="tel" maxLength={30} value={v.phone} onChange={(e) => setVendor(i, { phone: e.target.value })} />
              <Field label="說明（選填）" name={`note-${i}`} maxLength={200} value={v.note} onChange={(e) => setVendor(i, { note: e.target.value })} />
              <Button type="button" variant="ghost" className="text-destructive" onClick={() => setDraft((d) => ({ ...d, vendors: d.vendors.filter((_, j) => j !== i) }))}>
                移除這家廠商
              </Button>
            </Card>
          ))}
          {draft.vendors.length < 30 && (
            <Button type="button" onClick={() => setDraft((d) => ({ ...d, vendors: [...d.vendors, BLANK] }))}>
              <Plus className="size-4" aria-hidden /> 新增廠商
            </Button>
          )}
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid grid-cols-2 gap-3">
        <Button type="button" disabled={busy} onClick={onCancel}>
          取消
        </Button>
        <Button type="submit" variant="primary" loading={busy}>
          儲存
        </Button>
      </div>
    </form>
  )
}
