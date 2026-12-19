import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { filterIntelByEnv } from '@/lib/cross-axis'
import { asStringArray } from '@/lib/json-utils'
import { RISK_SCORE_THRESHOLD } from '@/lib/constants'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q')?.trim()
  const scope = searchParams.get('scope')
  const dimension = searchParams.get('dimension')
  const env = searchParams.get('env')
  const domainHint = searchParams.get('domainHint')
  const eventNature = searchParams.get('eventNature')
  const status = searchParams.get('status')
  const favorited = searchParams.get('favorited') === '1'
  const userId = searchParams.get('userId')
  const minScore = Number(searchParams.get('minScore') ?? RISK_SCORE_THRESHOLD)
  const page = Math.max(1, Number(searchParams.get('page') ?? 1))
  const pageSize = Math.min(50, Math.max(10, Number(searchParams.get('pageSize') ?? 20)))

  const where = {
    ...(q
      ? {
          OR: [
            { title: { contains: q } },
            { translatedZh: { contains: q } },
            { summary: { contains: q } },
          ],
        }
      : {}),
    ...(scope ? { scope } : {}),
    ...(dimension ? { dimension } : {}),
    ...(domainHint ? { domainHint } : {}),
    ...(eventNature ? { eventNature } : {}),
    ...(status ? { status } : {}),
    ...(minScore > 0 ? { riskScore: { gte: minScore } } : {}),
  }

  let items = await prisma.intel.findMany({
    where,
    orderBy: [{ riskScore: 'desc' }, { publishTime: 'desc' }],
  })

  items = filterIntelByEnv(items, env ?? undefined)

  if (favorited && userId) {
    items = items.filter((item) => asStringArray(item.favoritedBy).includes(userId))
  }

  const total = items.length
  const paged = items.slice((page - 1) * pageSize, page * pageSize)

  return NextResponse.json({ ok: true, total, page, pageSize, items: paged })
}
