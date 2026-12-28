/**
 * 開發用的模擬後端：沒有設定 VITE_GAS_URL 時使用，資料存在瀏覽器的 localStorage。
 * 規則盡量與 gas/Households.gs 一致，但只供畫面開發，不代表正式行為。
 * 網址加上 ?mockUser=名字 可以切換成另一個測試帳號（例如測試邀請家人加入）。
 * 名字用職位（例如 ?mockUser=財務委員）就會有該職位；?mockUser=系統管理員 則是沒有職位的管理員。
 */
import type { MemberView, Position, Relation } from './types'

const UNITS = ['2-1', '2-2', '2-3', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3', '5-1', '5-2', '5-3']
const KEY = 'lezejyu-mock-v1'
const ADMIN = 'U-dev-mock'
const POSITIONS: Position[] = ['主任委員', '財務委員', '監察委員']

const positionsOf = (userId: string) => (userId === ADMIN ? POSITIONS.slice(0, 1) : POSITIONS.filter((p) => userId === `U-dev-${p}`))
const isAdminUser = (userId: string) => userId === ADMIN || userId === 'U-dev-系統管理員'

type Member = { userId: string; unit: string; name: string; phone: string; relation: Relation; joinedAt: string; leftAt?: string }
type Household = { unit: string; head?: string; contact?: string; code?: string; codeIssuedAt?: string }
type Store = { households: Household[]; members: Member[]; invites: { token: string; unit: string; used?: boolean; expiresAt: string }[] }

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch {
    /* 無法使用 localStorage 時就只存在記憶體 */
  }
  return { households: UNITS.map((unit) => ({ unit })), members: [], invites: [] }
}

let store = load()
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    /* 忽略 */
  }
}

class MockError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

const rand = (n: number) =>
  Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('')
const norm = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const now = () => new Date().toISOString()
const active = (userId: string) => store.members.find((m) => m.userId === userId && !m.leftAt)
const house = (unit: string) => store.households.find((h) => h.unit === unit)!

function view(m: Member): MemberView {
  const h = house(m.unit)
  return { userId: m.userId, name: m.name, phone: m.phone, relation: m.relation, isHead: h.head === m.userId, isContact: h.contact === m.userId, joinedAt: m.joinedAt }
}

function cleanName(v: unknown) {
  const s = String(v ?? '').trim()
  if (!s || s.length > 30) throw new MockError('bad_request', '請輸入姓名（30 字以內）')
  return s
}
function cleanPhone(v: unknown, optional = false) {
  const s = String(v ?? '').replace(/[\s-]/g, '')
  if (!s && optional) return ''
  if (!/^09\d{8}$/.test(s)) throw new MockError('bad_request', '請輸入 09 開頭的 10 碼手機號碼')
  return s
}

export async function mockCall(userId: string, lineName: string, action: string, p: Record<string, unknown>): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 350)) // 模擬網路延遲，方便看載入狀態

  const me = () => {
    const m = active(userId)
    return { userId, lineName, member: m ? { unit: m.unit, ...view(m) } : null, positions: positionsOf(userId), isAdmin: isAdminUser(userId) }
  }
  const requireMember = () => {
    const m = active(userId)
    if (!m) throw new MockError('not_registered', '請先完成住戶登記')
    return m
  }
  const requireHead = () => {
    const m = requireMember()
    if (house(m.unit).head !== userId) throw new MockError('forbidden', '只有戶長可以進行這個操作')
    return m
  }
  const members = () => {
    const m = requireMember()
    return { unit: m.unit, members: store.members.filter((x) => x.unit === m.unit && !x.leftAt).map(view) }
  }
  const requireAdmin = () => {
    if (!isAdminUser(userId) && !positionsOf(userId).includes('主任委員')) throw new MockError('forbidden', '只有主任委員或系統管理員可以進行這個操作')
  }

  let result: unknown
  switch (action) {
    case 'me':
      return me()
    case 'register': {
      if (active(userId)) throw new MockError('already_registered', '你已經是住戶成員')
      const h = store.households.find((x) => x.code && x.code === norm(p.code))
      if (!h) throw new MockError('invalid_code', '登記碼不正確，請確認後再輸入')
      store.members.push({ userId, unit: h.unit, name: cleanName(p.name), phone: cleanPhone(p.phone), relation: 'owner', joinedAt: now() })
      Object.assign(h, { head: userId, contact: userId, code: undefined })
      result = me()
      break
    }
    case 'createInvite': {
      const m = requireHead()
      const inv = { token: rand(16), unit: m.unit, expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() }
      store.invites.push(inv)
      result = inv
      break
    }
    case 'inviteInfo': {
      const inv = store.invites.find((i) => i.token === norm(p.token) && !i.used)
      if (!inv) throw new MockError('invalid_invite', '邀請已失效，請戶長重新產生邀請')
      const head = active(house(inv.unit).head ?? '')
      return { unit: inv.unit, headName: head?.name ?? '', expiresAt: inv.expiresAt, alreadyMember: !!active(userId) }
    }
    case 'acceptInvite': {
      if (active(userId)) throw new MockError('already_registered', '你已經是住戶成員')
      const inv = store.invites.find((i) => i.token === norm(p.token) && !i.used)
      if (!inv) throw new MockError('invalid_invite', '邀請已失效，請戶長重新產生邀請')
      store.members.push({ userId, unit: inv.unit, name: cleanName(p.name), phone: cleanPhone(p.phone, true), relation: p.relation === 'tenant' ? 'tenant' : 'family', joinedAt: now() })
      inv.used = true
      result = me()
      break
    }
    case 'members':
      return members()
    case 'removeMember': {
      const m = requireHead()
      if (p.userId === userId) throw new MockError('bad_request', '戶長不能移除自己，請先轉移戶長')
      const t = store.members.find((x) => x.userId === p.userId && x.unit === m.unit && !x.leftAt)
      if (!t) throw new MockError('not_found', '找不到這位成員')
      t.leftAt = now()
      if (house(m.unit).contact === t.userId) house(m.unit).contact = userId
      result = members()
      break
    }
    case 'transferHead':
    case 'setContact': {
      const m = requireHead()
      const t = active(String(p.userId))
      if (!t || t.unit !== m.unit) throw new MockError('not_found', '找不到這位成員')
      if (action === 'setContact' && !t.phone) throw new MockError('bad_request', '這位成員沒有留電話，無法設為通訊錄聯絡人')
      house(m.unit)[action === 'transferHead' ? 'head' : 'contact'] = t.userId
      result = members()
      break
    }
    case 'updateProfile': {
      const m = requireMember()
      const h = house(m.unit)
      m.name = cleanName(p.name)
      m.phone = cleanPhone(p.phone, h.head !== userId && h.contact !== userId)
      result = me()
      break
    }
    case 'directory':
      requireMember()
      return store.households.map((h) => {
        const c = h.contact ? active(h.contact) : undefined
        return { unit: h.unit, name: c?.name ?? '', phone: c?.phone ?? '', relation: c?.relation ?? '' }
      })
    case 'adminHouseholds':
      requireAdmin()
      return store.households.map((h) => ({
        unit: h.unit,
        headName: (h.head && active(h.head)?.name) || '',
        memberCount: store.members.filter((m) => m.unit === h.unit && !m.leftAt).length,
        codePending: !!h.code,
        codeIssuedAt: h.codeIssuedAt ?? '',
      }))
    case 'adminIssueCodes': {
      requireAdmin()
      const issued = ((p.units as string[]) ?? [])
        .map((u) => house(u))
        .filter((h) => h && !h.head)
        .map((h) => {
          h.code = rand(6)
          h.codeIssuedAt = now()
          return { unit: h.unit, code: `${h.code.slice(0, 3)}-${h.code.slice(3)}` }
        })
      result = { issued }
      break
    }
    case 'adminResetHousehold': {
      requireAdmin()
      if (p.confirm !== p.unit) throw new MockError('bad_request', '請輸入戶別確認')
      const h = house(String(p.unit))
      const removed = store.members.filter((m) => m.unit === h.unit && !m.leftAt)
      removed.forEach((m) => (m.leftAt = now()))
      Object.assign(h, { head: undefined, contact: undefined, code: rand(6), codeIssuedAt: now() })
      result = { unit: h.unit, code: `${h.code!.slice(0, 3)}-${h.code!.slice(3)}`, removedCount: removed.length }
      break
    }
    default:
      throw new MockError('unknown_action', '未知的動作')
  }
  save()
  return result
}

/** 清除模擬資料（開發用） */
export function resetMock() {
  store = { households: UNITS.map((unit) => ({ unit })), members: [], invites: [] }
  save()
}
