import { useEffect, useState } from 'react'
import { Printer, RotateCcw } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import type { AdminHousehold, IssuedCode } from '@/lib/types'
import { Badge, Button, Field, Notice, Page } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

/** 主委／系統管理員：各戶登記狀態、產生並列印登記碼、房屋買賣時重設 */
export default function AdminHouseholds() {
  const [rows, setRows] = useState<AdminHousehold[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [issued, setIssued] = useState<IssuedCode[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetUnit, setResetUnit] = useState<string | null>(null)

  const load = () =>
    api('adminHouseholds')
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : '讀取失敗'))

  useEffect(() => {
    void load()
  }, [])

  const unregistered = rows?.filter((r) => !r.headName) ?? []

  async function issue() {
    setBusy(true)
    setError('')
    try {
      const r = await api('adminIssueCodes', { units: [...selected] })
      setIssued(r.issued)
      setSelected(new Set())
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '產生失敗')
    } finally {
      setBusy(false)
    }
  }

  function toggle(unit: string) {
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(unit)) n.delete(unit)
      else n.add(unit)
      return n
    })
  }

  return (
    <>
      <div className="print:hidden">
        <Page title="住戶登記管理" subtitle="為還沒有戶長的戶產生登記碼，印出後投入信箱。登記碼只會顯示這一次。">
          {error && (
            <div className="mb-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}

          {issued.length > 0 && (
            <div className="mb-6 rounded-xl border-2 border-primary/40 bg-secondary/50 p-4">
              <p className="font-medium">已產生 {issued.length} 組登記碼</p>
              <p className="mt-1 text-sm text-muted-foreground">離開這個頁面後就看不到明碼。遺失的話，重新產生一組即可，舊的會自動失效。</p>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {issued.map((i) => (
                  <li key={i.unit} className="rounded-lg bg-card px-3 py-2">
                    <div className="text-xs text-muted-foreground">{i.unit}</div>
                    <div className="font-mono text-lg tracking-widest">{i.code}</div>
                  </li>
                ))}
              </ul>
              <Button variant="primary" className="mt-4 w-full" onClick={() => window.print()}>
                <Printer className="size-4" /> 列印登記單
              </Button>
            </div>
          )}

          {!rows ? (
            <div className="h-80 animate-pulse rounded-xl bg-muted" />
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {rows.map((r) => {
                const canIssue = !r.headName
                return (
                  <li key={r.unit} className="flex items-center gap-3 px-4 py-3">
                    {canIssue ? (
                      <input
                        type="checkbox"
                        aria-label={`選取 ${r.unit}`}
                        checked={selected.has(r.unit)}
                        onChange={() => toggle(r.unit)}
                        className="size-5 accent-[var(--primary)]"
                      />
                    ) : (
                      <span className="size-5" />
                    )}
                    <span className="w-10 font-mono font-medium">{r.unit}</span>
                    <span className={cn('min-w-0 flex-1 truncate text-sm', !r.headName && 'text-muted-foreground')}>
                      {r.headName ? `${r.headName}・${r.memberCount} 人` : '尚未登記'}
                    </span>
                    {r.codePending && <Badge tone="accent">已發碼</Badge>}
                    <button
                      aria-label={`重設 ${r.unit}`}
                      onClick={() => setResetUnit(r.unit)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <RotateCcw className="size-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {unregistered.length > 0 && (
            <div className="sticky bottom-0 -mx-5 mt-4 flex gap-2 border-t bg-background/95 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
              <Button className="flex-1" onClick={() => setSelected(new Set(unregistered.map((r) => r.unit)))}>
                全選未登記（{unregistered.length}）
              </Button>
              <Button variant="primary" className="flex-1" disabled={!selected.size} loading={busy} onClick={issue}>
                產生登記碼{selected.size ? `（${selected.size}）` : ''}
              </Button>
            </div>
          )}
        </Page>
      </div>

      <PrintSlips codes={issued} />

      <ResetSheet
        key={resetUnit ?? 'none'}
        unit={resetUnit}
        onClose={() => setResetUnit(null)}
        onDone={(code) => {
          setIssued((prev) => [...prev.filter((p) => p.unit !== code.unit), code])
          setResetUnit(null)
          void load()
        }}
      />
    </>
  )
}

/** 房屋買賣：移除所有成員並發新的登記碼。需輸入戶別確認，避免誤按。 */
function ResetSheet({ unit, onClose, onDone }: { unit: string | null; onClose: () => void; onDone: (c: IssuedCode) => void }) {
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  return (
    <Sheet open={!!unit} onClose={onClose} title={`重設 ${unit ?? ''}`}>
      <p className="text-sm text-muted-foreground">房屋買賣或戶長失聯時使用。這一戶的所有成員會被移除，並產生新的登記碼交給新屋主。這個動作會記錄在稽核紀錄裡。</p>
      <div className="mt-4">
        <Field label={`輸入「${unit}」確認`} name="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <Button
        variant="danger"
        className="mt-4 w-full"
        disabled={confirm !== unit}
        loading={busy}
        onClick={async () => {
          if (!unit) return
          setBusy(true)
          try {
            const r = await api('adminResetHousehold', { unit, confirm })
            onDone({ unit: r.unit, code: r.code })
          } catch (err) {
            setError(err instanceof ApiError ? err.message : '重設失敗')
          } finally {
            setBusy(false)
          }
        }}
      >
        重設並產生新登記碼
      </Button>
    </Sheet>
  )
}

/** 只在列印時出現：每戶一張，可以剪下投入信箱 */
function PrintSlips({ codes }: { codes: IssuedCode[] }) {
  if (!codes.length) return null
  return (
    <div className="hidden print:block">
      <div className="grid grid-cols-2 gap-0">
        {codes.map((c) => (
          <div key={c.unit} className="break-inside-avoid border border-dashed border-neutral-400 p-6 text-black">
            <p className="text-sm">樂澤居社區住戶系統</p>
            <p className="mt-1 text-2xl font-semibold">{c.unit} 登記碼</p>
            <p className="mt-4 font-mono text-4xl tracking-[0.3em]">{c.code}</p>
            <ol className="mt-4 list-decimal pl-5 text-sm leading-relaxed">
              <li>加入社區 LINE 官方帳號為好友</li>
              <li>點選單裡的「住戶系統」</li>
              <li>屋主輸入上方登記碼完成登記</li>
              <li>家人或租客由屋主在系統內邀請</li>
            </ol>
            <p className="mt-3 text-xs">登記碼限用一次，請勿轉給他人。</p>
          </div>
        ))}
      </div>
    </div>
  )
}
