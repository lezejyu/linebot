import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { PageTransition } from '@/components/animate-ui/page-transition'
import { BottomNav } from '@/components/BottomNav'
import { canManageHouseholds, isCommittee } from '@/lib/roles'
import { SessionProvider, useSession } from '@/lib/session'
import Home from '@/pages/Home'
import ComingSoon from '@/pages/ComingSoon'
import Register from '@/pages/Register'
import Join from '@/pages/Join'
import Household from '@/pages/Household'
import Directory from '@/pages/Directory'
import Info from '@/pages/Info'
import InfoPage from '@/pages/info/InfoPage'
import AdminArchive from '@/pages/AdminArchive'
import AdminHouseholds from '@/pages/AdminHouseholds'
import AdminPositions from '@/pages/AdminPositions'
import EntryPage from '@/pages/finance/EntryPage'
import Expense from '@/pages/finance/Expense'
import Fees from '@/pages/finance/Fees'
import Finance from '@/pages/finance/Finance'
import LedgerPage from '@/pages/finance/LedgerPage'
import Pay from '@/pages/finance/Pay'
import CheckIn from '@/pages/meetings/CheckIn'
import { EditMeeting, NewMeeting } from '@/pages/meetings/MeetingForm'
import MeetingPage from '@/pages/meetings/MeetingPage'
import Meetings from '@/pages/meetings/Meetings'
import QrPage from '@/pages/meetings/QrPage'
import ParkingPage from '@/pages/parking/ParkingPage'

/** 登入完成、網址整理好之後才啟動路由 */
function Boot() {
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
          <p className="font-medium">無法連線</p>
          <p className="mt-2 text-sm text-muted-foreground">{state.message}</p>
          <button onClick={() => void state.refresh()} className="mt-6 rounded-lg bg-secondary px-4 py-2 text-sm">
            重試
          </button>
        </div>
      </div>
    )
  }

  return (
    <HashRouter>
      <Gate />
    </HashRouter>
  )
}

function Gate() {
  const state = useSession()
  const location = useLocation()
  if (state.status !== 'ready') return null

  if (state.inviteToken) return <Join token={state.inviteToken} onDone={state.clearInvite} />

  const { me } = state
  const isRegistered = !!me.member
  const canAdmin = canManageHouseholds(me)

  // 還沒登記的人只能看到登記頁；系統管理員例外，可以先進管理頁替自己和各戶發登記碼
  const openWhenUnregistered = ['/register', ...(canAdmin ? ['/admin/households'] : [])]
  if (!isRegistered && !openWhenUnregistered.includes(location.pathname)) return <Navigate to="/register" replace />

  const guard = (ok: boolean, el: ReactNode) => (ok ? el : <Navigate to="/" replace />)

  // 登記前沒有可以切換的功能；管理頁底部有自己的操作列；簽到 QR Code 要投影，畫面留給它
  const showNav = isRegistered && !location.pathname.startsWith('/admin/') && !location.pathname.endsWith('/qr')

  // GitHub Pages 不支援 SPA 網址改寫，所以用 HashRouter（網址會是 /linebot/#/household）
  return (
    <>
      <PageTransition effect="fade">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/register" element={<Register />} />
          <Route path="/household" element={<Household />} />
          <Route path="/directory" element={<Directory />} />
          <Route path="/admin/households" element={guard(canAdmin, <AdminHouseholds />)} />
          <Route path="/admin/positions" element={guard(me.isAdmin, <AdminPositions />)} />
          <Route path="/admin/archive" element={guard(canAdmin, <AdminArchive />)} />
          <Route path="/finance" element={<Finance />} />
          <Route path="/finance/pay" element={<Pay />} />
          <Route path="/finance/claim" element={<Expense key="CR" kind="CR" />} />
          <Route path="/finance/expense" element={guard(me.positions.includes('財務委員'), <Expense key="RE" kind="RE" />)} />
          <Route path="/finance/entry/:id" element={<EntryPage />} />
          <Route path="/finance/ledger" element={<LedgerPage />} />
          <Route path="/finance/fees" element={guard(isCommittee(me), <Fees />)} />
          <Route path="/parking" element={<ParkingPage />} />
          <Route path="/meetings" element={<Meetings />} />
          <Route path="/meetings/new" element={guard(me.positions.includes('主任委員'), <NewMeeting />)} />
          <Route path="/meetings/:id" element={<MeetingPage />} />
          <Route path="/meetings/:id/edit" element={guard(me.positions.includes('主任委員'), <EditMeeting />)} />
          <Route path="/meetings/:id/qr" element={<QrPage />} />
          <Route path="/meetings/:id/checkin/:token" element={<CheckIn />} />
          <Route path="/info" element={<Info />} />
          <Route path="/info/:section" element={<InfoPage />} />
          <Route path="*" element={<ComingSoon title="找不到這個頁面" message="請從首頁重新選擇功能。" />} />
        </Routes>
      </PageTransition>
      {showNav && <BottomNav />}
    </>
  )
}

export default function App() {
  return (
    <SessionProvider>
      <Boot />
    </SessionProvider>
  )
}
