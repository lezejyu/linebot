import { initLiff } from './liff'
import type { Api } from './types'

const GAS_URL = import.meta.env.VITE_GAS_URL as string | undefined

/** 沒設定 VITE_GAS_URL 時使用瀏覽器內的模擬後端，方便只開前端開發 */
export const usingMockBackend = !GAS_URL

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** 只讀取資料的動作；其他動作成功後，畫面上讀過的資料都要更新 */
const READS: (keyof Api)[] = ['me', 'batch', 'inviteInfo', 'members', 'directory', 'adminHouseholds', 'adminPositions', 'adminArchive', 'financeHome', 'ledger', 'entryDetail', 'receipt', 'payoutInfo', 'feeStatus', 'meetings', 'meetingPeople', 'meeting', 'meetingQr', 'meetingFile', 'parking', 'info']
let afterWrite: (result?: unknown) => void = () => {}
export const onWrite = (listener: (result?: unknown) => void) => void (afterWrite = listener)

type Payload<K extends keyof Api> = Parameters<Api[K]>[0]

/**
 * 呼叫 GAS 後端。
 * - 每次都附上 LIFF ID token，GAS 端驗證後才知道是誰在操作。
 * - 用 text/plain 送 JSON，避免瀏覽器對 GAS 發出 CORS 預檢請求（GAS 不支援 OPTIONS）。
 */
export async function api<K extends keyof Api>(action: K, ...args: Payload<K> extends undefined ? [] : [Payload<K>]): Promise<ReturnType<Api[K]>> {
  if (READS.includes(action)) return send(action, ...args)
  try {
    const result = await send(action, ...args)
    afterWrite(result)
    return result
  } catch (err) {
    afterWrite() // 失敗時也更新：可能已經寫入但回應中斷，或畫面上的資料本來就過期了
    throw err
  }
}

async function send<K extends keyof Api>(action: K, ...args: Payload<K> extends undefined ? [] : [Payload<K>]): Promise<ReturnType<Api[K]>> {
  const payload = (args[0] ?? {}) as Record<string, unknown>
  const { idToken, profile } = await initLiff()

  if (!GAS_URL) {
    try {
      const { mockCall } = await import('./mockApi') // 只有開發模式才載入
      return (await mockCall(profile.userId, profile.displayName, action, payload)) as ReturnType<Api[K]>
    } catch (err) {
      const e = err as { code?: string; message?: string }
      throw new ApiError(e.code ?? 'internal', e.message ?? String(err))
    }
  }

  let res: Response
  try {
    res = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, idToken, payload }),
    })
  } catch {
    throw new ApiError('network', '網路連線失敗，請稍後再試')
  }
  if (!res.ok) throw new ApiError('http', `伺服器回應 ${res.status}`)

  const body = (await res.json()) as { ok: true; data: ReturnType<Api[K]> } | { ok: false; code: string; message: string }
  if (!body.ok) throw new ApiError(body.code, body.message)
  return body.data
}
