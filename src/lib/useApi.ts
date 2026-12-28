import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from './api'
import type { Api } from './types'

export const errorText = (err: unknown, fallback = '操作失敗，請稍後再試') => (err instanceof ApiError ? err.message : fallback)

/** 開啟頁面時讀取一次資料；參數改變或呼叫 reload 會重讀，過程中保留舊資料 */
export function useApi<K extends keyof Api>(action: K, payload?: Parameters<Api[K]>[0]) {
  const [data, setData] = useState<ReturnType<Api[K]> | null>(null)
  const [error, setError] = useState('')
  const latest = useRef(0)
  const key = JSON.stringify(payload ?? null)

  const reload = useCallback(async () => {
    const turn = ++latest.current
    const call = api as (a: K, p?: unknown) => Promise<ReturnType<Api[K]>>
    try {
      const result = await call(action, JSON.parse(key) ?? undefined)
      if (turn !== latest.current) return
      setData(result)
      setError('')
    } catch (err) {
      if (turn === latest.current) setError(errorText(err, '讀取失敗，請稍後再試'))
    }
  }, [action, key])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, error, reload }
}
