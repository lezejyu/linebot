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
}

export const RELATION_LABEL: Record<Relation, string> = { owner: '屋主', family: '家人', tenant: '租客' }
