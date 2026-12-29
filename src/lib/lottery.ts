/** 籤號對應的機車格，與 gas/Lottery.gs 的 LOTS 一致 */
export const LOTS = [[1, 18], [2, 3], [5, 6], [7, 8], [9, 10], [11, 12], [13, 15], [16, 17], [19, 20], [21, 22], [23, 25], [26, 27]]

export const spacesOf = (lot: number) => LOTS[lot - 1].join('、')

/** 車位圖的格子，位置比照社區的機車車位表。籤號 1 的兩格分在上下兩排 */
export const MAP = { width: 680, height: 400 }
export const CELLS: { lot: number; spaces: number[]; x: number; y: number; w: number; h: number; label: 'top' | 'bottom' }[] = [
  { lot: 1, spaces: [1], x: 0, y: 0, w: 60, h: 130, label: 'top' },
  { lot: 2, spaces: [2, 3], x: 60, y: 0, w: 120, h: 130, label: 'top' },
  { lot: 3, spaces: [5, 6], x: 180, y: 0, w: 120, h: 130, label: 'top' },
  { lot: 4, spaces: [7, 8], x: 300, y: 0, w: 120, h: 130, label: 'top' },
  { lot: 5, spaces: [9, 10], x: 440, y: 0, w: 120, h: 130, label: 'top' },
  { lot: 6, spaces: [11, 12], x: 560, y: 0, w: 120, h: 130, label: 'top' },
  { lot: 7, spaces: [13, 15], x: 60, y: 155, w: 240, h: 90, label: 'top' },
  { lot: 8, spaces: [16, 17], x: 300, y: 155, w: 240, h: 90, label: 'top' },
  { lot: 1, spaces: [18], x: 0, y: 270, w: 60, h: 130, label: 'bottom' },
  { lot: 9, spaces: [19, 20], x: 60, y: 270, w: 120, h: 130, label: 'bottom' },
  { lot: 10, spaces: [21, 22], x: 180, y: 270, w: 120, h: 130, label: 'bottom' },
  { lot: 11, spaces: [23, 25], x: 300, y: 270, w: 120, h: 130, label: 'bottom' },
  { lot: 12, spaces: [26, 27], x: 440, y: 270, w: 120, h: 130, label: 'bottom' },
]

/** 把畫面上的車位圖轉成 PNG（含標題），回傳 base64 */
export async function mapToPng(svg: SVGSVGElement, title: string) {
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.setAttribute('width', String(MAP.width * 2))
  copy.setAttribute('height', String(MAP.height * 2))
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
  await image.decode()
  const pad = 60
  const head = 110
  const canvas = document.createElement('canvas')
  canvas.width = MAP.width * 2 + pad * 2
  canvas.height = MAP.height * 2 + pad * 2 + head
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = '#1b2b24'
  g.font = '600 52px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
  g.fillText(title, pad, pad + 48)
  g.drawImage(image, pad, pad + head)
  return canvas.toDataURL('image/png').split(',')[1]
}
