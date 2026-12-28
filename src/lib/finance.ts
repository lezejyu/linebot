import type { EntryKind, EntryStatus, FeeState, LedgerRow } from './types'

export const money = (n: number) => `NT$ ${n.toLocaleString('en-US')}`

export const KIND_LABEL: Record<EntryKind, string> = { RM: '繳款', CR: '請款', RE: '出帳' }

type Tone = 'muted' | 'primary' | 'accent' | 'danger'

export const STATUS: Record<EntryStatus, { label: string; tone: Tone }> = {
  pending: { label: '待確認', tone: 'accent' },
  confirmed: { label: '已入帳', tone: 'primary' },
  returned: { label: '已退回', tone: 'danger' },
  review: { label: '待審核', tone: 'accent' },
  paying: { label: '待撥款', tone: 'accent' },
  rejected: { label: '已駁回', tone: 'danger' },
  closed: { label: '已結案', tone: 'primary' },
  cancelled: { label: '已撤回', tone: 'muted' },
}

export const FEE_STATE: Record<FeeState, { label: string; tone: Tone }> = {
  none: { label: '未繳', tone: 'muted' },
  pending: { label: '待確認', tone: 'accent' },
  confirmed: { label: '已入帳', tone: 'primary' },
}

/** 列表用的一行說明：管理費顯示期別，其他顯示內容 */
export function summary(e: Pick<LedgerRow, 'periods' | 'detail'>) {
  return [e.periods.map((p) => p.label).join('、'), e.detail].filter(Boolean).join('・')
}

/** 使用者所在地的今天，yyyy-MM-dd */
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 金額欄位只留數字 */
export const digits = (s: string) => s.replace(/\D/g, '')
