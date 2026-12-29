// legacy 版支援較舊的手機瀏覽器
import { getDocument, GlobalWorkerOptions, version } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

/** 沒有內嵌中文字型的 PDF 需要字元對照表，用到時才從 CDN 下載 */
const CDN = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${version}`

export const openPdf = (data: ArrayBuffer) => getDocument({ data, cMapUrl: `${CDN}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${CDN}/standard_fonts/`, wasmUrl: `${CDN}/wasm/` })
