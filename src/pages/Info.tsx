import { Bike, CarFront, ContactRound, DoorOpen, Landmark, LockKeyhole, Phone, Ruler, Users, Wrench } from 'lucide-react'
import { LinkRow } from '@/components/LinkRow'
import { Page } from '@/components/ui'

/** 社區資訊入口 */
export default function Info() {
  return (
    <Page title="社區資訊" subtitle="只有登記過的住戶看得到。" back={false}>
      <div className="flex flex-col gap-3">
        <LinkRow to="/directory" title="住戶通訊錄" desc="每戶一位聯絡人" icon={ContactRound} />
        <LinkRow to="/household" title="我的住戶" desc="成員、邀請家人或租客" icon={Users} />
        <LinkRow to="/info/gate" title="柵門密碼" desc="社區出入口密碼" icon={DoorOpen} />
        <LinkRow to="/parking" title="機車車位" desc="抽籤結果、車位圖" icon={Bike} />
        <LinkRow to="/info/cars" title="汽車車位" desc="各戶固定車位、車位圖" icon={CarFront} />
        <LinkRow to="/info/vendors" title="廠商窗口" desc="清潔、電梯、營造、水電、弱電" icon={Wrench} />
        <LinkRow to="/info/officers" title="委員聯絡資訊" desc="本屆管委會" icon={Phone} />
        <LinkRow to="/info/bank" title="匯款帳戶" desc="管理費匯入的社區帳戶" icon={Landmark} />
        <LinkRow to="/info/areas" title="各戶坪數表" desc="12 戶坪數" icon={Ruler} />
        <LinkRow to="/info/lock" title="電子鎖說明" desc="設定步驟" icon={LockKeyhole} />
      </div>
    </Page>
  )
}
