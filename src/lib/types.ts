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

export type MeetingType = 'general' | 'committee'
export type MeetingStatus = 'scheduled' | 'open' | 'review' | 'final' | 'cancelled'
export type Person = { userId: string; unit: string; name: string }
export type MeetingSummary = { id: string; type: MeetingType; title: string; date: string; time: string; place: string; status: MeetingStatus }
export type Meetings = { canCreate: boolean; offices: { meetingId: string; position: Position }[]; rows: (MeetingSummary & { needsMe: boolean })[] }
export type Attendance = { unit: string; userId: string; name: string; proxyBy: string; method: 'qr' | 'manual' }
export type Minute = {
  id: string
  section: string
  group: string
  content: string
  kind: '' | 'rotation' | 'lottery'
  yes: number | null
  no: number | null
  author: string
  canEdit: boolean
  rotation: (Person & { position: Position })[]
}
export type Meeting = MeetingSummary & {
  agenda: string
  nextMeeting: string
  sections: string[]
  recorders: Person[]
  attendance: Attendance[]
  minutes: Minute[]
  attachments: { id: string; name: string; mime: string; canRemove: boolean }[]
  approvals: { position: Position; decision: '' | 'approved' | 'returned'; name: string; reason: string }[]
  returned: { position: Position; reason: string } | null
  /** 這場會議的機車格抽籤狀態，沒有抽籤是空字串 */
  lottery: '' | 'open' | 'closed'
  hasPdf: boolean
  /** 剛定稿，文件還在背景產生 */
  pdfPending: boolean
  people: Person[]
  me: { unit: string; checkedIn: boolean }
  can: { manage: boolean; record: boolean; decide: boolean; rebuild: boolean; void: boolean }
}
export type MeetingInput = { date: string; time: string; place: string; agenda: string; recorders: string[] }
export type MinuteInput = { id: string; minuteId?: string; section: string; group: string; content: string; yes: string; no: string; rotation?: Record<Position, string> }
type LotteryView = { id: string; year: string; name: string; meetingId: string; lots: { unit: string; lot: number }[] }
export type Parking = {
  unit: string
  open: (LotteryView & { drawable: string[] }) | null
  result: (LotteryView & { isCurrent: boolean; needsImage: boolean }) | null
  years: { id: string; name: string }[]
  changes: { unit: string; lot: number; method: 'swap' | 'manual'; reason: string; at: string }[]
  swaps: { id: string; from: string; to: string; fromLot: number; toLot: number; status: 'asked' | 'agreed'; can: { respond: boolean; cancel: boolean; decide: boolean } }[]
  can: { start: string; manage: boolean; enter: boolean; void: boolean }
}
export type Vendor = { type: string; name: string; contact: string; phone: string; note: string }
/** 委員可以更新的社區資訊；areas 以戶別為 key */
export type InfoSections = {
  gate: { code: string; note: string }
  vendors: Vendor[]
  bank: { bankName: string; bankCode: string; account: string; accountName: string; note: string }
  areas: Record<string, string>
  lock: { text: string; url: string }
}
export type Info = InfoSections & {
  /** 固定的汽車車位，以戶別為 key */
  cars: Record<string, string>
  officers: { position: Position; name: string; unit: string; phone: string }[]
  can: { edit: boolean; bank: boolean }
}
type MeetingId = { id: string }

export const UNITS = ['2', '3', '4', '5'].flatMap((f) => ['1', '2', '3'].map((n) => `${f}-${n}`))
export const POSITIONS: Position[] = ['主任委員', '財務委員', '監察委員']

/** 與 gas/Finance.gs 的清單一致，後端會再檢查一次 */
export const PAY_ITEMS = ['管理費', '其他']
export const EXPENSE_ITEMS = ['清潔費', '維修費', '耗材費', '電梯保養費', '垃圾清運費', '其他']

export type IssuedCode = { unit: string; code: string }

/** 前端呼叫的所有 API；名稱與參數對應 gas/Code.gs 的 ACTIONS */
export type ArchiveYear = {
  year: string
  status: 'none' | 'running' | 'done' | 'failed'
  finishedAt: string
  /** Drive 資料夾，要登入社區公用 Google 帳號才打得開 */
  url: string
  counts: { claims?: number; vendors?: number; meetings?: number; lotteries?: number; payments?: number; expenses?: number; audit?: number } | null
  /** 還沒定稿或缺文件、這次沒有歸檔的會議 */
  waiting: string[]
  /** 失敗的項目 */
  errors: string[]
}

export type Archive = { firstAutoYear: number; years: ArchiveYear[] }

export type Api = {
  me: () => Me
  /** 一次讀取多項，只接受讀取的動作 */
  batch: (p: { calls: { action: string; payload?: unknown }[] }) => ({ ok: true; data: unknown } | { ok: false; code: string; message: string })[]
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
  adminArchive: () => Archive
  adminRunArchive: (p: { year: string }) => Archive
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
  meetings: () => Meetings
  meetingPeople: () => Person[]
  meeting: (p: MeetingId) => Meeting
  createMeeting: (p: MeetingInput & { type: MeetingType; requestId: string }) => MeetingId
  updateMeeting: (p: MeetingId & Partial<MeetingInput>) => MeetingId
  setNextMeeting: (p: MeetingId & { text: string }) => MeetingId
  startMeeting: (p: MeetingId) => MeetingId & { status: MeetingStatus }
  cancelMeeting: (p: MeetingId) => MeetingId & { status: MeetingStatus }
  meetingQr: (p: MeetingId) => { url: string; refreshIn: number; present: number }
  checkIn: (p: MeetingId & { token: string }) => MeetingId & { unit: string; already: boolean }
  setProxies: (p: MeetingId & { units: string[] }) => { units: string[] }
  setAttendance: (p: MeetingId & { unit?: string; userId?: string; present: boolean; proxyBy?: string }) => MeetingId
  saveMinute: (p: MinuteInput) => MeetingId
  deleteMinute: (p: MeetingId & { minuteId: string }) => MeetingId
  addAttachment: (p: MeetingId & { name: string; file: ReceiptUpload }) => MeetingId
  removeAttachment: (p: MeetingId & { attachmentId: string }) => MeetingId
  meetingFile: (p: MeetingId & { attachmentId: string }) => { name: string; mime: string; data: string }
  submitMeeting: (p: MeetingId) => MeetingId & { status: MeetingStatus }
  decideMeeting: (p: MeetingId & { approve: boolean; reason: string }) => MeetingId & { status: MeetingStatus }
  rebuildMeetingDoc: (p: MeetingId) => MeetingId
  acceptPosition: (p: MeetingId & { position: Position }) => Me
  adminVoidMeeting: (p: MeetingId & { reason: string }) => MeetingId
  info: () => Info
  saveInfo: (p: { section: keyof InfoSections; value: InfoSections[keyof InfoSections] }) => { section: string }
  parking: (p: { id: string }) => Parking
  startLottery: (p: { meetingId: string; year: string }) => { id: string }
  drawLot: (p: { id: string; unit: string }) => { unit: string; lot: number; already: boolean }
  closeLottery: (p: { id: string }) => { id: string }
  saveLotteryImage: (p: { id: string; file: ReceiptUpload }) => { id: string }
  enterLottery: (p: { year: string; lots: Record<string, string> }) => { id: string }
  voidLottery: (p: { id: string; reason: string }) => { id: string }
  requestSwap: (p: { id: string; unit: string }) => { id: string }
  respondSwap: (p: { id: string; approve: boolean }) => { id: string }
  cancelSwap: (p: { id: string }) => { id: string }
  decideSwap: (p: { id: string; approve: boolean }) => { id: string }
  setLot: (p: { id: string; unit: string; lot: number; reason: string }) => { id: string }
}

export const RELATION_LABEL: Record<Relation, string> = { owner: '屋主', family: '家人', tenant: '租客' }
