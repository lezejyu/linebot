import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { Bike, Building2, ChevronRight, ReceiptText } from 'lucide-react'
import { useSession } from '@/lib/session'

const MODULES = [
  {
    to: '/finance',
    title: '財務報帳',
    desc: '繳款回報、請款申請、審核與撥款',
    icon: ReceiptText,
  },
  {
    to: '/parking',
    title: '機車格抽籤',
    desc: '年度抽籤、車位圖、交換申請',
    icon: Bike,
  },
  {
    to: '/info',
    title: '社區資訊',
    desc: '車位表、廠商窗口、住戶聯絡',
    icon: Building2,
  },
] as const

function greeting(hour: number) {
  if (hour < 5) return '夜深了'
  if (hour < 11) return '早安'
  if (hour < 14) return '午安'
  if (hour < 18) return '下午好'
  return '晚安'
}

export default function Home() {
  const state = useSession()
  const reduce = useReducedMotion()
  const name = state.status === 'ready' ? state.session.profile.displayName : ''

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-14 pb-10">
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <p className="text-sm font-medium tracking-[0.2em] text-primary">樂澤居 · LEZEJYU</p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight">
          {greeting(new Date().getHours())}
          {name && (
            <>
              ，<br />
              {name}
            </>
          )}
        </h1>
        {state.status === 'ready' && state.session.mock && (
          <p className="mt-3 inline-block rounded-full bg-accent px-3 py-1 text-xs text-accent-foreground">
            開發模式：未設定 LIFF ID，使用測試帳號
          </p>
        )}
      </motion.header>

      <motion.ul
        className="mt-10 flex flex-col gap-3"
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } } }}
      >
        {MODULES.map(({ to, title, desc, icon: Icon }) => (
          <motion.li
            key={to}
            variants={{
              hidden: reduce ? { opacity: 1 } : { opacity: 0, y: 16 },
              show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
            }}
          >
            <motion.div whileTap={reduce ? undefined : { scale: 0.98 }}>
              <Link
                to={to}
                className="group flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                  <Icon className="size-6" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{title}</span>
                  <span className="block truncate text-sm text-muted-foreground">{desc}</span>
                </span>
                <ChevronRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </motion.div>
          </motion.li>
        ))}
      </motion.ul>

      <p className="mt-auto pt-12 text-center text-xs text-muted-foreground">樂澤居管理委員會</p>
    </div>
  )
}
