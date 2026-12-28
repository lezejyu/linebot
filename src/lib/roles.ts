import type { Me } from './types'

/** 住戶／委員視角；非委員只有住戶視角 */
export type View = 'resident' | 'committee'

const VIEW_KEY = 'lezejyu-view'

export const isCommittee = (me: Me) => me.positions.length > 0

/** 能進「住戶登記管理」的人。這裡只決定畫面顯示，權限由後端判斷 */
export const canManageHouseholds = (me: Me) => me.isAdmin || me.positions.includes('主任委員')

/** 記住上次選的視角；卸任後自動回到住戶視角 */
export function loadView(me: Me): View {
  try {
    if (isCommittee(me) && localStorage.getItem(VIEW_KEY) === 'committee') return 'committee'
  } catch {
    /* 無法使用 localStorage 時用預設視角 */
  }
  return 'resident'
}

export function saveView(view: View) {
  try {
    localStorage.setItem(VIEW_KEY, view)
  } catch {
    /* 忽略 */
  }
}
