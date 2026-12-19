import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

type SourceRow = {
  name: string
  url: string
  scope: string
  language: string
  kind?: string
  enabled?: boolean
}

type SourcesFile = {
  sources: SourceRow[]
  retiredNames?: string[]
}

function loadSources(): SourcesFile {
  const path = join(process.cwd(), 'config', 'intel-sources.json')
  return JSON.parse(readFileSync(path, 'utf8')) as SourcesFile
}

async function main() {
  const file = loadSources()
  const active = file.sources.filter((s) => s.enabled !== false && (s.kind ?? 'rss') === 'rss')

  let upserted = 0
  for (const site of active) {
    await prisma.sourceSite.upsert({
      where: { url: site.url },
      create: {
        name: site.name,
        url: site.url,
        kind: site.kind ?? 'rss',
        scope: site.scope,
        language: site.language,
        enabled: true,
      },
      update: {
        name: site.name,
        scope: site.scope,
        language: site.language,
        kind: site.kind ?? 'rss',
        enabled: true,
      },
    })
    upserted++
  }

  const retired = file.retiredNames ?? []
  if (retired.length > 0) {
    await prisma.sourceSite.updateMany({
      where: { name: { in: retired } },
      data: { enabled: false },
    })
  }

  // 配置中显式 enabled:false 的源也禁用
  const disabledUrls = file.sources.filter((s) => s.enabled === false).map((s) => s.url)
  if (disabledUrls.length > 0) {
    await prisma.sourceSite.updateMany({
      where: { url: { in: disabledUrls } },
      data: { enabled: false },
    })
  }

  // 配置白名单之外的历史源（URL 已不在 intel-sources.json）一律禁用，避免管理页仍显示采集
  const configUrls = file.sources.map((s) => s.url)
  if (configUrls.length > 0) {
    await prisma.sourceSite.updateMany({
      where: { url: { notIn: configUrls }, enabled: true },
      data: { enabled: false },
    })
  }

  const total = await prisma.sourceSite.count()
  const enabled = await prisma.sourceSite.count({ where: { enabled: true } })
  console.log(`upserted=${upserted} total=${total} enabled=${enabled}`)
  console.log(`config=${join(process.cwd(), 'config', 'intel-sources.json')}`)

  const all = await prisma.sourceSite.findMany({
    orderBy: [{ scope: 'asc' }, { name: 'asc' }],
    select: { name: true, scope: true, enabled: true, language: true },
  })
  for (const s of all) {
    console.log(`${s.enabled ? '[on] ' : '[off]'}${s.scope.padEnd(9)} ${s.language}  ${s.name}`)
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
