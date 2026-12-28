import { useNavigate } from 'react-router-dom'
import { LiquidButton } from '@/components/animate-ui/liquid-button'
import { Page } from '@/components/ui'

export default function ComingSoon({ title, message = '這個功能正在開發中。' }: { title: string; message?: string }) {
  const navigate = useNavigate()

  return (
    <Page title={title} subtitle={message} back={false}>
      <LiquidButton className="w-fit" onClick={() => navigate('/')}>
        回到首頁
      </LiquidButton>
    </Page>
  )
}
