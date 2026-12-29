/** 汽車車位圖的格子，由左到右；位置比照社區的汽車車位表 */
const W = 72
const H = 130
const BAND = 28
const ROWS = [
  { y: 0, groups: [{ x: 0, spaces: ['9', '8', '7', '6'] }, { x: 312, spaces: ['5', '3a', '3'] }, { x: 552, spaces: ['2', '1'] }] },
  { y: 180, groups: [{ x: 312, spaces: ['12', '11', '10'] }] },
]
const CELLS = ROWS.flatMap((r) => r.groups.flatMap((g) => g.spaces.map((space, i) => ({ space, x: g.x + i * W, y: r.y }))))

/** 汽車車位圖：自己的車位用深綠色，配色與機車車位圖一致 */
export function CarMap({ cars, mine }: { cars: Record<string, string>; mine?: string }) {
  const units = Object.keys(cars)
  return (
    <svg viewBox="-2 -2 700 314" role="img" aria-label={`汽車車位圖。${units.map((u) => `${u} 車位 ${cars[u]}`).join('、')}`} className="w-full">
      {CELLS.map(({ space, x, y }) => {
        const unit = units.find((u) => cars[u] === space)
        const isMine = !!unit && unit === mine
        return (
          <g key={space} textAnchor="middle">
            <rect x={x} y={y} width={W} height={H} fill={isMine ? '#1f6b4c' : '#ffffff'} stroke="#9fb3a8" strokeWidth={2} />
            <rect x={x + 1} y={y + 1} width={W - 2} height={BAND} fill={isMine ? '#17523a' : '#dfeae3'} />
            <text x={x + W / 2} y={y + 23} fontSize={23} fill={isMine ? '#ffffff' : '#5c6f65'}>
              {space}
            </text>
            <text x={x + W / 2} y={y + 91} fontSize={33} fontWeight={700} fill={isMine ? '#ffffff' : '#1b2b24'}>
              {unit}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
