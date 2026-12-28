import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui'

/** 一列功能：有 to 才能點，沒有代表還在開發 */
export function LinkRow({ to, title, desc, icon: Icon }: { to?: string; title: string; desc: string; icon: LucideIcon }) {
  const body = (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
        <Icon className="size-5.5" strokeWidth={1.75} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{desc}</span>
      </span>
      {to ? <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden /> : <Badge>開發中</Badge>}
    </>
  )
  if (!to) return <div className="flex items-center gap-4 rounded-xl border border-dashed p-4">{body}</div>
  return (
    <Link to={to} className="flex items-center gap-4 rounded-xl border bg-card p-4 transition-[border-color,transform] hover:border-primary/40 active:scale-[0.98]">
      {body}
    </Link>
  )
}
