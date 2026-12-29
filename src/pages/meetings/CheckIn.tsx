import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { Check } from 'lucide-react'
import { Button, Loading, Notice, Page } from '@/components/ui'
import { api } from '@/lib/api'
import { errorText, useApi } from '@/lib/useApi'
import { ProxyForm } from './ProxyForm'

/** 掃描現場 QR Code 後開啟：自動完成簽到，再詢問有沒有代理其他戶 */
export default function CheckIn() {
  const { id = '', token = '' } = useParams()
  const [state, setState] = useState<{ unit: string } | { error: string } | null>(null)
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current) return // StrictMode 會執行兩次
    sent.current = true
    api('checkIn', { id, token })
      .then(setState)
      .catch((err) => setState({ error: errorText(err, '簽到失敗，請重新掃描') }))
  }, [id, token])

  if (!state) return <Page title="簽到中"><Loading /></Page>
  if ('error' in state) return <Page title="簽到沒有完成"><Notice tone="error">{state.error}</Notice></Page>
  return <Done id={id} unit={state.unit} />
}

function Done({ id, unit }: { id: string; unit: string }) {
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const { data, error } = useApi('meeting', { id }, { fresh: true })
  const open = () => navigate(`/meetings/${id}`, { replace: true })
  return (
    <Page title={`${unit} 簽到完成`} subtitle={data?.title} back={false}>
      <motion.div
        className="mx-auto mb-8 grid size-20 place-items-center rounded-full bg-primary text-primary-foreground"
        initial={reduce ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', damping: 14, stiffness: 260 }}
      >
        <Check className="size-10" aria-hidden />
      </motion.div>
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <Loading />}
      {data?.type === 'general' && <ProxyForm meeting={data} onSaved={open} />}
      <Button variant="ghost" className="mt-3 w-full" onClick={open}>
        {data?.type === 'general' ? '沒有代理，查看會議' : '查看會議'}
      </Button>
    </Page>
  )
}
