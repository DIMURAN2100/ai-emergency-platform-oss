/**
 * 用已分析包回填库内英文情报的中文标题/摘要。
 *   npx tsx scripts/backfill-zh-from-analyzed.ts
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { normalizeUrl } from '../src/lib/intel-tagging'

const prisma = new PrismaClient()
const DIR = join(process.cwd(), 'data', 'intel-analyzed')

function looksChinese(text: string | null | undefined): boolean {
  return Boolean(text && /[\u4e00-\u9fff]/.test(text))
}

function shortTitle(analysisSummary: string): string {
  const clause = analysisSummary.split(/[。！？\n]/)[0]?.trim() || analysisSummary.trim()
  if (clause.length <= 42) return clause
  const byComma = clause.split(/[，,；;]/)[0]?.trim()
  if (byComma && byComma.length >= 8 && byComma.length <= 42) return byComma
  return `${clause.slice(0, 40)}…`
}

async function main() {
  if (!existsSync(DIR)) throw new Error('缺少 data/intel-analyzed')
  const files = readdirSync(DIR).filter((n) => n.endsWith('.json')).sort()
  if (files.length === 0) throw new Error('无分析包')

  let updated = 0
  for (const name of files) {
    const bundle = JSON.parse(readFileSync(join(DIR, name), 'utf8')) as {
      items: Array<{
        sourceUrl: string
        title: string
        translatedZh?: string | null
        summary?: string | null
        analysisSummary?: string | null
        language?: string
      }>
    }

    for (const item of bundle.items ?? []) {
      const sourceUrl = normalizeUrl(item.sourceUrl)
      const sourceUrlHash = createHash('sha256').update(sourceUrl).digest('hex')
      const row = await prisma.intel.findUnique({ where: { sourceUrlHash } })
      if (!row) continue

      const translatedZh =
        (looksChinese(item.translatedZh) ? item.translatedZh!.trim() : null) ??
        (looksChinese(item.analysisSummary) ? shortTitle(item.analysisSummary!) : null) ??
        row.translatedZh

      const summary =
        (looksChinese(item.summary) ? item.summary!.trim() : null) ??
        (looksChinese(item.analysisSummary) ? item.analysisSummary!.trim() : null) ??
        row.summary

      if (translatedZh === row.translatedZh && summary === row.summary) continue

      await prisma.intel.update({
        where: { id: row.id },
        data: { translatedZh, summary },
      })
      updated += 1
      console.log(`✓ ${translatedZh ?? row.title}`)
    }
  }

  console.log(`回填完成：更新 ${updated} 条`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
