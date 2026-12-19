/**
 * 为旧情报补齐新加的来源等级、置信度、事件性质和研判摘要。
 * 不补写旧数据中没有证据支撑的影响与行动建议。
 */
import { PrismaClient } from '@prisma/client'
import { asStringArray } from '../src/lib/json-utils'

const prisma = new PrismaClient()

const OFFICIAL_SOURCES = new Set([
  'OpenAI Blog',
  'Google AI Blog',
  'Hugging Face Blog',
  'CISA Advisories',
  'NIST Cybersecurity News',
  'Microsoft Security Response Center',
  '国家网信办要闻',
  '深圳市工信局通知公告',
])

const PRIMARY_SOURCES = new Set(['arXiv cs.AI', 'arXiv cs.CR'])
const MAINSTREAM_SOURCES = new Set([
  'MIT Technology Review · AI',
  'BleepingComputer',
  'SecurityWeek',
  'Dark Reading',
  'The Register · Security',
  'The Hacker News',
])

function classifySource(source: string) {
  if (OFFICIAL_SOURCES.has(source)) return { sourceTier: 'official', confidence: 92 }
  if (PRIMARY_SOURCES.has(source)) return { sourceTier: 'primary', confidence: 88 }
  if (MAINSTREAM_SOURCES.has(source)) return { sourceTier: 'mainstream', confidence: 80 }
  return { sourceTier: 'industry', confidence: 72 }
}

function classifyNature(text: string, vulnId: string | null): string {
  if (vulnId || /漏洞|缺陷|CVE|CVSS|exploit|vulnerab/i.test(text)) return 'vulnerability'
  if (/法规|政策|监管|合规|条例|办法|policy|regulat/i.test(text)) return 'policy'
  if (/研究|论文|实验|评测|research|paper|study/i.test(text)) return 'research'
  if (/攻击|入侵|泄露|故障|中断|逃逸|breach|attack|outage|incident/i.test(text)) return 'incident'
  return 'industry'
}

async function main() {
  const rows = await prisma.intel.findMany()
  let updated = 0

  for (const row of rows) {
    const text = [
      row.title,
      row.translatedZh,
      row.summary,
      asStringArray(row.tags).join(' '),
    ]
      .filter(Boolean)
      .join(' ')
    const source = classifySource(row.sourcePlatform)

    await prisma.intel.update({
      where: { id: row.id },
      data: {
        sourceTier: row.sourceTier ?? source.sourceTier,
        confidence: row.confidence ?? source.confidence,
        eventNature: row.eventNature ?? classifyNature(text, row.vulnId),
        analysisSummary: row.analysisSummary ?? row.summary,
        keyEvidence: asStringArray(row.keyEvidence),
      },
    })
    updated += 1
  }

  console.log(`分析元数据回填完成：${updated} 条`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
