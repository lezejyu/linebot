import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { ensure, keyOf, peek, refresh, subscribe } from './cache'
import type { Api } from './types'

export { errorText } from './cache'

/**
 * 讀取一項資料。讀過的會先顯示，再於背景更新；參數改變或呼叫 reload 會重讀，過程中保留舊資料。
 * fresh：等這次讀到的新資料才回傳，用在會把內容帶進表單修改的頁面，避免拿舊內容覆蓋別人的修改。
 */
export function useApi<K extends keyof Api>(action: K, payload?: Parameters<Api[K]>[0], { fresh = false } = {}) {
  type Data = ReturnType<Api[K]>
  const key = keyOf(action, payload)
  const entry = useSyncExternalStore(subscribe, () => peek(key))
  const [ready, setReady] = useState(!fresh)
  const [shown, setShown] = useState<Data | null>(null)

  const reload = useCallback(() => refresh(action, JSON.parse(key.slice(action.length + 1)) ?? undefined), [action, key])

  useEffect(() => {
    if (fresh) void reload().then(() => setReady(true))
    else void ensure(action, JSON.parse(key.slice(action.length + 1)) ?? undefined)
  }, [action, key, fresh, reload])

  const latest = ready ? (entry?.data as Data | undefined) : undefined
  if (latest !== undefined && latest !== shown) setShown(latest)

  return { data: latest ?? shown, error: entry?.error ?? '', reload }
}
