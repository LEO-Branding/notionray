import { useEffect, useState } from 'react'
import { t } from '../../../i18n/dich'
import ManDangNhapDub from '../ManDangNhapDub'
import ThanhDub from '../ThanhDub'
import type { GiongChon } from '../giongDub'
import { layDanhSachDemo, type TheDemo } from './demoApi'
import LuoiDemo from './LuoiDemo'
import ManXemDemo from './ManXemDemo'
import { urlManDub, type ManDub } from './manDub'

const NHA: ManDub = { man: 'nha' }

/** Pinned demos under the sign-in block; a failing or empty list renders nothing, not an error. */
function NhaKhach({ returnTo, dieuHuong }: { returnTo: string; dieuHuong(m: ManDub): void }) {
  const [demo, setDemo] = useState<{ items: TheDemo[]; giongLocal: GiongChon[] }>({ items: [], giongLocal: [] })
  useEffect(() => {
    let huy = false
    void layDanhSachDemo().then((d) => {
      if (!huy) setDemo(d)
    })
    return () => {
      huy = true
    }
  }, [])
  return (
    <>
      <ManDangNhapDub returnTo={returnTo} />
      {demo.items.length > 0 && (
        <LuoiDemo items={demo.items} giongLocal={demo.giongLocal} onMo={(id) => dieuHuong({ man: 'demo', id })} />
      )}
    </>
  )
}

/** Signed-out shell: logo, sign-in, demo grid. Imports nothing that opens the workspace. */
export default function KhachDub({
  man,
  dienThoai,
  dieuHuong,
}: {
  man: ManDub
  dienThoai: boolean
  dieuHuong(m: ManDub): void
}) {
  // Only these deep links are valid SSO return targets besides the root (see `returnToHopLe`).
  const returnTo =
    man.man === 'video' || man.man === 'demo' || man.man === 'yt' || man.man === 'bookmark' ? urlManDub(man) : '/dubbing'
  const veNha = () => dieuHuong(NHA)
  return (
    <>
      <ThanhDub
        kieu="khach"
        man={man}
        tieuDe={t('editor.youtube.longTieng')}
        dienThoai={dienThoai}
        returnTo={returnTo}
        onVeNha={veNha}
        onQuayLai={veNha}
        url=""
        onDoiUrl={() => {}}
        onGui={() => {}}
        linkHong={false}
        khoa
        loi={null}
        nhomGiong={[]}
        giongChon={null}
        onChonGiong={() => {}}
      />
      <main className="app-dub-main">
        {man.man === 'demo' ? (
          <ManXemDemo id={man.id} onVeDanhSach={veNha} />
        ) : (
          <NhaKhach returnTo={returnTo} dieuHuong={dieuHuong} />
        )}
      </main>
    </>
  )
}
