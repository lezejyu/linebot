import liff from '@line/liff'

export type LineProfile = {
  userId: string
  displayName: string
  pictureUrl?: string
}

export type LiffSession = {
  profile: LineProfile
  /** 送給 GAS 驗證身分用；開發模式下為 null */
  idToken: string | null
  /** 沒有設定 VITE_LIFF_ID 時為 true，用假資料在一般瀏覽器開發 */
  mock: boolean
  inClient: boolean
}

const LIFF_ID = import.meta.env.VITE_LIFF_ID as string | undefined

/** 開發模式的假身分；網址加上 ?mockUser=小明 可以切換成另一個測試帳號 */
function mockProfile(): LineProfile {
  const alt = new URLSearchParams(window.location.search).get('mockUser')
  return alt ? { userId: `U-dev-${alt}`, displayName: alt } : { userId: 'U-dev-mock', displayName: '開發測試帳號' }
}

let sessionPromise: Promise<LiffSession> | null = null

/** 初始化 LIFF 並取得登入身分。整個 App 只會執行一次。 */
export function initLiff(): Promise<LiffSession> {
  if (sessionPromise) return sessionPromise

  sessionPromise = (async () => {
    if (!LIFF_ID) {
      return { profile: mockProfile(), idToken: null, mock: true, inClient: false }
    }

    await liff.init({ liffId: LIFF_ID })

    if (!liff.isLoggedIn()) {
      // 在 LINE 外的瀏覽器開啟時，導向 LINE 登入後再回到目前頁面
      liff.login({ redirectUri: window.location.href })
      return new Promise<never>(() => {})
    }

    const profile = await liff.getProfile()
    return {
      profile: {
        userId: profile.userId,
        displayName: profile.displayName,
        pictureUrl: profile.pictureUrl,
      },
      idToken: liff.getIDToken(),
      mock: false,
      inClient: liff.isInClient(),
    }
  })()

  return sessionPromise
}

export function closeLiffWindow() {
  if (LIFF_ID && liff.isInClient()) liff.closeWindow()
}

/** 用手機預設的瀏覽器開啟，例如需要登入 Google 的 Drive 資料夾（LINE 內建瀏覽器不能登入） */
export function openExternal(url: string) {
  if (LIFF_ID && liff.isInClient()) liff.openWindow({ url, external: true })
  else window.open(url, '_blank', 'noopener')
}

export const LIFF_URL = LIFF_ID ? `https://liff.line.me/${LIFF_ID}` : null

/** 產生可分享的 LIFF 連結（在 LINE 裡打開會自動登入）；開發模式回傳目前網址 */
export function liffLink(query: Record<string, string>) {
  const qs = new URLSearchParams(query).toString()
  if (LIFF_URL) return `${LIFF_URL}?${qs}`
  return `${window.location.origin}${window.location.pathname}?${qs}`
}
