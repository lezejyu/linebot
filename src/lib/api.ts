import { initLiff } from './liff'

const GAS_URL = import.meta.env.VITE_GAS_URL as string | undefined

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * 呼叫 GAS 後端。
 * - 每次都附上 LIFF ID token，GAS 端驗證後才知道是誰在操作。
 * - 用 text/plain 送 JSON，避免瀏覽器對 GAS 發出 CORS 預檢請求（GAS 不支援 OPTIONS）。
 */
export async function callApi<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!GAS_URL) throw new ApiError('no_backend', '尚未設定 VITE_GAS_URL')

  const { idToken } = await initLiff()
  const res = await fetch(GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, idToken, payload }),
  })
  if (!res.ok) throw new ApiError('http', `伺服器回應 ${res.status}`)

  const body = (await res.json()) as { ok: true; data: T } | { ok: false; code: string; message: string }
  if (!body.ok) throw new ApiError(body.code, body.message)
  return body.data
}
