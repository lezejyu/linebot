import { NavLink } from 'react-router-dom'
import { Bike, Building2, House, ReceiptText, UsersRound } from 'lucide-react'
import { cn } from '@/lib/utils'

const TABS = [
  { to: '/', label: '首頁', icon: House },
  { to: '/finance', label: '財務', icon: ReceiptText },
  { to: '/meetings', label: '會議', icon: UsersRound },
  { to: '/parking', label: '車位', icon: Bike },
  { to: '/info', label: '社區', icon: Building2 },
]

/** 底部固定導覽列。viewTransitionName 讓它在換頁動畫時留在原位 */
export function BottomNav() {
  return (
    <nav
      aria-label="主要功能"
      style={{ viewTransitionName: 'bottom-nav' }}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ to, label, icon: Icon }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex h-16 flex-col items-center justify-center gap-1 text-xs transition-colors',
                  isActive ? 'font-medium text-primary' : 'text-muted-foreground',
                )
              }
            >
              <Icon className="size-5.5" strokeWidth={1.75} aria-hidden />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
