import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { LiquidButton } from '@/components/animate-ui/liquid-button'

export default function ComingSoon({ title }: { title: string }) {
  const navigate = useNavigate()

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-14 pb-10">
      <button
        onClick={() => navigate(-1)}
        className="-ml-2 flex w-fit items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> 返回
      </button>
      <h1 className="mt-6 text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted-foreground">這個功能正在開發中。</p>
      <LiquidButton className="mt-8 w-fit" onClick={() => navigate('/')}>
        回到首頁
      </LiquidButton>
    </div>
  )
}
