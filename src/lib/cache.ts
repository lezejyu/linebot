import { api, ApiError, onWrite } from './api'
import type { Api } from './types'

/**
 * 讀過的資料留在記憶體：再次進入頁面時先顯示，同時在背景更新。只存在記憶體，關閉頁面就消失。
 * 開啟時用一個 batch 請求把常用頁面一次讀完，之後點進去就不用等。
 */
type Entry = { data?: unknown; error: string; at: number }

/** 這段時間內讀過就不重讀；太舊的不先顯示，改為等新資料 */
const FRESH_MS = 15_000
const KEEP_MS = 10 * 60_000

const PRELOAD: { action: keyof Api; payload?: unknown }[] = [
  { action: 'financeHome' },
  { action: 'meetings' },
  { action: 'parking', payload: { id: '' } },
  { action: 'info' },
  { action: 'directory' },
  { action: 'members' },
  { action: 'adminHouseholds' },
]

const entries = new Map<string, Entry>()
const pending = new Map<string, Promise<void>>()
const turns = new Map<string, number>()
const listeners = new Set<() => void>()
let writes = 0

export const keyOf = (action: keyof Api, payload?: unknown) => `${action} ${JSON.stringify(payload ?? null)}`
export const errorText = (err: unknown, fallback = '操作失敗，請稍後再試') => (err instanceof ApiError ? err.message : fallback)

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function peek(key: string) {
  const e = entries.get(key)
  return e && (e.error || Date.now() - e.at < KEEP_MS) ? e : undefined
}

function put(key: string, entry: Entry) {
  entries.set(key, entry)
  listeners.forEach((l) => l())
}

/** 開始一次讀取。回傳的函式存入結果；如果之後又開始了更新的讀取，這次的結果就不採用 */
function begin(key: string) {
  const turn = (turns.get(key) ?? 0) + 1
  const startedAt = writes
  turns.set(key, turn)
  return (result: { data: unknown } | { error: string }) => {
    if (turns.get(key) !== turn) return
    if ('error' in result) put(key, { ...entries.get(key), error: result.error, at: 0 })
    // 讀取途中有寫入時，內容可能是舊的，下次進入頁面要重讀
    else put(key, { data: result.data, error: '', at: startedAt === writes ? Date.now() : Date.now() - FRESH_MS })
  }
}

/** 寫入的回應已經帶回最新內容時，直接存入 */
export const store = (action: keyof Api, payload: unknown, data: unknown) => begin(keyOf(action, payload))({ data })

/** 一定重新讀取 */
export function refresh(action: keyof Api, payload?: unknown): Promise<void> {
  const key = keyOf(action, payload)
  const done = begin(key)
  const call = api as (a: keyof Api, p?: unknown) => Promise<unknown>
  const job = call(action, payload ?? undefined)
    .then((data) => done({ data }))
    .catch((err) => done({ error: errorText(err, '讀取失敗，請稍後再試') }))
    .finally(() => pending.get(key) === job && pending.delete(key))
  pending.set(key, job)
  return job
}

/** 剛讀過就不重讀；正在讀就等同一個請求 */
export async function ensure(action: keyof Api, payload?: unknown) {
  const key = keyOf(action, payload)
  const fresh = () => {
    const e = entries.get(key)
    return !!e && !e.error && Date.now() - e.at < FRESH_MS
  }
  if (fresh()) return
  const old = entries.get(key)
  if (old?.error && old.data === undefined) entries.delete(key) // 重試時顯示載入中，不留著上次的錯誤
  await pending.get(key)
  if (!fresh()) await (pending.get(key) ?? refresh(action, payload))
}

/** 一個請求讀多項；沒有權限或失敗的項目不存，進入該頁時會自己再讀 */
async function loadBatch(wanted: { action: keyof Api; payload?: unknown }[]) {
  const calls = wanted.filter((c) => !pending.has(keyOf(c.action, c.payload)))
  if (!calls.length) return
  const done = calls.map((c) => begin(keyOf(c.action, c.payload)))
  const job = api('batch', { calls })
    .then((results) => results.forEach((r, i) => r.ok && done[i]({ data: r.data })))
    .catch(() => {})
    .finally(() => calls.forEach((c) => pending.get(keyOf(c.action, c.payload)) === job && pending.delete(keyOf(c.action, c.payload))))
  calls.forEach((c) => pending.set(keyOf(c.action, c.payload), job))
  await job
}

/** 開啟時預先讀取常用頁面，再讀最近三場會議的內容。從通知連結開啟時，那場會議一起讀 */
export async function preload(meetingId?: string) {
  await loadBatch(meetingId ? [{ action: 'meeting', payload: { id: meetingId } }, ...PRELOAD] : PRELOAD)
  const meetings = entries.get(keyOf('meetings'))?.data as ReturnType<Api['meetings']> | undefined
  await loadBatch((meetings?.rows ?? []).slice(0, 3).filter((m) => m.id !== meetingId).map((m) => ({ action: 'meeting', payload: { id: m.id } })))
}

/** 寫入資料後，已讀過的內容都視為過期；回應附上的新內容直接存入，其餘常用頁面在背景更新 */
let timer: ReturnType<typeof setTimeout> | undefined
onWrite((result) => {
  writes++
  const stale = Date.now() - FRESH_MS
  entries.forEach((e, key) => entries.set(key, { ...e, at: Math.min(e.at, stale) }))
  const views = (result as { views?: { action: keyof Api; payload?: unknown; data: unknown }[] } | undefined)?.views
  views?.forEach((v) => store(v.action, v.payload, v.data))
  clearTimeout(timer)
  timer = setTimeout(() => {
    void loadBatch(PRELOAD.filter((c) => Date.now() - (entries.get(keyOf(c.action, c.payload))?.at ?? Infinity) >= FRESH_MS))
  }, 1_000)
})
