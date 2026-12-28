import { motion, useReducedMotion } from 'motion/react'
import type { View } from '@/lib/roles'
import { cn } from '@/lib/utils'

const OPTIONS: { value: View; label: string }[] = [
  { value: 'resident', label: '住戶' },
  { value: 'committee', label: '委員' },
]

/** 首頁右上角的「住戶／委員」切換，只給委員看 */
export function ViewSwitch({ value, onChange }: { value: View; onChange: (view: View) => void }) {
  const reduce = useReducedMotion()
  return (
    <div role="group" aria-label="切換視角" className="flex shrink-0 rounded-full bg-secondary p-1">
      {OPTIONS.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative h-9 rounded-full px-4 text-sm font-medium transition-colors',
              active ? 'text-primary-foreground' : 'text-muted-foreground',
            )}
          >
            {active && (
              <motion.span
                layoutId="view-switch"
                className="absolute inset-0 rounded-full bg-primary"
                transition={reduce ? { duration: 0 } : { type: 'spring', damping: 32, stiffness: 420 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}
