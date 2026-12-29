import { useEffect, useRef, useState } from 'react'
import { Loading, Notice } from '@/components/ui'

/** 直接在頁面上顯示 PDF。LINE 內建瀏覽器打不開 blob 連結，所以自己畫出每一頁 */
export function PdfView({ url, name }: { url: string; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    let close = () => {}
    async function draw() {
      const { openPdf } = await import('@/lib/pdf') // 開 PDF 時才載入
      const task = openPdf(await (await fetch(url)).arrayBuffer())
      close = () => void task.destroy()
      if (!alive) return close()
      const doc = await task.promise
      const width = box.current!.clientWidth
      const density = Math.min(3, Math.max(2, window.devicePixelRatio)) // 放大時文字仍清楚
      for (let n = 1; n <= doc.numPages && alive; n++) {
        const page = await doc.getPage(n)
        const viewport = page.getViewport({ scale: (width * density) / page.getViewport({ scale: 1 }).width })
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        canvas.className = 'w-full rounded-xl border bg-white'
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', `${name} 第 ${n} 頁，共 ${doc.numPages} 頁`)
        await page.render({ canvas, viewport }).promise
        if (!alive) return
        box.current!.append(canvas)
        setState('ready')
      }
    }
    draw().catch((err) => {
      console.error('PDF', err)
      if (alive) setState('error')
    })
    const el = box.current
    return () => {
      alive = false
      close()
      el?.replaceChildren()
    }
  }, [url, name])

  return (
    <div>
      {state === 'loading' && <Loading className="h-64" />}
      {state === 'error' && <Notice tone="error">這個 PDF 無法顯示，請重新整理後再試一次。</Notice>}
      <div ref={box} className="flex flex-col gap-3" />
    </div>
  )
}
