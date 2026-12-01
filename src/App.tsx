import { HashRouter, Route, Routes } from 'react-router-dom'
import { PageTransition } from '@/components/animate-ui/page-transition'
import { SessionProvider, useSession } from '@/lib/session'
import Home from '@/pages/Home'
import ComingSoon from '@/pages/ComingSoon'

function Gate() {
  const state = useSession()

  if (state.status === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="mx-auto grid min-h-dvh max-w-md place-items-center px-5 text-center">
        <div>
          <p className="font-medium">無法連線到 LINE</p>
          <p className="mt-2 text-sm text-muted-foreground">{state.message}</p>
        </div>
      </div>
    )
  }

  // GitHub Pages 不支援 SPA 網址改寫，所以用 HashRouter（網址會是 /linebot/#/finance）
  return (
    <PageTransition effect="push">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/finance" element={<ComingSoon title="財務報帳" />} />
        <Route path="/parking" element={<ComingSoon title="機車格抽籤" />} />
        <Route path="/info" element={<ComingSoon title="社區資訊" />} />
        <Route path="*" element={<ComingSoon title="找不到這個頁面" />} />
      </Routes>
    </PageTransition>
  )
}

export default function App() {
  return (
    <SessionProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </SessionProvider>
  )
}
