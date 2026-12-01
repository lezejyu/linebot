import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { Bike, Building2, ChevronRight, ContactRound, KeyRound, ReceiptText, Users } from 'lucide-react'
import { useMe } from '@/lib/session'
import { usingMockBackend } from '@/lib/api'
import { RELATION_LABEL } from '@/lib/types'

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
    desc: '車位表、廠商窗口、電子鎖說明',
    icon: Building2,
  },
  {
    to: '/directory',
    title: '住戶通訊錄',
    desc: '每戶一位聯絡人',
    icon: ContactRound,
  },
  {
    to: '/household',
    title: '我的住戶',
    desc: '成員、邀請家人或租客',
    icon: Users,
  },
]

function greeting(hour: number) {
  if (hour < 5) return '夜深了'
  if (hour < 11) return '早安'
  if (hour < 14) return '午安'
  if (hour < 18) return '下午好'
  return '晚安'
}

export default function Home() {
  const { me, liff } = useMe()
  const reduce = useReducedMotion()
  const member = me.member!
  const canAdmin = me.isAdmin || me.positions.includes('主任委員')
  const modules = canAdmin
    ? [...MODULES, { to: '/admin/households', title: '住戶登記管理', desc: '發放登記碼、房屋買賣重設', icon: KeyRound }]
    : MODULES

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
          ，<br />
          {member.name}
        </h1>
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-full bg-secondary px-2.5 py-1 font-medium text-primary">
            {member.unit}・{member.isHead ? '戶長' : RELATION_LABEL[member.relation]}
          </span>
          {me.positions.map((p) => (
            <span key={p} className="rounded-full bg-accent px-2.5 py-1 font-medium text-accent-foreground">
              {p}
            </span>
          ))}
          {(liff.mock || usingMockBackend) && (
            <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
              開發模式{liff.mock ? '・測試帳號' : ''}{usingMockBackend ? '・模擬資料' : ''}
            </span>
          )}
        </div>
      </motion.header>

      <motion.ul
        className="mt-10 flex flex-col gap-3"
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } } }}
      >
        {modules.map(({ to, title, desc, icon: Icon }) => (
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
