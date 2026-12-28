import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useParams } from 'react-router-dom'
import { Notice, Page } from '@/components/ui'
import { api } from '@/lib/api'
import { errorText } from '@/lib/useApi'

/** 投影或放在桌上給住戶掃描，每 30 秒自動換新 */
export default function QrPage() {
  const { id = '' } = useParams()
  const [image, setImage] = useState('')
  const [present, setPresent] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    let timer = 0
    const next = async () => {
      let wait = 5
      try {
        const qr = await api('meetingQr', { id })
        const url = await QRCode.toDataURL(qr.url, { margin: 1, width: 960, errorCorrectionLevel: 'M' })
        if (!alive) return
        setImage(url)
        setPresent(qr.present)
        setError('')
        wait = Math.max(1, qr.refreshIn)
      } catch (err) {
        if (!alive) return
        setError(errorText(err, 'QR Code 更新失敗，正在重試'))
      }
      if (alive) timer = window.setTimeout(next, wait * 1000)
    }
    void next()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [id])

  return (
    <Page title="掃描簽到" subtitle="請用 LINE 的行動條碼掃描器掃描，每 30 秒會更換。">
      <div className="flex flex-col items-center gap-5">
        {error && <Notice tone="error">{error}</Notice>}
        <div className="aspect-square w-full rounded-2xl border bg-white p-3">{image && <img src={image} alt="簽到 QR Code" className={error ? 'size-full opacity-20' : 'size-full'} />}</div>
        <p role="status" className="text-lg">
          已簽到 <span className="text-2xl font-semibold tabular-nums">{present}</span>
        </p>
      </div>
    </Page>
  )
}
