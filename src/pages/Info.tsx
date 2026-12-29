import { ContactRound, DoorOpen, Landmark, LockKeyhole, Phone, Ruler, SquareParking, Users, Wrench } from 'lucide-react'
import { LinkRow } from '@/components/LinkRow'
import { Page } from '@/components/ui'

/** 社區資訊入口：已完成的功能可以點，其餘標示開發中 */
export default function Info() {
  return (
    <Page title="社區資訊" subtitle="只有登記過的住戶看得到。" back={false}>
      <div className="flex flex-col gap-3">
        <LinkRow to="/directory" title="住戶通訊錄" desc="每戶一位聯絡人" icon={ContactRound} />
        <LinkRow to="/household" title="我的住戶" desc="成員、邀請家人或租客" icon={Users} />
        <LinkRow title="柵門密碼" desc="社區出入口密碼" icon={DoorOpen} />
        <LinkRow to="/parking" title="機車車位" desc="抽籤結果、車位圖" icon={SquareParking} />
        <LinkRow title="廠商窗口" desc="清潔、電梯、營造、水電、弱電" icon={Wrench} />
        <LinkRow title="委員聯絡資訊" desc="本屆管委會" icon={Phone} />
        <LinkRow title="存簿帳戶" desc="繳款匯入帳戶" icon={Landmark} />
        <LinkRow title="各戶坪數表" desc="12 戶坪數" icon={Ruler} />
        <LinkRow title="電子鎖說明" desc="設定步驟" icon={LockKeyhole} />
      </div>
    </Page>
  )
}
