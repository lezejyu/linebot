import type { Ref } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CELLS, MAP } from '@/lib/lottery'

type Props = { lots: { unit: string; lot: number }[]; mine?: string; ref?: Ref<SVGSVGElement> }

/** 顏色直接寫在屬性上，轉成 PNG 時才會保留 */
const C = { line: '#9fb3a8', text: '#1b2b24', muted: '#5c6f65', empty: '#f1f5f2', taken: '#ffffff', mine: '#1f6b4c', band: '#dfeae3' }
const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'

/** 機車車位圖：已抽走的格子顯示戶別，自己的格子用深綠色 */
export function ParkingMap({ lots, mine, ref }: Props) {
  const reduce = useReducedMotion()
  const label = lots.length ? `機車車位圖。${lots.map((l) => `${l.unit} 籤號 ${l.lot}`).join('、')}` : '機車車位圖，還沒有人抽籤'
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`-2 -2 ${MAP.width + 4} ${MAP.height + 4}`} role="img" aria-label={label} fontFamily={FONT} className="w-full">
      {CELLS.map((c) => {
        const unit = lots.find((l) => l.lot === c.lot)?.unit
        const isMine = !!unit && unit === mine
        const ink = isMine ? '#ffffff' : C.text
        const bandY = c.label === 'top' ? c.y : c.y + c.h - 28
        const inner = c.label === 'top' ? c.y + 28 : c.y
        const mid = inner + (c.h - 28) / 2
        const flat = c.h < 100
        return (
          <g key={c.spaces[0]}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} fill={isMine ? C.mine : unit ? C.taken : C.empty} stroke={C.line} strokeWidth={2} />
            <rect x={c.x + 1} y={bandY + (c.label === 'top' ? 1 : 0)} width={c.w - 2} height={27} fill={isMine ? '#17523a' : C.band} />
            <text x={c.x + c.w / 2} y={bandY + 21} textAnchor="middle" fontSize={19} fill={isMine ? '#ffffff' : C.muted}>
              籤 {c.lot}
            </text>
            {c.spaces.map((n, i) => (
              <text
                key={n}
                x={c.x + (c.w / c.spaces.length) * (flat ? i * 1.5 + 0.25 : i + 0.5)}
                y={flat ? mid + 8 : c.label === 'top' ? inner + 30 : inner + c.h - 28 - 14}
                textAnchor="middle"
                fontSize={23}
                fill={isMine ? '#ffffff' : C.muted}
              >
                {n}
              </text>
            ))}
            {unit && (
              <motion.text
                key={unit}
                x={c.x + c.w / 2}
                y={flat ? mid + 11 : c.label === 'top' ? inner + 78 : inner + 44}
                textAnchor="middle"
                fontSize={c.w < 100 ? 28 : 33}
                fontWeight={700}
                fill={ink}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4 }}
              >
                {unit}
              </motion.text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
