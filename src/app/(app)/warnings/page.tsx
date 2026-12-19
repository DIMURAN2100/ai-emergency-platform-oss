import Link from 'next/link'
import { prisma } from '@/lib/db'
import { DIMENSION_LABELS } from '@/lib/constants'
import { Panel, WarningBadge, formatDateTime } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function WarningsPage() {
  const warnings = await prisma.warning.findMany({
    orderBy: { publishedAt: 'desc' },
    take: 50,
    include: { intel: { select: { id: true, title: true, translatedZh: true } } },
  })

  return (
    <div className="flex flex-col gap-4">
      <Panel title={`预警中心 · ${warnings.length} 条公告`} bodyClassName="p-0">
        {warnings.length === 0 ? (
          <div className="p-8 text-center text-ink-soft">暂无预警发布</div>
        ) : (
          <ul className="divide-y divide-line-soft">
            {warnings.map((w) => (
              <li key={w.id} className="list-row px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <WarningBadge color={w.color} />
                      <h3 className="text-[15px] font-semibold">{w.title}</h3>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-soft">
                      {w.content}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-ink-soft/80">
                      <span>{formatDateTime(w.publishedAt)}</span>
                      {w.dimension ? <span>· {DIMENSION_LABELS[w.dimension]}</span> : null}
                      {w.intel ? (
                        <Link href={`/intel/${w.intel.id}`} className="text-[#7fa8ff] hover:underline">
                          关联情报
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
