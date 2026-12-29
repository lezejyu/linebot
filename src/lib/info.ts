import { type Info, type InfoSections } from './types'

export type SectionKey = keyof InfoSections
/** 只能看、不能在頁面上更新的項目 */
export type ReadOnlyKey = 'officers' | 'cars'
export type InfoKey = SectionKey | ReadOnlyKey

export const VENDOR_TYPES = ['清潔', '電梯保養', '營造', '水電', '弱電', '其他']

export const INFO_TITLE: Record<InfoKey, string> = {
  gate: '柵門密碼',
  cars: '汽車車位',
  vendors: '廠商窗口',
  officers: '委員聯絡資訊',
  bank: '匯款帳戶',
  areas: '各戶坪數表',
  lock: '電子鎖說明',
}

export const isInfoKey = (s: string | undefined): s is InfoKey => !!s && s in INFO_TITLE
export const isEditable = (key: InfoKey): key is SectionKey => key !== 'officers' && key !== 'cars'

export function isEmpty(info: Info, key: InfoKey) {
  if (key === 'gate') return !info.gate.code
  if (key === 'vendors') return !info.vendors.length
  if (key === 'bank') return !info.bank.account
  if (key === 'lock') return !info.lock.text && !info.lock.url
  return false
}

/** 分機用逗號，撥通後會自動輸入 */
export const telHref = (phone: string) => `tel:${phone.replace(/[()\s-]/g, '').replace('#', ',')}`
