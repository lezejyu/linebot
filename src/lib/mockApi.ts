/**
 * 開發用的模擬後端：沒有設定 VITE_GAS_URL 時使用。
 * 直接執行 gas/ 裡的正式程式，只把 Google 服務（試算表、Drive、快取…）換成存在 localStorage 的替身，
 * 所以規則和正式後端一致，改 gas/ 時不用在這裡重寫一次。
 *
 * 第一次開啟會建立測試資料。網址加上 ?mockUser=名字 切換測試帳號：
 *   （不加）主任委員兼系統管理員 5-3、財務委員 5-1、監察委員 5-2、小明 2-1、系統管理員 4-1
 *   其他名字都是還沒登記的人。在主控台執行 localStorage.clear() 可以重來。
 */
import archiveGs from '../../gas/Archive.gs?raw'
import codeGs from '../../gas/Code.gs?raw'
import dbGs from '../../gas/Db.gs?raw'
import financeGs from '../../gas/Finance.gs?raw'
import householdsGs from '../../gas/Households.gs?raw'
import infoGs from '../../gas/Info.gs?raw'
import lotteryGs from '../../gas/Lottery.gs?raw'
import meetingsGs from '../../gas/Meetings.gs?raw'

const KEY = 'lezejyu-mock-v4'

type Store = { props: Record<string, string>; sheets: Record<string, string[][]>; files: Record<string, { name: string; mime: string; data: string }> }
type User = { userId: string; lineName: string }
type Gas = { ACTIONS: Record<string, (user: User, p: Record<string, unknown>) => unknown>; setup: () => void; beginRequest_: () => void; saveTableCache_: () => void; buildPendingDocs: () => void; runArchives: () => void }

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch {
    /* 無法使用 localStorage 時就只存在記憶體 */
  }
  return { props: {}, sheets: {}, files: {} }
}

const store = load()
const isNew = !Object.keys(store.sheets).length

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    /* 忽略（例如收據太大，超過 localStorage 上限） */
  }
}

/** 開發用的雜湊，不具安全性；正式後端用 SHA-256 */
function fakeDigest(text: string) {
  const out: number[] = []
  for (let i = 0; i < 32; i++) {
    let h = 2166136261 ^ i
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619)
    h ^= h >>> 13
    h = Math.imul(h, 1540483477)
    out.push(((h >>> 15) & 0xff) - 128)
  }
  return out
}

function fakeSheet(name: string) {
  const data = store.sheets[name]
  return {
    getMaxRows: () => 1000,
    getMaxColumns: () => 26,
    getLastRow: () => data.length,
    setFrozenRows() {},
    getDataRange: () => ({ getValues: () => data.map((line) => [...line]) }),
    getRange: (row: number, col: number, rows = 1, cols = 1) => {
      const range = {
        setNumberFormat: () => range,
        setFontWeight: () => range,
        setValues(values: string[][]) {
          values.forEach((line, i) => line.forEach((v, j) => ((data[row - 1 + i] ??= [])[col - 1 + j] = v)))
          return range
        },
        getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => data[row - 1 + i]?.[col - 1 + j] ?? '')),
      }
      return range
    },
  }
}

const spreadsheet = {
  getId: () => 'mock',
  getUrl: () => '（模擬試算表）',
  getSheets: () => Object.keys(store.sheets),
  getSheetByName: (name: string) => (store.sheets[name] ? fakeSheet(name) : null),
  insertSheet(name: string) {
    store.sheets[name] = []
    return fakeSheet(name)
  },
  deleteSheet() {},
}

const fakeReport = () => {
  const sheet = { ...fakeSheet(''), clear() {}, getRange: () => range }
  const range = { setNumberFormat: () => range, setFontWeight: () => range, setValues: () => range }
  return { getId: () => 'mock-report', getSheetByName: () => null, insertSheet: () => sheet }
}

type Blob = { name: string; mime: string; data: string; getBytes: () => string }
const noItems = () => ({ hasNext: () => false, next: () => null })
const fakeFolder = () => ({
  getId: () => 'mock-folder',
  createFolder: fakeFolder,
  isTrashed: () => false,
  getFolders: noItems,
  getFoldersByName: noItems,
  getFilesByName: noItems,
  createFile(blob: Blob) {
    const id = crypto.randomUUID()
    store.files[id] = { name: blob.name, mime: blob.mime, data: blob.data }
    return { getId: () => id }
  },
})

const FAKE_PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R>>endobj
4 0 obj<</Length 32>>stream
0.1 0.4 0.3 rg 60 700 475 60 re f
endstream endobj
trailer<</Root 1 0 R>>`

/** 會議文件與年度歸檔在背景執行：模擬等 3 秒 */
const newTrigger = (name: 'buildPendingDocs' | 'runArchives') => {
  const trigger = {
    timeBased: () => trigger,
    everyDays: () => trigger,
    atHour: () => trigger,
    inTimezone: () => trigger,
    after: () => trigger,
    create() {
      if (!['buildPendingDocs', 'runArchives'].includes(name)) return
      setTimeout(() => {
        gas[name]()
        save()
      }, 3_000)
    },
  }
  return trigger
}
const fakeImage = { getWidth: () => 900, getHeight: () => 600, setWidth: () => fakeImage, setHeight: () => fakeImage }
const cache = new Map<string, string>()

const services = {
  PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...store.props }), setProperty: (k: string, v: string) => (store.props[k] = v) }) },
  // 歸檔產生的報表不用留下來，也不能寫進資料試算表
  SpreadsheetApp: { create: (name: string) => (name === '樂澤居系統資料' ? spreadsheet : fakeReport()), openById: () => spreadsheet, flush() {} },
  DriveApp: { createFolder: fakeFolder, getFolderById: fakeFolder, getFileById: (id: string) => ({ getBlob: () => ({ getBytes: () => store.files[id].data }), moveTo() {}, makeCopy() {}, getAs: () => ({ setName: (name: string) => ({ name, mime: 'application/pdf', data: btoa(FAKE_PDF) }) }) }) },
  DocumentApp: {
    ParagraphHeading: {},
    create: () => ({ getId: () => 'mock-doc', saveAndClose() {}, getBody: () => ({ appendParagraph: () => ({ setHeading() {} }), appendImage: () => fakeImage }) }),
  },
  ScriptApp: { getProjectTriggers: () => [], newTrigger },
  CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, getAll: (keys: string[]) => Object.fromEntries(keys.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])), put: (k: string, v: string) => cache.set(k, v), remove: (k: string) => cache.delete(k) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: '' },
    Charset: { UTF_8: '' },
    getUuid: () => crypto.randomUUID(),
    computeDigest: (_: string, text: string) => fakeDigest(text),
    base64Decode: (s: string) => s,
    base64Encode: (s: string) => s,
    newBlob: (data: string, mime: string, name: string) => ({ name, mime, data, getBytes: () => data }),
  },
  UrlFetchApp: {
    fetch(_: string, options: { payload: string }) {
      console.info('［模擬推播］', JSON.parse(options.payload))
    },
    fetchAll(list: { payload: string }[]) {
      list.forEach((o) => console.info('［模擬推播］', JSON.parse(o.payload)))
    },
  },
  ContentService: {},
}

const gas = new Function(...Object.keys(services), `${[codeGs, dbGs, householdsGs, financeGs, meetingsGs, lotteryGs, infoGs, archiveGs].join('\n')}\nreturn { ACTIONS, setup, beginRequest_, saveTableCache_, buildPendingDocs, runArchives }`)(...Object.values(services)) as Gas

function seed() {
  Object.assign(store.props, { ADMIN_USER_IDS: 'U-dev-mock,U-dev-系統管理員', CHANNEL_ACCESS_TOKEN: 'mock' })
  gas.setup()
  const admin = { userId: 'U-dev-mock', lineName: '' }
  const people = [
    ['mock', '5-3', '王主委', '主任委員'],
    ['財務委員', '5-1', '林財委', '財務委員'],
    ['監察委員', '5-2', '陳監委', '監察委員'],
    ['小明', '2-1', '小明', ''],
    ['系統管理員', '4-1', '張管理', ''],
  ]
  for (const [id, unit, name, position] of people) {
    const { issued } = gas.ACTIONS.adminIssueCodes(admin, { units: [unit] }) as { issued: { code: string }[] }
    gas.ACTIONS.register({ userId: `U-dev-${id}`, lineName: name }, { code: issued[0].code, name, phone: '0912345678' })
    if (position) gas.ACTIONS.adminSetPosition(admin, { position, userId: `U-dev-${id}` })
  }
}

if (isNew) {
  seed()
  save()
}

export async function mockCall(userId: string, lineName: string, action: string, p: Record<string, unknown>): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 350)) // 模擬網路延遲，方便看載入狀態
  const handler = gas.ACTIONS[action]
  if (!handler) throw Object.assign(new Error('未知的動作'), { code: 'unknown_action' })
  gas.beginRequest_()
  let result: unknown
  try {
    result = handler({ userId, lineName }, p)
  } finally {
    gas.saveTableCache_()
    save()
  }
  // 與正式環境一樣經過 JSON，避免畫面拿到共用的物件
  return JSON.parse(JSON.stringify(result))
}
