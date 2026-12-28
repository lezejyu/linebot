import type { ReceiptUpload } from './types'

const MAX_SIDE = 1600
const MAX_PDF_BYTES = 4 * 1024 * 1024

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('讀取檔案失敗'))
    reader.readAsDataURL(blob)
  })
}

/** 照片縮到長邊 1600px 再上傳，手機網路才不會等太久；PDF 維持原檔 */
export async function prepareReceipt(file: File): Promise<ReceiptUpload> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) throw new Error('PDF 不能超過 4 MB')
    return { mime: file.type, data: await toBase64(file) }
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(`無法讀取「${file.name}」，請改用 JPG、PNG 或 PDF`)
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82))
  if (!blob) throw new Error('圖片處理失敗，請再試一次')
  return { mime: 'image/jpeg', data: await toBase64(blob) }
}

export function receiptUrl(mime: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: mime }))
}
