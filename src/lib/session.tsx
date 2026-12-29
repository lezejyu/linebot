import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { initLiff, type LiffSession } from './liff'
import { api } from './api'
import { preload } from './cache'
import type { Me } from './types'

type SessionState =
  | { status: 'loading' }
  | { status: 'ready'; liff: LiffSession; me: Me; inviteToken: string | null }
  | { status: 'error'; message: string }

type SessionValue = SessionState & {
  /** 重新向後端取得身分（登記、加入、轉移戶長後呼叫） */
  refresh: () => Promise<void>
  setMe: (me: Me) => void
  clearInvite: () => void
}

/** 讀取邀請連結的 ?invite=XXX，讀完就從網址移除，避免重新整理時重複處理 */
function takeInviteToken() {
  const params = new URLSearchParams(window.location.search)
  const token = params.get('invite')
  if (token) {
    params.delete('invite')
    const qs = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`)
  }
  return token
}

/** 推播連結的 ?go=finance/entry/RM2027-001：登入完成後開到那一頁 */
function openLinkedPage() {
  const params = new URLSearchParams(window.location.search)
  const go = params.get('go')
  if (!go) return
  params.delete('go')
  const qs = params.toString()
  const hash = /^[a-z0-9/-]+$/i.test(go) ? `#/${go}` : window.location.hash
  window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
  window.location.hash = hash
}

/** LINE 登入後會在網址加上 #access_token=…，要在路由啟動前清掉，否則會被當成頁面路徑 */
function dropLoginHash() {
  if (window.location.hash.startsWith('#/')) return
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' })

  const load = useCallback(async () => {
    try {
      const liff = await initLiff()
      // liff.init() 完成後，邀請連結的參數才會出現在網址上
      const inviteToken = takeInviteToken()
      openLinkedPage()
      dropLoginHash()
      if (!inviteToken) void preload(/^#\/meetings\/(MT[\d-]+)/.exec(window.location.hash)?.[1]) // 和身分同時讀，首頁出現時資料多半已經在路上
      const me = await api('me')
      setState((prev) => ({ status: 'ready', liff, me, inviteToken: inviteToken ?? (prev.status === 'ready' ? prev.inviteToken : null) }))
    } catch (err) {
      setState({ status: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const setMe = useCallback((me: Me) => {
    setState((s) => (s.status === 'ready' ? { ...s, me } : s))
  }, [])

  const clearInvite = useCallback(() => {
    setState((s) => (s.status === 'ready' ? { ...s, inviteToken: null } : s))
  }, [])

  return <SessionContext.Provider value={{ ...state, refresh: load, setMe, clearInvite }}>{children}</SessionContext.Provider>
}

export function useSession() {
  const v = useContext(SessionContext)
  if (!v) throw new Error('useSession 必須在 SessionProvider 裡使用')
  return v
}

/** 已登入且身分已載入時才使用（由 App 的 Gate 保證） */
export function useMe() {
  const s = useSession()
  if (s.status !== 'ready') throw new Error('身分尚未載入')
  return { me: s.me, liff: s.liff, setMe: s.setMe, refresh: s.refresh }
}
