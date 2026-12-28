import type { Attendance, MeetingStatus, MeetingSummary, MeetingType } from './types'

export const TYPE_LABEL: Record<MeetingType, string> = { general: '社區大會', committee: '管委會內部會議' }

export const MEETING_STATUS: Record<MeetingStatus, { label: string; tone: 'muted' | 'primary' | 'accent' }> = {
  scheduled: { label: '即將召開', tone: 'accent' },
  open: { label: '進行中', tone: 'primary' },
  review: { label: '定稿審核中', tone: 'accent' },
  final: { label: '已定稿', tone: 'muted' },
  cancelled: { label: '已取消', tone: 'muted' },
}

/** 12/20（週一）19:30 */
export function when(m: Pick<MeetingSummary, 'date' | 'time'>) {
  const [y, mo, d] = m.date.split('-').map(Number)
  return `${mo}/${d}（週${'日一二三四五六'[new Date(y, mo - 1, d).getDay()]}）${m.time}`
}

/** 公寓大廈管理條例第 31 條：三分之二以上出席（規約另有規定時依規約） */
export const QUORUM = 8

/** 出席的戶與它代理的戶，例如 2-3（代 5-2、5-3） */
export function groupAttendance(rows: Attendance[]) {
  return rows
    .filter((a) => !a.proxyBy)
    .sort((a, b) => a.unit.localeCompare(b.unit))
    .map((a) => ({ ...a, proxies: rows.filter((x) => x.proxyBy === a.unit).map((x) => x.unit).sort() }))
}
