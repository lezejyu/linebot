export type Relation = 'owner' | 'family' | 'tenant'

export type Position = '主任委員' | '財務委員' | '監察委員'

export type MemberView = {
  userId: string
  name: string
  phone: string
  relation: Relation
  isHead: boolean
  isContact: boolean
  joinedAt: string
}

export type Me = {
  userId: string
  lineName: string
  member: (MemberView & { unit: string }) | null
  positions: Position[]
  isAdmin: boolean
}

export type InviteInfo = { unit: string; headName: string; expiresAt: string; alreadyMember: boolean }
export type Invite = { token: string; unit: string; expiresAt: string }
export type MembersResult = { unit: string; members: MemberView[] }
export type DirectoryEntry = { unit: string; name: string; phone: string; relation: Relation | '' }
export type AdminHousehold = {
  unit: string
  headName: string
  memberCount: number
  codePending: boolean
  codeIssuedAt: string
}
export type AdminPositions = {
  positions: { position: Position; userId: string; since: string }[]
  members: { userId: string; unit: string; name: string }[]
}

/** RM 繳款、CR 請款、RE 出帳 */
export type EntryKind = 'RM' | 'CR' | 'RE'
export type EntryStatus = 'pending' | 'confirmed' | 'returned' | 'review' | 'paying' | 'rejected' | 'closed' | 'cancelled'
export type Period = { key: string; label: string }
export type FeeState = 'none' | 'pending' | 'confirmed'
export type Entry = {
  id: string
  kind: EntryKind
  unit: string
  name: string
  item: string
  periods: Period[]
  detail: string
  amount: number
  date: string
  status: EntryStatus
  reason: string
  createdAt: string
}
export type EntryDetail = Entry & {
  last5: string
  accountHint: string
  receipts: { name: string; mime: string }[]
  can: { confirm: boolean; review: boolean; pay: boolean; cancel: boolean }
}
export type Opening = { date: string; amount: number }
export type FinanceHome = {
  open: boolean
  openingDate: string
  balance: number | null
  fee: number
  currentPeriod: string
  periods: (Period & { state: FeeState })[]
  mine: Entry[]
  todo: { confirm: Entry[]; review: Entry[]; pay: Entry[] }
}
export type LedgerRow = Pick<Entry, 'id' | 'kind' | 'unit' | 'item' | 'periods' | 'detail' | 'amount' | 'date'>
export type Ledger = { year: string; years: string[]; opening: Opening; rows: LedgerRow[] }
export type FeeStatus = { opening: Opening | null; period: string; periods: Period[]; units: { unit: string; fee: number; state: FeeState }[] }
export type ReceiptUpload = { mime: string; data: string }
export type PaymentInput = { requestId: string; item: string; periods: string[]; detail: string; amount: string; paidOn: string; last5: string }
export type ExpenseInput = {
  requestId: string
  kind: 'CR' | 'RE'
  item: string
  detail: string
  amount: string
  spentOn: string
  bankName: string
  bankCode: string
  account: string
  accountName: string
  receipts: ReceiptUpload[]
}

/** 與 gas/Finance.gs 的清單一致，後端會再檢查一次 */
export const PAY_ITEMS = ['管理費', '其他']
export const EXPENSE_ITEMS = ['清潔費', '維修費', '耗材費', '電梯保養費', '垃圾清運費', '其他']

export type IssuedCode = { unit: string; code: string }

/** 前端呼叫的所有 API；名稱與參數對應 gas/Code.gs 的 ACTIONS */
export type Api = {
  me: () => Me
  register: (p: { code: string; name: string; phone: string }) => Me
  inviteInfo: (p: { token: string }) => InviteInfo
  createInvite: () => Invite
  acceptInvite: (p: { token: string; name: string; phone: string; relation: 'family' | 'tenant' }) => Me
  members: () => MembersResult
  removeMember: (p: { userId: string }) => MembersResult
  transferHead: (p: { userId: string }) => MembersResult
  setContact: (p: { userId: string }) => MembersResult
  updateProfile: (p: { name: string; phone: string }) => Me
  directory: () => DirectoryEntry[]
  adminHouseholds: () => AdminHousehold[]
  adminIssueCodes: (p: { units: string[] }) => { issued: IssuedCode[] }
  adminResetHousehold: (p: { unit: string; confirm: string }) => { unit: string; code: string; removedCount: number }
  adminPositions: () => AdminPositions
  adminSetPosition: (p: { position: Position; userId: string }) => { position: Position; name: string; unit: string }
  financeHome: () => FinanceHome
  ledger: (p: { year: string }) => Ledger
  entryDetail: (p: { id: string }) => EntryDetail
  submitPayment: (p: PaymentInput) => { id: string }
  submitExpense: (p: ExpenseInput) => { id: string }
  cancelEntry: (p: { id: string }) => { id: string; status: EntryStatus }
  decidePayment: (p: { id: string; approve: boolean; reason: string }) => { id: string; status: EntryStatus }
  reviewExpense: (p: { id: string; approve: boolean; reason: string }) => { id: string; status: EntryStatus }
  payoutInfo: (p: { id: string }) => { bankName: string; bankCode: string; account: string; accountName: string }
  completePayout: (p: { id: string }) => { id: string; status: EntryStatus }
  receipt: (p: { id: string; index: number }) => { name: string; mime: string; data: string }
  feeStatus: (p: { period: string }) => FeeStatus
  setFee: (p: { unit: string; amount: string }) => { unit: string; amount: number }
  setOpening: (p: { amount: string; date: string }) => Opening
}

export const RELATION_LABEL: Record<Relation, string> = { owner: '屋主', family: '家人', tenant: '租客' }
