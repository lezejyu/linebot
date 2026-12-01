import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { initLiff, type LiffSession } from './liff'

type SessionState =
  | { status: 'loading' }
  | { status: 'ready'; session: LiffSession }
  | { status: 'error'; message: string }

const SessionContext = createContext<SessionState>({ status: 'loading' })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' })

  useEffect(() => {
    initLiff()
      .then((session) => setState({ status: 'ready', session }))
      .catch((err: unknown) =>
        setState({ status: 'error', message: err instanceof Error ? err.message : String(err) }),
      )
  }, [])

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>
}

export function useSession() {
  return useContext(SessionContext)
}
