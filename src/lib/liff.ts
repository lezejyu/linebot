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

const MOCK_PROFILE: LineProfile = {
  userId: 'U-dev-mock',
  displayName: '開發測試帳號',
}

let sessionPromise: Promise<LiffSession> | null = null

/** 初始化 LIFF 並取得登入身分。整個 App 只會執行一次。 */
export function initLiff(): Promise<LiffSession> {
  if (sessionPromise) return sessionPromise

  sessionPromise = (async () => {
    if (!LIFF_ID) {
      return { profile: MOCK_PROFILE, idToken: null, mock: true, inClient: false }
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
