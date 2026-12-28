import { useState } from 'react'
import { Loading, Notice, Page, Select } from '@/components/ui'
import { KIND_LABEL, money, summary } from '@/lib/finance'
import { useApi } from '@/lib/useApi'

/** 收支明細：所有住戶可看，只列已入帳與已結案的款項 */
export default function LedgerPage() {
  const [year, setYear] = useState('')
  const { data, error } = useApi('ledger', { year })

  const sum = (income: boolean) => data?.rows.filter((r) => (r.kind === 'RM') === income).reduce((n, r) => n + r.amount, 0) ?? 0

  return (
    <Page title="收支明細" subtitle="只列已入帳與已結案的款項。">
      {error && <Notice tone="error">{error}</Notice>}
      {!data ? (
        !error && <Loading />
      ) : (
        <div className="flex flex-col gap-5">
          {data.years.length > 1 && <Select label="年度" name="year" value={data.year} onChange={(e) => setYear(e.target.value)} options={data.years} />}
          <dl className="grid grid-cols-2 gap-3">
            <Total label="收入" value={sum(true)} />
            <Total label="支出" value={sum(false)} />
          </dl>
          {data.rows.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {data.rows.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {r.unit} {r.item}
                    </span>
                    <span className="block text-sm text-muted-foreground">{summary(r)}</span>
                    <span className="block text-sm text-muted-foreground">
                      {r.date.replaceAll('-', '/')}・{KIND_LABEL[r.kind]} {r.id}
                    </span>
                  </span>
                  <span className={r.kind === 'RM' ? 'shrink-0 font-medium tabular-nums text-primary' : 'shrink-0 font-medium tabular-nums'}>
                    {r.kind === 'RM' ? '+' : '−'}
                    {r.amount.toLocaleString('en-US')}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{data.year} 年還沒有收支紀錄。</p>
          )}
          <p className="text-sm text-muted-foreground">
            起始餘額 {money(data.opening.amount)}（{data.opening.date.replaceAll('-', '/')}）
          </p>
        </div>
      )}
    </Page>
  )
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{money(value)}</dd>
    </div>
  )
}
