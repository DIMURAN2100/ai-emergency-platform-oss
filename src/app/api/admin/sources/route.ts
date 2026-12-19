import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { canConfigure } from '@/lib/rbac'
import { z } from 'zod'

type WatchlistOrg =
  | string
  | {
      name: string
      aliases?: string[]
      category?: string
      region?: string
      note?: string
    }

type SearchConfigFile = {
  schemaVersion?: number
  description?: string
  defaults?: Record<string, unknown>
  watchlistOrgs?: WatchlistOrg[]
  queries?: Array<{
    id: string
    label: string
    scopeHint: string
    expression: string
    enabled?: boolean
  }>
}

type SourcesConfigFile = {
  schemaVersion?: number
  description?: string
  sources?: Array<{
    name: string
    url: string
    scope: string
    language: string
    tags?: string[]
    note?: string
    enabled?: boolean
  }>
}

function readJsonSafe<T>(relPath: string): T | null {
  try {
    const path = join(process.cwd(), relPath)
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return null
  }
}

function normalizeWatchlist(raw: WatchlistOrg[] | undefined) {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => {
    if (typeof item === 'string') {
      return { name: item, aliases: [item], category: 'other', region: 'global', note: null as string | null }
    }
    return {
      name: item.name,
      aliases: item.aliases ?? [item.name],
      category: item.category ?? 'other',
      region: item.region ?? 'global',
      note: item.note ?? null,
    }
  })
}

export async function GET() {
  const user = await getCurrentUser()
  if (!user || !canConfigure(user.role)) {
    return NextResponse.json({ ok: false, error: '无权限' }, { status: 403 })
  }

  const sources = await prisma.sourceSite.findMany({ orderBy: [{ scope: 'asc' }, { name: 'asc' }] })
  const searchFile = readJsonSafe<SearchConfigFile>('config/intel-search-queries.json')
  const sourcesFile = readJsonSafe<SourcesConfigFile>('config/intel-sources.json')

  const tagByUrl = new Map(
    (sourcesFile?.sources ?? []).map((s) => [s.url, { tags: s.tags ?? [], note: s.note ?? null }]),
  )

  const sourcesEnriched = sources.map((s) => {
    const meta = tagByUrl.get(s.url)
    return {
      ...s,
      tags: meta?.tags ?? [],
      note: meta?.note ?? null,
    }
  })

  const queries = (searchFile?.queries ?? []).map((q) => ({
    id: q.id,
    label: q.label,
    scopeHint: q.scopeHint,
    expression: q.expression,
    enabled: q.enabled !== false,
  }))

  return NextResponse.json({
    ok: true,
    sources: sourcesEnriched,
    watchlistOrgs: normalizeWatchlist(searchFile?.watchlistOrgs),
    queries,
    meta: {
      sourcesDescription: sourcesFile?.description ?? null,
      searchDescription: searchFile?.description ?? null,
      rssCount: sourcesEnriched.length,
      rssEnabled: sourcesEnriched.filter((s) => s.enabled).length,
      queryCount: queries.length,
      queryEnabled: queries.filter((q) => q.enabled).length,
      watchlistCount: normalizeWatchlist(searchFile?.watchlistOrgs).length,
    },
  })
}

const patchSchema = z.object({
  id: z.string(),
  enabled: z.boolean(),
})

export async function PATCH(request: Request) {
  const user = await getCurrentUser()
  if (!user || !canConfigure(user.role)) {
    return NextResponse.json({ ok: false, error: '无权限' }, { status: 403 })
  }
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }
  const source = await prisma.sourceSite.update({
    where: { id: parsed.data.id },
    data: { enabled: parsed.data.enabled },
  })
  return NextResponse.json({ ok: true, source })
}
