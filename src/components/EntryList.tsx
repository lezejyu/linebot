import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui'
import { money, STATUS, summary } from '@/lib/finance'
import type { Entry } from '@/lib/types'

/** 繳款、請款、出帳的清單；點進去看明細 */
export function EntryList({ entries, showUnit }: { entries: Entry[]; showUnit?: boolean }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {entries.map((e) => (
        <li key={e.id}>
          <Link to={`/finance/entry/${e.id}`} className="flex items-start justify-between gap-3 px-4 py-3.5 active:bg-muted">
            <span className="min-w-0">
              <span className="block font-medium">
                {showUnit && `${e.unit} `}
                {e.item}
              </span>
              <span className="block truncate text-sm text-muted-foreground">{summary(e) || e.id}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-medium tabular-nums">{money(e.amount)}</span>
              <Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
