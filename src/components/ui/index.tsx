import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', loading, className, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-[background-color,transform] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
        variant === 'primary' && 'bg-primary text-primary-foreground hover:bg-primary/90',
        variant === 'secondary' && 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        variant === 'ghost' && 'text-muted-foreground hover:bg-muted hover:text-foreground',
        variant === 'danger' && 'bg-destructive/10 text-destructive hover:bg-destructive/15',
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  )
})

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field({ label, hint, error, className, id, ...props }, ref) {
  const fieldId = id ?? props.name
  return (
    <label htmlFor={fieldId} className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input
        ref={ref}
        id={fieldId}
        className={cn(
          'h-11 w-full rounded-lg border bg-card px-3 text-base outline-none transition-shadow placeholder:text-muted-foreground/60 focus:border-primary focus:ring-3 focus:ring-ring/25',
          error && 'border-destructive',
          className,
        )}
        {...props}
      />
      {error ? (
        <span className="mt-1.5 block text-sm text-destructive">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-sm text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  )
})

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-xl border bg-card p-4', className)}>{children}</div>
}

/** 一般頁面外框：返回鍵、標題、說明、淡入動畫 */
export function Page({ title, subtitle, back = true, children }: { title: string; subtitle?: ReactNode; back?: boolean; children: ReactNode }) {
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  return (
    <motion.div
      className="mx-auto min-h-dvh max-w-md px-5 pt-10 pb-16"
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      {back && (
        <button
          onClick={() => navigate(-1)}
          className="-ml-2 mb-4 flex w-fit items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> 返回
        </button>
      )}
      <h1 className="text-2xl font-semibold">{title}</h1>
      {subtitle && <p className="mt-2 text-muted-foreground">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </motion.div>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success'; children: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-lg px-3 py-2.5 text-sm',
        tone === 'info' && 'bg-accent text-accent-foreground',
        tone === 'error' && 'bg-destructive/10 text-destructive',
        tone === 'success' && 'bg-secondary text-primary',
      )}
    >
      {children}
    </div>
  )
}

export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'primary' | 'accent' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        tone === 'muted' && 'bg-muted text-muted-foreground',
        tone === 'primary' && 'bg-secondary text-primary',
        tone === 'accent' && 'bg-accent text-accent-foreground',
      )}
    >
      {children}
    </span>
  )
}
