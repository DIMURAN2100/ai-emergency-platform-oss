/**
 * 兜底通道：把 intel-inbox/*.json 补采进库。
 * 与 /api/intel/ingest 保持同一套打标与幂等口径。
 *
 * 用法：
 *   npm run import:inbox                # 导入全部未处理文件
 *   npm run import:inbox -- --keep      # 导入后保留原文件（默认移动到 intel-inbox/processed）
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { RISK_SCORE_THRESHOLD } from '../src/lib/constants'
import { inferScope, normalizeUrl, tagIntel } from '../src/lib/intel-tagging'
import { detectLanguage, translateToZh } from '../src/lib/translate'

const prisma = new PrismaClient()
const INBOX_DIR = join(process.cwd(), 'intel-inbox')
const PROCESSED_DIR = join(INBOX_DIR, 'processed')
const KEEP = process.argv.includes('--keep')

interface InboxItem {
  title: string
  summary?: string
  content?: string
  sourceUrl: string
  sourcePlatform: string
  publishTime?: string
  language?: 'zh' | 'en'
  dimension?: string
  tags?: string[]
  scope?: string
  region?: string
  country?: string
  orgs?: string[]
  riskScore?: number
  vulnId?: string
  cvss?: number
  dataChannel?: string
}

async function importItems(items: InboxItem[], channel: string) {
  let inserted = 0
  let skipped = 0
  let failed = 0

  for (const item of items) {
    try {
      if (!item.title || !item.sourceUrl) {
        failed += 1
        continue
      }
      const sourceUrl = normalizeUrl(item.sourceUrl)
      const sourceUrlHash = createHash('sha256').update(sourceUrl).digest('hex')

      const existing = await prisma.intel.findUnique({
        where: { sourceUrlHash },
        select: { id: true },
      })
      if (existing) {
        skipped += 1
        continue
      }

      const language = item.language ?? detectLanguage(item.title)
      const tagging = tagIntel(item)
      const riskScore = item.riskScore ?? tagging.riskScore
      const translated =
        language === 'zh' ? null : ((await translateToZh(item.title, language))?.text ?? null)

      await prisma.intel.create({
        data: {
          title: item.title,
          summary: item.summary ?? null,
          content: item.content ?? null,
          sourceUrl,
          sourceUrlHash,
          sourcePlatform: item.sourcePlatform ?? '兜底导入',
          publishTime: item.publishTime ? new Date(item.publishTime) : new Date(),
          language,
          translatedZh: translated,
          dimension: item.dimension ?? tagging.dimension,
          envDimension: tagging.envDimension,
          cultureFacet: tagging.cultureFacet,
          tags: item.tags ?? tagging.tags,
          scope: item.scope ?? inferScope(sourceUrl, language),
          region: item.region ?? null,
          country: item.country ?? null,
          orgs: item.orgs ?? [],
          riskScore,
          dataChannel: item.dataChannel ?? channel,
          status: riskScore < RISK_SCORE_THRESHOLD ? 'review' : 'tagged',
          vulnId: item.vulnId ?? tagging.vulnId,
          cvss: item.cvss ?? null,
        },
      })
      inserted += 1
    } catch (error) {
      failed += 1
      console.error('  单条导入失败：', error instanceof Error ? error.message : error)
    }
  }

  return { inserted, skipped, failed }
}

async function main() {
  if (!existsSync(INBOX_DIR)) {
    console.log('intel-inbox/ 不存在，无需补采。')
    return
  }

  const files = readdirSync(INBOX_DIR).filter((name) => name.endsWith('.json')).sort()
  if (files.length === 0) {
    console.log('intel-inbox/ 中没有待导入文件。')
    return
  }

  let totalInserted = 0
  let totalSkipped = 0
  let totalFailed = 0

  for (const file of files) {
    const path = join(INBOX_DIR, file)
    try {
      const payload = JSON.parse(readFileSync(path, 'utf8')) as {
        channel?: string
        items?: InboxItem[]
      }
      const items = payload.items ?? []
      const result = await importItems(items, payload.channel ?? 'public_crawl')
      totalInserted += result.inserted
      totalSkipped += result.skipped
      totalFailed += result.failed

      const run = await prisma.collectRun.create({
        data: {
          channel: payload.channel ?? 'public_crawl',
          finishedAt: new Date(),
          fetched: items.length,
          inserted: result.inserted,
          skipped: result.skipped,
          failed: result.failed,
        },
      })

      await prisma.auditLog.create({
        data: {
          action: 'intel_import_inbox',
          target: 'intel',
          targetId: run.id,
          detail: { file, ...result },
        },
      })

      console.log(`  ${file}：新增 ${result.inserted}、重复 ${result.skipped}、失败 ${result.failed}`)

      if (!KEEP) {
        mkdirSync(PROCESSED_DIR, { recursive: true })
        renameSync(path, join(PROCESSED_DIR, file))
      }
    } catch (error) {
      console.error(`  ${file} 解析失败：`, error instanceof Error ? error.message : error)
      totalFailed += 1
    }
  }

  console.log(`补采完成：新增 ${totalInserted}、重复跳过 ${totalSkipped}、失败 ${totalFailed}`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
